import assert from 'node:assert/strict';
import { cp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { runPaths, reserveRun, hashFiles, verifyHashes, completeRun, failRun } from './shared/evidence.mjs';

const root = process.cwd(), sources = process.argv.slice(2).map(file => path.relative(root, path.resolve(file)));
assert(sources.length === 2 || sources.length === 3, 'Pass probe.json, business audit.json and optionally the completed control reply audit.json');
const [source, businessSource, controlSource] = sources, run = runPaths(root, 'inspector-pseudo-reply-audit'); await reserveRun(run);
const result = { state: 'running', source, businessSource, controlSource, replay: [],
  limits: 'Independent FIFO replay of archived pseudo-reply and explicitly captured render-acknowledgement inputs versus successful actual tunnel sends, preserving every callback ID, value and order. Other messages are one-to-one order barriers; their payloads are not archived. Associated business/native identity jobs are independently audited. Sequential comparisons are diagnostics, not stable performance or every inspector-consumer semantic.' };
const json = async file => JSON.parse(await readFile(file));
try {
  result.inputs = await hashFiles(root, [...sources, 'benchmarks/audit-inspector-pseudo-replies.mjs', 'benchmarks/shared/evidence.mjs']);
  await cp('benchmarks/audit-inspector-pseudo-replies.mjs', path.join(run.results, 'auditor.mjs'), { errorOnExist: true });
  const p = await json(source), business = await json(businessSource), directory = path.dirname(source);
  assert.equal(p.state, 'complete'); assert.equal(p.profilePseudoReplies, true); assert.equal(p.restored.restored, true);
  assert.equal(business.state, 'complete'); assert.equal(business.source, source); assert.equal(business.replay.length, 42);
  await verifyHashes(root, business.inputs); await verifyHashes(path.dirname(businessSource), business.artifacts);
  await verifyHashes(path.join(directory, 'sources'), p.inputs);
  await verifyHashes(directory, p.artifacts); await verifyHashes(directory, p.jobArtifacts);
  assert.deepEqual(p.pidsBefore, p.pidsAfter); assert.deepEqual(p.exceptions, []);
  const counts = { inputs: 0, pseudoFrames: 0, sends: 0, pseudoSends: 0, errors: 0 };
  if (p.profileRenderAcks) { counts.ackFrames = 0; counts.ackSends = 0; }
  let sequence = 0, queue = [], last = { ...counts, sequence, pending: 0, owned: true };
  assert.deepEqual(p.pseudoReplyInstalled.state, last);
  for (const check of p.checks) {
    const raw = await json(path.join(directory, check.file)), { before, after, events } = raw.pseudoReplies;
    assert.deepEqual(before, last); const old = { ...counts }, types = {}; let ackErrors = 0;
    for (const event of events) {
      if (event.type === 'input') {
        assert.equal(event.sequence, ++sequence); counts.inputs++;
        if (event.frames !== null) {
          assert(Array.isArray(event.frames) && event.frames.length > 0);
          for (const frame of event.frames) {
            assert(Array.isArray(frame) && frame.length === 3);
            assert(Number.isSafeInteger(frame[1]) && frame[1] >= 0);
            if (frame[0] === 79) {
              assert(Array.isArray(frame[2]) && frame[2].every(value => typeof value === 'string'));
              counts.pseudoFrames++; for (const type of frame[2]) types[type] = (types[type] ?? 0) + 1;
            } else {
              assert.equal(p.profileRenderAcks, true); assert.equal(frame[0], 9);
              assert(frame[2] === null || typeof frame[2] === 'string'); counts.ackFrames++; if (frame[2] !== null) ackErrors++;
            }
          }
        }
        queue.push(event);
      } else {
        assert.equal(event.type, 'send'); assert.equal(event.returned, true); assert(!event.error);
        assert(Array.isArray(event.sequences) && event.sequences.length > 0 && event.sequences.length <= queue.length);
        const prefix = queue.splice(0, event.sequences.length);
        assert.deepEqual(event.sequences, prefix.map(item => item.sequence));
        if (event.frames === null) {
          assert.equal(prefix.length, 1); assert.equal(prefix[0].frames, null);
        } else {
          assert(prefix.every(item => item.frames !== null));
          assert.deepEqual(event.frames, prefix.flatMap(item => item.frames));
          if (event.frames.some(frame => frame[0] === 79)) counts.pseudoSends++;
          if (event.frames.some(frame => frame[0] === 9)) counts.ackSends++;
          assert(prefix.length <= 512);
          if (prefix.length > 1) for (const frame of event.frames)
            assert(frame[0] === 79 ? p.batchPseudoReplies : p.batchRenderAcks, 'Only explicitly batched frame types may coalesce');
        }
        counts.sends++;
      }
    }
    assert.equal(queue.length, 0); last = { ...counts, sequence, pending: 0, owned: true }; assert.deepEqual(after, last);
    result.replay.push({ n: check.n, id: check.id, callbackMs: raw.trace.callbackMs,
      inputs: counts.inputs - old.inputs, pseudoFrames: counts.pseudoFrames - old.pseudoFrames,
      sends: counts.sends - old.sends, pseudoSends: counts.pseudoSends - old.pseudoSends, types,
      ...(p.profileRenderAcks ? { ackFrames: counts.ackFrames - old.ackFrames, ackSends: counts.ackSends - old.ackSends, ackErrors } : {}) });
  }
  assert.equal(result.replay.length, 42); assert(counts.pseudoFrames > 0);
  assert.deepEqual(p.pseudoReplyRestored, { ...last, owned: false, restored: true });
  result.totals = counts; result.batch = p.batchPseudoReplies; result.profileRenderAcks = !!p.profileRenderAcks; result.batchRenderAcks = !!p.batchRenderAcks;
  if (controlSource) {
    const control = await json(controlSource), c = await json(control.source);
    assert.equal(control.state, 'complete');
    if (control.batch === false && result.batch === true) {
      assert.equal(!!c.batchRenderAcks, !!p.batchRenderAcks); result.comparisonMode = 'pseudo-reply-batching';
    } else {
      assert.equal(control.batch, result.batch); assert.equal(c.profileRenderAcks, true); assert.equal(p.profileRenderAcks, true);
      assert.notEqual(c.batchRenderAcks, p.batchRenderAcks); result.comparisonMode = 'render-ack-batching';
    }
    await verifyHashes(root, { [control.source]: control.inputs[control.source], [control.businessSource]: control.inputs[control.businessSource] });
    await verifyHashes(path.dirname(controlSource), control.artifacts);
    for (const key of ['buildId', 'project', 'buildInputs', 'projectHashes']) assert.deepEqual(c.project[key], p.project[key]);
    for (const key of ['candidate', 'filterAttributes', 'profileAttributes', 'profilePseudoReplies', 'verifyMessages',
      'profileInstall', 'profilePseudoQueries', 'profileNativeStyles', 'profileRenderAcks', 'profileRenderRequests', 'profileMessageQueue', 'profileViewBackend', 'exercisePageLifecycle', 'exerciseCacheLifecycle', 'arm']) assert.equal(c[key], p[key]);
    assert.equal(!!p.profileInstall, false, 'Profiled timings excluded from reply comparisons');
    assert.deepEqual(c.pidsBefore, p.pidsBefore); assert.deepEqual(c.pidsAfter, p.pidsAfter); assert.deepEqual(c.fresh, p.fresh);
    for (const key of ['app', 'view', 'ui']) assert.equal(c.engine[key].id, p.engine[key].id);
    for (const key of ['benchmarks/probe-wechat-inspector-child-list.mjs', 'benchmarks/inspector-pseudo-replies.mjs',
      'benchmarks/experimental/inspector-child-list.mjs', 'benchmarks/inspector-attribute-cache.mjs', 'benchmarks/inspector-attribute-probe.mjs',
      'benchmarks/inspector-pseudo-queries.mjs', 'benchmarks/inspector-native-styles.mjs', 'benchmarks/inspector-render-requests.mjs', 'benchmarks/inspector-queue-timing.mjs'])
      assert.equal(c.inputs[key], p.inputs[key]);
    assert.equal(control.replay.length, 42);
    result.comparison = result.replay.map((row, i) => {
      const old = control.replay[i];
      for (const key of ['n', 'id', 'inputs', 'pseudoFrames', 'types', 'ackFrames', 'ackErrors']) assert.deepEqual(old[key], row[key]);
      return { n: row.n, id: row.id, controlCallbackMs: old.callbackMs, batchCallbackMs: row.callbackMs,
        pseudoFrames: row.pseudoFrames, controlPseudoSends: old.pseudoSends, batchPseudoSends: row.pseudoSends,
        ...(p.profileRenderAcks ? { ackFrames: row.ackFrames, controlAckSends: old.ackSends, batchAckSends: row.ackSends,
          controlBatchRenderAcks: c.batchRenderAcks, currentBatchRenderAcks: p.batchRenderAcks } : {}) };
    });
  }
  await verifyHashes(root, result.inputs); result.artifacts = await hashFiles(run.results, ['auditor.mjs']);
  result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
finally {
  await writeFile(path.join(run.results, 'audit.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ directory: run.results, state: result.state, checks: result.replay.length, error: result.error }));
}
