import assert from 'node:assert/strict';
import { cp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { joinInspectorRenderFrames } from './inspector-queue-replay.mjs';
import { inspectorClockBounds, inspectorDeliveryBounds } from './inspector-clock-bounds.mjs';
import { runPaths, reserveRun, hashFiles, verifyHashes, completeRun, failRun } from './shared/evidence.mjs';

const root = process.cwd(), sources = process.argv.slice(2).map(f => path.relative(root, path.resolve(f)));
assert.equal(sources.length, 4, 'Pass probe, business audit, reply audit and queue analysis');
const [source, businessSource, replySource, queueSource] = sources, run = runPaths(root, 'inspector-delivery-analysis');
await reserveRun(run);
const result = { state: 'running', source, businessSource, replySource, queueSource, steps: [],
  limits: 'Conditional causal bounds under a constant app-minus-view clock offset and equal clock rates during this observed run. No symmetric-delay assumption or offset midpoint. A compatible interval is consistency evidence, not proof against clock-rate drift. Only opcode-8/9 callback IDs are joined by their active lifetimes; opcode-78 second fields are node IDs, not callback IDs. Delivery spans actual view sendSync entry to logical _recvMessage wrapper entry and includes transport, intermediary queues and earlier JS processing; it is not pure IPC or exclusive CPU. Existing instrumented candidate run, not stable performance, a deployed fix or device evidence.' };
const json = async f => JSON.parse(await readFile(f));
try {
  const scripts = ['benchmarks/analyze-inspector-delivery.mjs', 'benchmarks/inspector-queue-replay.mjs',
    'benchmarks/inspector-clock-bounds.mjs', 'benchmarks/shared/evidence.mjs'];
  result.inputs = await hashFiles(root, [...sources, ...scripts]);
  for (const file of scripts) await cp(file, path.join(run.results, path.basename(file)), { errorOnExist: true });
  const p = await json(source), business = await json(businessSource), replies = await json(replySource), queue = await json(queueSource);
  assert.equal(p.state, 'complete'); assert.equal(p.profileMessageQueue, true); assert.equal(p.profileRenderAcks, true);
  assert.equal(p.profileRenderRequests, true); assert.equal(p.restored.restored, true); assert.deepEqual(p.exceptions, []);
  assert.deepEqual(p.pidsBefore, p.pidsAfter);
  for (const [file, record] of [[businessSource,business],[replySource,replies],[queueSource,queue]]) {
    assert.equal(record.state, 'complete'); assert.equal(record.source, source); await verifyHashes(root, record.inputs);
    await verifyHashes(path.dirname(file), record.artifacts);
  }
  assert.equal(business.replay.length, 42); assert.equal(replies.replay.length, 42); assert.equal(queue.steps.length, 42);
  assert.equal(replies.businessSource, businessSource); assert.equal(queue.businessSource, businessSource); assert.equal(queue.replySource, replySource);
  const directory = path.dirname(source);
  await verifyHashes(path.join(directory, 'sources'), p.inputs); await verifyHashes(directory, p.artifacts);
  await verifyHashes(directory, p.jobArtifacts);
  const pairs = [], groups = [];
  for (const check of p.checks) {
    const raw = await json(path.join(directory,check.file)), q = raw.queueTiming, v = raw.pseudoReplies;
    const requests = joinInspectorRenderFrames(q.events, raw.renderRequests.events);
    const byReceive = new Map(requests.map(pair => [pair.receive,pair]));
    const inputs = new Map(v.events.filter(e => e.type === 'input').map(e => [e.sequence,e]));
    const viewAcks = [];
    for (const send of v.events.filter(e => e.type === 'send')) {
      assert.equal(send.returned, true); assert.equal(send.error, undefined);
      for (const id of send.sequences) {
        const input = inputs.get(id); assert(input); assert(input.at <= send.startedAt);
        for (const frame of input.frames ?? []) if (frame[0] === 9) {
          assert.equal(frame[2], null);
          viewAcks.push({ wireId: frame[1], producedAt: input.at, replySendAt: send.startedAt, sequence: id });
        }
      }
    }
    const received = q.events.filter(e => e.type === '_recvMessage' && e.frame.opcode === 9);
    assert.equal(received.length,viewAcks.length); assert.equal(received.length,requests.length);
    const indices = [];
    for (const [i,event] of received.entries()) {
      const view = viewAcks[i], request = byReceive.get(event); assert(request);
      assert.equal(event.frame.id,view.wireId); assert.equal(request.push.frame.id,view.wireId);
      const operation = request.push.order <= q.measured.order;
      assert.equal(event.order <= q.measured.order, operation); assert.equal(view.sequence <= v.measured.sequence, operation);
      const pair = { n:check.n, id:check.id, generation:i, wireId:view.wireId, operation,
        sentAt:request.send.at, producedAt:view.producedAt, replySendAt:view.replySendAt, receivedAt:event.at };
      indices.push(pairs.length); pairs.push(pair);
    }
    groups.push({ check, indices, callbackMs:raw.trace.callbackMs });
  }
  assert.equal(pairs.length,queue.totals.renders); assert.equal(groups.length,42);
  const offset = inspectorClockBounds(pairs);
  result.offset = { ...offset, lowerWitness:pairs[offset.lowerWitness], upperWitness:pairs[offset.upperWitness] };
  for (const group of groups) {
    const operation = group.indices.map(i => pairs[i]).filter(p => p.operation);
    const first = operation[0];
    const delivery = operation.map(p => inspectorDeliveryBounds(p,offset));
    result.steps.push({ n:group.check.n,id:group.check.id,callbackMs:group.callbackMs,requests:operation.length,
      firstAckDeliveryMs:first ? inspectorDeliveryBounds(first,offset) : null,
      maxAckDeliveryMs:delivery.length ? {min:Math.max(...delivery.map(d=>d.min)),max:Math.max(...delivery.map(d=>d.max))} : null });
  }
  await writeFile(path.join(run.results,'pairs.json'),JSON.stringify(pairs)+'\n',{flag:'wx'});
  result.pairs = pairs.length; result.buildId = p.project.buildId; result.pids = p.pidsAfter;
  await verifyHashes(root,result.inputs);
  result.artifacts = await hashFiles(run.results,[...scripts.map(f=>path.basename(f)),'pairs.json']);
  result.state = 'complete'; completeRun(run);
} catch (error) { result.state='failed';result.error=error.stack;failRun(run,error);process.exitCode=1; }
finally {
  await writeFile(path.join(run.results,'analysis.json'),JSON.stringify(result,null,2)+'\n');
  console.log(JSON.stringify({directory:run.results,state:result.state,steps:result.steps.length,error:result.error}));
}
