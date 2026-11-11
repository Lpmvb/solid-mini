import assert from 'node:assert/strict';
import { cp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { summarizeCpuWindows } from './cpu-profile-windows.mjs';
import { runPaths, reserveRun, hashFiles, verifyHashes, completeRun, failRun } from './shared/evidence.mjs';

const root = process.cwd(), sources = process.argv.slice(2).map(f => path.relative(root, path.resolve(f)));
assert.equal(sources.length, 5, 'Pass probe, business audit, reply audit, queue analysis and CPU analysis');
const [source, businessSource, replySource, queueSource, cpuSource] = sources;
const run = runPaths(root, 'inspector-receive-gaps'); await reserveRun(run);
const result = { state: 'running', source, businessSource, replySource, queueSource, cpuSource, steps: [],
  limits: 'Existing instrumented run. Reply batches are joined in original wire order and callback IDs are checked at every position. CPU clock offset is bounded by command brackets under constant offset/equal rates; only whole weighted sample intervals contained in a gap for every compatible offset are ranked. Boundary weights remain uncertain. Sampling weights are not exact execution durations; idle/program/GC retain their labels. Inclusive stacks overlap. No symmetric clock assumption, midpoint, pure-IPC inference, stable performance or deployed fix.' };
const json = async f => JSON.parse(await readFile(f));
try {
  const scripts = ['benchmarks/analyze-inspector-receive-gaps.mjs', 'benchmarks/cpu-profile-windows.mjs',
    'benchmarks/cpu-profile-summary.mjs', 'benchmarks/shared/evidence.mjs'];
  result.inputs = await hashFiles(root, [...sources, ...scripts]);
  for (const file of scripts) await cp(file, path.join(run.results, path.basename(file)), { errorOnExist: true });
  const p = await json(source), business = await json(businessSource), replies = await json(replySource),
    queue = await json(queueSource), cpu = await json(cpuSource), directory = path.dirname(source);
  assert.equal(p.state, 'complete'); assert.equal(p.profileInstall, true); assert.equal(p.profileMessageQueue, true);
  assert.equal(p.batchPseudoReplies, true); assert.equal(p.restored.restored, true); assert.deepEqual(p.exceptions, []);
  assert.deepEqual(p.pidsBefore, p.pidsAfter); assert.equal(p.checks.length, 42);
  for (const [file, record] of [[businessSource,business], [replySource,replies], [queueSource,queue], [cpuSource,cpu]]) {
    assert.equal(record.state, 'complete'); assert.equal(record.source, source);
    await verifyHashes(root, record.inputs); await verifyHashes(path.dirname(file), record.artifacts);
  }
  assert.equal(business.replay.length, 42); assert.equal(replies.replay.length, 42); assert.equal(queue.steps.length, 42);
  assert.equal(cpu.profiles.length, 6); assert.equal(replies.businessSource, businessSource);
  assert.equal(queue.businessSource, businessSource); assert.equal(queue.replySource, replySource); assert.equal(cpu.businessSource, businessSource);
  await verifyHashes(path.join(directory, 'sources'), p.inputs); await verifyHashes(directory, p.artifacts);
  await verifyHashes(directory, p.jobArtifacts); await verifyHashes(directory, p.profileArtifacts);
  for (const id of ['install', 'show']) {
    const check = p.checks.find(c => c.n === 5000 && c.id === id); assert(check);
    const raw = await json(path.join(directory, check.file)), q = raw.queueTiming, v = raw.pseudoReplies;
    const received = q.events.filter(e => e.type === '_recvMessage' && e.frame.opcode === 79 && e.order <= q.measured.order);
    const inputs = new Map(v.events.filter(e => e.type === 'input').map(e => [e.sequence,e]));
    const groups = []; let cursor = 0;
    for (const send of v.events.filter(e => e.type === 'send')) {
      const frames = [];
      for (const sequence of send.sequences) {
        const input = inputs.get(sequence); assert(input);
        if (sequence <= v.measured.sequence) frames.push(...(input.frames ?? []).filter(f => f[0] === 79));
      }
      if (!frames.length) continue;
      assert.deepEqual(send.frames, frames); assert.equal(send.returned, true); assert.equal(send.error, undefined);
      const events = received.slice(cursor, cursor + frames.length);
      assert.deepEqual(events.map(e => e.frame.id), frames.map(f => f[1])); cursor += frames.length;
      assert(events.every(e => e.at <= e.end));
      groups.push({ sequence: send.sequences[0], count: events.length, events });
    }
    assert.equal(cursor, received.length); assert(received.length > 0 && groups.length > 1);
    const windows = groups.slice(1).map((g,i) => ({ start: groups[i].events.at(-1).end, end: g.events[0].at,
      previousSequence: groups[i].sequence, nextSequence: g.sequence }));
    assert(windows.every(w => w.start <= w.end));
    const withinMs = groups.reduce((sum,g) => sum + g.events.slice(1).reduce((s,e,i) => s + e.at - g.events[i].end, 0),0);
    const syncMs = received.reduce((sum,e) => sum + e.end - e.at, 0);
    const record = p.profiles.find(r => r.check.n === 5000 && r.check.id === id); assert(record);
    const target = record.targets.find(t => t.key === 'app'); assert(target.clock);
    const profile = await json(path.join(directory, target.file));
    const gapSampling = summarizeCpuWindows(profile, target.clock, windows);
    const replySampling = summarizeCpuWindows(profile, target.clock, [{ start: received[0].at, end: received.at(-1).end }]);
    const gapMs = windows.reduce((sum,w) => sum + w.end - w.start,0);
    const spanMs = received.at(-1).end - received[0].at;
    assert(Math.abs(spanMs - withinMs - syncMs - gapMs) < .001);
    result.steps.push({ n:5000, id, callbackMs:raw.trace.callbackMs, replies:received.length, batches:groups.length,
      batchSizes:groups.map(g => g.count), spanMs, syncMs, withinMs, gapMs, windows, clock:target.clock, gapSampling, replySampling });
  }
  result.buildId = p.project.buildId; result.pids = p.pidsBefore;
  await verifyHashes(root, result.inputs);
  result.artifacts = await hashFiles(run.results, scripts.map(f => path.basename(f))); result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
finally {
  await writeFile(path.join(run.results, 'analysis.json'), JSON.stringify(result,null,2) + '\n');
  console.log(JSON.stringify({ directory:run.results, state:result.state, steps:result.steps.length, error:result.error }));
}
