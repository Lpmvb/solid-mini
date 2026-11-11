import assert from 'node:assert/strict';
import { copyFile, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const { values } = parseArgs({ options: { run: { type: 'string' },
  'development-log': { type: 'string' }, 'default-log': { type: 'string' } } });
assert(/^[a-z0-9-]+$/i.test(values.run ?? ''), 'Supply the completed full matrix run');
const run = runPaths(root, 'component-debug-control-audit');
await reserveRun(run);
try {
  const inputs = await hashFiles(root, ['benchmarks/audit-component-debug-control.mjs', 'benchmarks/shared/evidence.mjs']);
  const directory = `benchmarks/results/wechat-column-component-runs/${values.run}`;
  const sources = await hashFiles(root, [`${directory}/run.json`, `${directory}/results.json`]);
  const result = JSON.parse(await readFile(path.join(root, directory, 'results.json')));
  const meta = JSON.parse(await readFile(path.join(root, directory, 'run.json')));
  assert.equal(meta.state, 'complete'); assert.equal(result.state, 'passed');
  assert.equal(meta.runId, values.run); assert.equal(result.runId, values.run);
  assert.equal(result.methodology.suite, 'all');
  assert.equal(result.methodology.fixtureRevision, 'component-scale-v2');
  assert.equal(result.methodology.rounds, 3); assert.equal(result.methodology.warmups, 1);
  assert.deepEqual(result.methodology.sizes, [100, 1000, 5000]);
  assert.match(result.methodology.debugRecords, /Explicit simulator instrumentation control/);
  const arms = ['flat-local', 'split-index', 'flat-component', 'split-component-hot',
    'split-component-scalar', 'framework-split-component', 'column-list-component',
    'native-value-component', 'native-deferred-component', 'vue-split-component',
    'framework-sync-component', 'public-component', 'public-list-component'];
  assert.deepEqual(result.methodology.arms.map(arm => arm.name), arms);
  const steps = ['install', 'visible-one', 'visible-last', 'metadata-one', 'range', 'hide',
    'hidden-one', 'hidden-range', 'show'];
  const structural = ['move', 'update-moved', 'remove', 'append', 'clear'];
  const key = entry => JSON.stringify([entry.round, entry.arm, entry.n, entry.id, !!entry.structural]);
  const checks = new Map(result.correctness.map(entry => [key(entry), entry]));
  const samples = new Map(result.measurements.map(entry => [key(entry), entry]));
  assert.equal(checks.size, 1599); assert.equal(result.correctness.length, checks.size);
  assert.equal(samples.size, 1053); assert.equal(result.measurements.length, samples.size);
  assert.equal(result.exceptions.length, 0); assert.equal(result.pendingSample, undefined);
  assert.equal(result.debugRestoreError, undefined); assert.equal(result.witnessFailure, undefined);
  let patchBytes = 0;
  for (const arm of arms) for (const n of [100, 1000, 5000]) for (let round = -1; round < 3; round++) {
    for (const id of [...steps, ...(round === -1 ? structural : [])]) {
      const identity = { round, arm, n, id, structural: structural.includes(id) };
      const check = checks.get(key(identity)); assert(check, `Missing check ${key(identity)}`);
      for (const flag of ['model', 'view', 'wxml', 'branches', 'callback', 'replay', 'patchKeys']) assert.equal(check[flag], true);
      if (round < 0) continue;
      const sample = samples.get(key(identity)); assert(sample, `Missing sample ${key(identity)}`);
      assert.equal(sample.clock, 'Date.now'); assert.equal(sample.pending, 0);
      assert.equal(sample.wxmlRows, check.wxmlRows);
      if (!['flat-local', 'split-index'].includes(arm)) {
        assert.equal(sample.componentPending, 0);
        assert.equal(sample.componentInstances, sample.wxmlRows);
      }
      for (const field of ['synchronousMs', 'barrierMs']) assert(Number.isFinite(sample[field]) && sample[field] >= 0);
      for (const field of ['callbackMs', 'componentCallbackMs']) {
        if (sample[field] != null) assert(Number.isFinite(sample[field]) && sample[field] >= 0);
      }
      assert.equal(sample.calls, sample.patches.length);
      const bytes = sample.patches.reduce((total, json) => {
        assert(JSON.parse(json) && typeof JSON.parse(json) === 'object');
        return total + Buffer.byteLength(json);
      }, 0);
      assert.equal(sample.bytes, bytes); patchBytes += bytes;
    }
  }
  const controls = new Map(result.debugRecords.map(entry => [JSON.stringify([entry.round, entry.arm]), entry.control]));
  assert.equal(controls.size, 52); assert.equal(result.debugRecords.length, controls.size);
  let discards = 0, removedIndexes = 0;
  for (const arm of arms) for (let round = -1; round < 3; round++) {
    const control = controls.get(JSON.stringify([round, arm])); assert(control);
    assert.equal(control.state, 'restored'); assert.equal(control.initial.rows, 0);
    assert.equal(control.context.build, result.projectEvidence.buildId);
    assert.equal(control.context.route, `pages/${arm}/index`); assert(control.view.pid > 0);
    assert.equal(control.restored.enabled, control.initial.enabled);
    assert.equal(control.discards, round === -1 ? 43 : 28);
    assert.equal(control.releases.length, control.discards); discards += control.discards;
    for (const release of control.releases) {
      for (const value of Object.values(release)) assert(Number.isSafeInteger(value) && value >= 0);
      assert.equal(release.before - release.removed, release.after);
      assert.equal(release.reverseBefore - release.reverseRemoved, release.reverseIds);
      assert.equal(release.connected, release.after); removedIndexes += release.removed;
    }
    assert.deepEqual(control.checkpoints.map(entry => entry.label), [100, 1000, 5000].map(n => ({ round, arm, n })));
    for (const checkpoint of control.checkpoints) {
      assert.equal(checkpoint.inspector.enabled, false); assert.equal(checkpoint.indexes.detached, 0);
      assert(checkpoint.heap.usedSize > 0); assert(checkpoint.dom.nodes > 0);
    }
  }
  const evidence = result.projectEvidence;
  await verifyHashes(root, evidence.buildInputs); await verifyHashes(root, evidence.bundleHashes);
  await verifyHashes(evidence.project, evidence.projectHashes);
  for (const shot of result.screenshots) await verifyHashes(path.join(root, directory), { [shot.file]: shot[shot.file] });
  assert.equal(result.screenshots.length, 13);
  const logs = {};
  for (const condition of ['development', 'default']) {
    assert(values[`${condition}-log`], `Supply the latest ${condition} regression log`);
    const log = await readFile(values[`${condition}-log`], 'utf8');
    const tests = log.match(/(?:#|\u2139) tests (\d+)/)?.[1];
    assert(Number(tests) > 0, 'Missing completed test count');
    assert.match(log, /(?:#|\u2139) fail 0\b/);
    assert.match(log, new RegExp(`(?:#|\u2139) pass ${tests}\\b`));
    await copyFile(values[`${condition}-log`], path.join(run.results, `${condition}.txt`));
    logs[condition] = { tests: Number(tests), hashes: await hashFiles(run.results, [`${condition}.txt`]) };
  }
  assert.equal(logs.development.tests, logs.default.tests);
  await verifyHashes(root, inputs); await verifyHashes(root, sources);
  await writeFile(path.join(run.results, 'audit.json'), JSON.stringify({ state: 'passed', inputs, sources,
    sourceRun: values.run, buildId: evidence.buildId, samples: samples.size, checks: checks.size,
    controls: controls.size, discards, removedIndexes, patchBytes, screenshots: result.screenshots.length,
    artifacts: Object.keys(evidence.projectHashes).length, transportRecoveries: result.transportRecoveries,
    logs, limits: 'Independent offline coverage, raw wire bytes, control accounting and source/artifact integrity audit. WXML/model truth relies on the recorded live verifier; this is not another DOM execution. Explicit debug environment only. No default-environment speedup, SDK deployment fix, historical cause, simultaneous 10000-row or device claim.' }, null, 2) + '\n', { flag: 'wx' });
  completeRun(run); console.log(`Saved ${path.relative(root, run.results)}`);
} catch (error) { failRun(run, error); throw error; }
