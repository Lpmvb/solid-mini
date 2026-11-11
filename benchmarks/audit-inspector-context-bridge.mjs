import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), sources = process.argv.slice(2).map(f => path.relative(root, path.resolve(f)));
assert.equal(sources.length, 2, 'Pass execution-context capture and bridge microprobe');
const [contextSource, source] = sources, run = runPaths(root, 'inspector-context-bridge-audit'); await reserveRun(run);
const result = { state: 'running', contextSource, source,
  limits: 'Offline integrity, callback-count, interleaving, summary and owned-cleanup audit. Synthetic copy cost is not actual SDK message cost or a stable business benchmark. Zero-duration samples are below timer resolution.' };
try {
  const script = 'benchmarks/audit-inspector-context-bridge.mjs';
  result.inputs = await hashFiles(root, [contextSource, source, script, 'benchmarks/shared/evidence.mjs']);
  await cp(script, path.join(run.results, 'audit.mjs'), { errorOnExist: true });
  const c = JSON.parse(await readFile(contextSource)), p = JSON.parse(await readFile(source));
  assert.equal(c.state, 'complete'); assert.equal(p.state, 'complete'); assert.equal(c.source, p.source);
  assert.equal(c.preloadSource, p.preloadSource);
  const original = JSON.parse(await readFile(p.source)), preload = JSON.parse(await readFile(p.preloadSource));
  const priorContext = JSON.parse(await readFile(p.contextSource));
  assert.equal(priorContext.state, 'complete'); assert.equal(priorContext.source, c.source);
  for (const [record, directory, name, input] of [
    [c, path.dirname(contextSource), 'capture.mjs', 'benchmarks/capture-inspector-dispatch-context.mjs'],
    [p, path.dirname(source), 'probe.mjs', 'benchmarks/probe-inspector-context-bridge.mjs'],
  ]) {
    await verifyHashes(directory, record.artifacts);
    assert.equal(createHash('sha256').update(await readFile(path.join(directory, name))).digest('hex'), record.inputs[input]);
    assert.deepEqual(record.pidsBefore, original.pidsAfter); assert.deepEqual(record.pidsAfter, record.pidsBefore);
    for (const key of ['app', 'view', 'ui']) assert.equal(record.engine[key].id, original.engine[key].id);
  }
  const event = c.observation.scripts[0]; assert.equal(c.observation.scripts.length, 1);
  assert.equal(event.executionContextAuxData.type, 'isolated'); assert.equal(event.executionContextAuxData.isDefault, false);
  assert.equal(event.hash, preload.runtime.sha256);
  assert.equal(c.initialDebuggerDisabled, true); assert.equal(c.observation.owned, true);
  assert.equal(c.observation.restored, true); assert.equal(c.observation.disposed, true); assert.deepEqual(c.observation.errors, []);
  assert.equal(c.defaultWorld.rows, 0); assert.equal(c.preloadWorld.rows, 0);
  for (const name of ['setup', 'send', 'onMessage', 'setLogicReady']) {
    assert.match(c.defaultWorld.methods[name].source, /\[native code\]/);
    assert.equal(c.defaultWorld.methods[name].writable, false); assert.equal(c.defaultWorld.methods[name].configurable, false);
  }
  result.runtimeSources = [];
  for (const entry of c.runtimeSources ?? []) {
    const bytes = await readFile(entry.file);
    assert.equal(bytes.length, entry.bytes); assert.equal(createHash('sha256').update(bytes).digest('hex'), entry.sha256);
    result.runtimeSources.push({ url: entry.url, bytes: entry.bytes, sha256: entry.sha256 });
  }
  const b = p.probe; assert.deepEqual(b.errors, []); assert.equal(p.initialDebuggerDisabled, true);
  assert.equal(p.finalDebuggerDisabled, true);
  assert.equal(b.initial.exists, false); assert.equal(b.initial.cmd, p.config.cmd);
  assert.equal(b.callback.source, 'function () { [native code] }');
  for (const key of ['debuggerRestoredDisabled', 'subscriptionDisposed', 'handlesReleased']) assert.equal(b.cleanup[key], true);
  assert.equal(b.cleanup.mainWorld.rows, 0); assert.equal(b.cleanup.mainWorld.keyAbsent, true);
  assert.equal(b.cleanup.service.keyAbsent, true);
  const recovered = p.recoverySource ? 1 : 0;
  assert.equal(b.cleanup.service.size, b.initial.size - recovered);
  if (recovered) {
    const prior = JSON.parse(await readFile(p.recoverySource)); assert.equal(prior.state, 'failed');
    assert.equal(prior.source, p.source); assert.equal(prior.config.cmd, p.config.recover.cmd);
    assert.equal(prior.probe.initial.exists, false); assert.deepEqual(b.recovery, { removed: 1, keyAbsent: true });
    assert.equal(b.cleanup.service.size, prior.probe.initial.size);
    result.recoveredFailure = p.recoverySource;
  }
  const samples = b.measurement.samples; assert.equal(samples.length, 60); assert.equal(b.measurement.checks, 500);
  const sizes = [0, 1, 100, 1000, 5000], order = ['bridge', 'local', 'local', 'bridge'];
  let index = 0; result.replay = [];
  for (const size of sizes) {
    for (let round = 0; round < 3; round++) for (const arm of order) {
      const sample = samples[index++]; assert.equal(sample.size, size); assert.equal(sample.round, round);
      assert.equal(sample.arm, arm); assert.equal(sample.calls, 8);
      assert(Number.isFinite(sample.elapsedMs) && sample.elapsedMs >= 0);
    }
    const group = samples.filter(s => s.size === size), bytes = [...new Set(group.map(s => s.jsonBytes))];
    assert.equal(bytes.length, 1); assert(Number.isInteger(bytes[0]) && bytes[0] > 0);
    const med = arm => { const times = group.filter(s => s.arm === arm).map(s => s.elapsedMs / s.calls).sort((a,b) => a-b);
      assert.equal(times.length, 6); return (times[2] + times[3]) / 2; };
    result.replay.push({ size, jsonBytes: bytes[0], bridgeMedianMsPerCall: med('bridge'), localMedianMsPerCall: med('local') });
  }
  assert.deepEqual(result.replay, p.summary);
  result.offMessageRetainedOwnListener = b.cleanup.service.offMessageRetained;
  result.sdkPageCommandListeners = b.initial.listeners.find(l => l.cmd === '51')?.count ?? null;
  result.calls = { bridge: 250, local: 250, measured: 480, warmup: 20 };
  await verifyHashes(root, result.inputs); result.artifacts = await hashFiles(run.results, ['audit.mjs']);
  result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
await writeFile(path.join(run.results, 'audit.json'), JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify({ directory: run.results, state: result.state, replay: result.replay, error: result.error }));
