import assert from 'node:assert/strict';
import { copyFile, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const [matrixId, captureId, consoleId, developmentLog, defaultLog] = process.argv.slice(2);
for (const id of [matrixId, captureId, consoleId]) assert(/^[a-z0-9-]+$/i.test(id ?? ''));
const run = runPaths(root, 'component-callback-failure-audit'); await reserveRun(run);
try {
  const inputs = await hashFiles(root, ['benchmarks/audit-component-callback-failure.mjs', 'benchmarks/shared/evidence.mjs']);
  const files = [
    `benchmarks/results/wechat-column-component-runs/${matrixId}/results.json`,
    `benchmarks/results/component-callback-failure-runs/${captureId}/capture.json`,
    `benchmarks/results/appservice-console-retention-runs/${consoleId}/probe.json`,
  ];
  const sources = await hashFiles(root, files);
  const [matrix, capture, consoleProbe] = await Promise.all(files.map(async file => JSON.parse(await readFile(path.join(root, file)))));
  assert.equal(matrix.state, 'failed'); assert.equal(capture.state, 'complete'); assert.equal(consoleProbe.state, 'complete');
  assert.equal(capture.source, files[0]); assert.equal(consoleProbe.source, files[0]);
  for (const [file, state] of files.map((file, index) => [file, index ? 'complete' : 'failed'])) {
    const metaFile = path.join(path.dirname(file), 'run.json'); Object.assign(sources, await hashFiles(root, [metaFile]));
    assert.equal(JSON.parse(await readFile(path.join(root, metaFile))).state, state);
  }
  assert.equal(matrix.methodology.suite, 'all'); assert.deepEqual(matrix.methodology.sizes, [100, 1000, 5000]);
  assert.equal(matrix.methodology.rounds, 3); assert.equal(matrix.exceptions.length, 0);
  const arms = ['flat-local', 'split-index', 'flat-component', 'split-component-hot', 'split-component-scalar',
    'framework-split-component', 'column-list-component', 'native-value-component', 'native-deferred-component',
    'vue-split-component', 'framework-sync-component', 'public-component', 'public-list-component'];
  assert.deepEqual(matrix.methodology.arms.map(arm => arm.name), arms);
  const steps = ['install', 'visible-one', 'visible-last', 'metadata-one', 'range', 'hide', 'hidden-one', 'hidden-range', 'show'];
  const structures = ['move', 'update-moved', 'remove', 'append', 'clear'];
  const expected = [];
  for (let round = -1; round < 3; round++) {
    const offset = (round + 1) % arms.length;
    for (const arm of [...arms.slice(offset), ...arms.slice(0, offset)]) for (const n of [100, 1000, 5000])
      for (const id of [...steps, ...(round === -1 ? structures : [])]) expected.push({ round, arm, n, id, structural: structures.includes(id) });
  }
  assert.equal(expected.length, 1599);
  const identity = entry => Object.fromEntries(['round', 'arm', 'n', 'id', 'structural'].map(key => [key, key === 'structural' ? !!entry[key] : entry[key]]));
  assert.equal(matrix.correctness.length, 780); assert.equal(matrix.measurements.length, 234);
  assert.deepEqual(matrix.correctness.map(identity), expected.slice(0, 780));
  assert.deepEqual(matrix.measurements.map(identity), expected.slice(0, 780).filter(entry => entry.round >= 0));
  assert.deepEqual(identity(matrix.pendingSample), expected[780]);
  assert.deepEqual(expected[780], { round: 0, arm: 'vue-split-component', n: 5000, id: 'install', structural: false });
  assert.equal(matrix.pendingSample.phase, 'measure'); assert.match(matrix.error, /Window callback barrier timed out after 45000 ms/);
  for (const check of matrix.correctness) for (const flag of ['model', 'view', 'wxml', 'branches', 'callback', 'replay', 'patchKeys']) assert.equal(check[flag], true);
  for (const sample of matrix.measurements) {
    assert.equal(sample.clock, 'Date.now'); assert.equal(sample.pending, 0);
    assert.equal(sample.bytes, sample.patches.reduce((total, patch) => total + Buffer.byteLength(patch), 0));
    assert.equal(sample.calls, sample.patches.length);
  }
  const evidence = matrix.projectEvidence;
  for (const entry of matrix.debugRecords) {
    assert.equal(entry.control.state, 'restored');
    assert.equal(entry.control.restored.enabled, entry.control.initial.enabled);
    assert.equal(entry.control.discards, entry.control.releases.length);
    for (const release of entry.control.releases) {
      assert.equal(release.before - release.removed, release.after);
      assert.equal(release.reverseBefore - release.reverseRemoved, release.reverseIds);
      assert.equal(release.after, release.connected);
    }
    for (const checkpoint of entry.control.checkpoints) assert.equal(checkpoint.indexes.detached, 0);
  }
  assert.equal(matrix.debugRestoreError, undefined);
  const before = capture.before;
  for (const state of [before, capture.after, consoleProbe.before, consoleProbe.after]) {
    assert.equal(state.build, evidence.buildId); assert.equal(state.route, 'pages/vue-split-component/index');
    assert.equal(state.components.pending, 0); assert.equal(state.components.instances, 5000);
  }
  assert.equal(before.pageTrace.pending, 0); assert.equal(before.modelRows, 5000); assert.equal(before.propsRows, 5000);
  assert.equal(before.submissions.length, 1);
  const lateCallbackMs = before.submissions[0].callback - before.submissions[0].started;
  assert(lateCallbackMs > matrix.methodology.settleBudgetMs);
  const view = capture.renderers.find(entry => entry.url.includes('/__pageframe__/'));
  assert(view.pid > 0); assert.equal(view.census.rows, 5000); assert.equal(view.census.high + view.census.low, 5000);
  assert.deepEqual(consoleProbe.after, consoleProbe.before); assert.equal(consoleProbe.samples.length, 6);
  assert.equal(consoleProbe.releasedBytes, consoleProbe.samples[2].heap.usedSize - consoleProbe.samples[5].heap.usedSize);
  await verifyHashes(root, evidence.buildInputs); await verifyHashes(root, evidence.bundleHashes);
  await verifyHashes(evidence.project, evidence.projectHashes); await verifyHashes(root, capture.inputs);
  await verifyHashes(root, consoleProbe.inputs);
  for (const shot of matrix.screenshots) await verifyHashes(path.join(root, path.dirname(files[0])), { [shot.file]: shot[shot.file] });
  const logs = {};
  for (const [condition, file] of [['development', developmentLog], ['default', defaultLog]]) {
    const log = await readFile(file, 'utf8'); assert.match(log, /(?:#|\u2139) tests 173\b/);
    assert.match(log, /(?:#|\u2139) pass 173\b/); assert.match(log, /(?:#|\u2139) fail 0\b/);
    await copyFile(file, path.join(run.results, `${condition}.txt`));
    logs[condition] = await hashFiles(run.results, [`${condition}.txt`]);
  }
  await verifyHashes(root, inputs); await verifyHashes(root, sources);
  await writeFile(path.join(run.results, 'audit.json'), JSON.stringify({ state: 'passed', inputs, sources, logs,
    verifiedPrefixChecks: 780, formalSamples: 234, fullRequiredChecks: 1599, fullRequiredSamples: 1053,
    lateCallbackMs, viewRows: 5000, appserviceConsoleReleasedBytes: consoleProbe.releasedBytes,
    appserviceControlVariationBytes: consoleProbe.controlVariationBytes,
    limits: 'Consistency and integrity audit of a failed matrix and subsequent observations. Prefix is complete only up to the first rejected install. Later convergence is not acceptance of the failed sample; coarse DOM counts are not full row identity validation. Console negative control does not identify the remaining AppService retainers or establish the cause of the long callback. No full matrix, SDK fix or performance-speedup claim.' }, null, 2) + '\n', { flag: 'wx' });
  completeRun(run); console.log(`Saved ${path.relative(root, run.results)}`);
} catch (error) { failRun(run, error); throw error; }
