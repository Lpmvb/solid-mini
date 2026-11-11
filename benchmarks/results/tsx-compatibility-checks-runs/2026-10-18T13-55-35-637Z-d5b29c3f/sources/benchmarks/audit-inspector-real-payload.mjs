import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), source = path.relative(root, path.resolve(process.argv[2]));
const run = runPaths(root, 'inspector-real-payload-audit'); await reserveRun(run);
const result = { state: 'running', source,
  limits: 'Offline real-payload integrity, ABBA, summary, original scene and owned cleanup audit. Native empty callback measures bridge/proxy cost without business consumers. Not a stable benchmark or proof of the previous unknown CPU frame.' };
const json = async f => JSON.parse(await readFile(f));
try {
  const script = 'benchmarks/audit-inspector-real-payload.mjs';
  result.inputs = await hashFiles(root, [source, script, 'benchmarks/shared/evidence.mjs']);
  await cp(script, path.join(run.results, 'auditor.mjs'), { errorOnExist: true });
  const p = await json(source); assert.equal(p.state, 'complete');
  await verifyHashes(path.dirname(source), p.artifacts);
  for (const [file, input] of [['probe.mjs', 'benchmarks/probe-inspector-real-payload.mjs'], ['listeners.mjs', 'benchmarks/inspector-view-listeners.mjs']])
    assert.equal(createHash('sha256').update(await readFile(path.join(path.dirname(source), file))).digest('hex'), p.inputs[input]);
  const scene = await json(p.source), business = await json(p.businessSource), listener = await json(p.listenerSource);
  for (const item of [scene, business, listener]) assert.equal(item.state, 'complete');
  assert.equal(business.source, p.source); assert.equal(listener.source, p.source); assert.equal(listener.businessSource, p.businessSource);
  await verifyHashes(root, business.inputs); await verifyHashes(root, listener.inputs);
  await verifyHashes(path.dirname(p.listenerSource), listener.artifacts);
  assert.equal(scene.viewListenerRestored.restored, true); assert.equal(scene.viewListenerHandlesReleased, true);
  assert.equal(scene.restored.restored, true); assert.equal(scene.checks.at(-1).id, 'clear');
  assert.deepEqual(p.pidsBefore, scene.pidsAfter); assert.deepEqual(p.pidsAfter, p.pidsBefore);
  for (const key of ['app', 'view', 'ui']) assert.equal(p.engine[key].id, scene.engine[key].id);
  assert.equal(p.engine.nativeView.rows, 0); assert.equal(p.finalRows, 0);
  const a = p.acquisition; assert.deepEqual(a.errors, []);
  assert.equal(a.initialDebuggerDisabled, true); assert.equal(a.sourceMatched, true); assert.equal(a.initial.exists, false);
  assert.equal(a.initial.cmd, p.config.cmd); assert.equal(p.config.retainCallback, true);
  for (const key of ['breakpointRemoved', 'debuggerRestoredDisabled', 'subscriptionDisposed']) assert.equal(a.cleanup[key], true);
  assert.equal(a.cleanup.page.rows, 0); assert.equal(a.cleanup.page.keyAbsent, true);
  assert.equal(a.cleanup.service.keyAbsent, true); assert.equal(a.cleanup.service.size, a.initial.size);
  assert.equal(p.serviceAfter.absent, true); assert.equal(p.serviceAfter.size, a.initial.size);
  assert.equal(p.handlesReleased, true); assert.equal(p.finalDebuggerDisabled, true);
  const payload = await readFile(p.payload.sourceFile, 'utf8');
  assert.equal(createHash('sha256').update(payload).digest('hex'), p.payload.sha256);
  assert.equal(Buffer.byteLength(payload), p.payload.bytes);
  assert.equal(p.payload.sha256, listener.payloads[0].sha256); assert.equal(JSON.parse(payload).command, p.payload.command);
  const m = p.measurement; assert.equal(m.checks, 28); assert.equal(m.samples.length, 12);
  assert.equal(m.command, p.payload.command); assert.equal(m.jsonBytes, p.payload.bytes);
  assert.equal(m.callbackSource, 'function () { [native code] }'); assert.equal(m.localSource, 'function(){}');
  let index = 0;
  for (let round = 0; round < 3; round++) for (const arm of ['bridge', 'local', 'local', 'bridge']) {
    const s = m.samples[index++]; assert.equal(s.round, round); assert.equal(s.arm, arm); assert.equal(s.calls, 2);
    assert(Number.isFinite(s.elapsedMs) && s.elapsedMs >= 0);
  }
  result.summary = Object.fromEntries(['bridge', 'local'].map(arm => {
    const times = m.samples.filter(s => s.arm === arm).map(s => s.elapsedMs / s.calls).sort((a,b) => a-b);
    assert.equal(times.length, 6); return [arm + 'MedianMsPerCall', (times[2] + times[3]) / 2];
  }));
  assert.deepEqual(result.summary, p.summary); result.payload = p.payload;
  result.calls = { measured: 24, warmup: 4, bridge: 14, local: 14 };
  await verifyHashes(root, result.inputs); result.artifacts = await hashFiles(run.results, ['auditor.mjs']);
  result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
await writeFile(path.join(run.results, 'audit.json'), JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify({ directory: run.results, state: result.state, summary: result.summary, error: result.error }));
