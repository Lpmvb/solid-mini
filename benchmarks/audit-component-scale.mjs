import assert from 'node:assert/strict';
import { copyFile, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { componentSteps, componentStructureSteps } from './shared/wechat-component.mjs';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const { values } = parseArgs({ options: Object.fromEntries(
  ['full-run', 'before-run', 'after-run', 'test-log'].map(name => [name, { type: 'string' }])) });
const run = runPaths(root, 'component-scale-audit');
await reserveRun(run);
const sources = {}, reports = [];
async function readReport(family, id, name, state) {
  assert(/^[a-z0-9-]+$/i.test(id ?? ''), `Missing ${family} id`);
  const file = `benchmarks/results/${family}-runs/${id}/${name}`;
  const meta = path.join(path.dirname(file), 'run.json');
  Object.assign(sources, await hashFiles(root, [file, meta]));
  const report = JSON.parse(await readFile(path.join(root, file)));
  assert.equal(report.state, state);
  assert.equal(JSON.parse(await readFile(path.join(root, meta))).state, state === 'passed' ? 'complete' : 'failed');
  const evidence = report.projectEvidence;
  await verifyHashes(root, evidence.bundleHashes);
  await verifyHashes(evidence.project, evidence.projectHashes);
  for (const shot of report.screenshots ?? []) await verifyHashes(path.join(root, path.dirname(file)),
    { [shot.file]: shot[shot.file] });
  reports.push({ file, state, buildId: evidence.buildId, artifacts: Object.keys(evidence.projectHashes).length,
    screenshots: report.screenshots?.length ?? 0 });
  return report;
}
try {
  const inputs = await hashFiles(root, ['benchmarks/audit-component-scale.mjs',
    'benchmarks/shared/evidence.mjs', 'benchmarks/shared/wechat-component.mjs']);
  const full = await readReport('wechat-column-component', values['full-run'], 'results.json', 'passed');
  assert.equal(full.methodology.suite, 'all');
  assert.equal(full.methodology.fixtureRevision, 'component-scale-v2');
  assert.equal(full.methodology.arms.length, 13);
  assert.deepEqual(full.methodology.sizes, [100, 1000, 5000]);
  assert.equal(full.methodology.rounds, 3);
  assert.equal(full.exceptions.length, 0);
  assert.equal(full.measurements.length, 1053);
  assert.equal(full.correctness.length, 1599);
  const ids = ['install', ...componentSteps(100).map(s => s.id)];
  const structures = componentStructureSteps(100).map(s => s.id);
  const key = s => JSON.stringify([s.round, s.arm, s.n, s.id, !!s.structural]);
  const checks = new Map(full.correctness.map(s => [key(s), s]));
  assert.equal(checks.size, full.correctness.length, 'No duplicate correctness cells');
  const measured = new Map(full.measurements.map(s => [key(s), s]));
  assert.equal(measured.size, full.measurements.length, 'No duplicate measured cells');
  for (const arm of full.methodology.arms) for (const n of full.methodology.sizes) {
    for (let round = -1; round < 3; round++) for (const id of ids) {
      const identity = { round, arm: arm.name, n, id };
      const check = checks.get(key(identity));
      assert(check, `Missing ${key(identity)}`);
      for (const flag of ['model', 'view', 'wxml', 'branches', 'callback', 'replay', 'patchKeys']) assert.equal(check[flag], true);
      if (round >= 0) {
        const sample = measured.get(key(identity));
        assert(sample, `Missing formal sample ${key(identity)}`);
        assert.equal(sample.pending, 0);
        if (arm.component) assert.equal(sample.componentPending, 0);
      }
    }
    for (const id of structures) assert(checks.has(key({ round: -1, arm: arm.name, n, id, structural: true })));
  }
  await verifyHashes(root, full.projectEvidence.buildInputs);
  const before = await readReport('component-scale-probe', values['before-run'], 'probe.json', 'passed');
  const after = await readReport('component-scale-probe', values['after-run'], 'probe.json', 'passed');
  assert.deepEqual(before.arms, after.arms);
  assert.deepEqual(before.sizes, [1000]);
  assert.deepEqual(before.sizes, after.sizes);
  assert.equal(after.projectEvidence.buildId, full.projectEvidence.buildId);
  assert.equal(before.samples.length, 42);
  assert.equal(after.samples.length, 42);
  assert.equal(before.checks.length, 42);
  assert.equal(after.checks.length, 42);
  const comparison = before.samples.map((sample, index) => {
    const current = after.samples[index];
    for (const field of ['arm', 'n', 'id']) assert.equal(sample[field], current[field]);
    assert.deepEqual(sample.trace.patches, current.trace.patches, 'Identical page wire workload');
    return { arm: sample.arm, n: sample.n, id: sample.id,
      beforeCalls: sample.trace.componentCalls, afterCalls: current.trace.componentCalls,
      beforeMs: sample.trace.componentCallbackMs, afterMs: current.trace.componentCallbackMs };
  });
  for (const report of [before, after]) {
    assert.equal(report.exceptions.length, 0);
    await verifyHashes(root, report.inputs);
    await verifyHashes(root, report.source);
  }
  const oldArtifacts = before.projectEvidence.projectHashes, newArtifacts = after.projectEvidence.projectHashes;
  assert.deepEqual(Object.keys(oldArtifacts).sort(), Object.keys(newArtifacts).sort());
  const changed = Object.keys(oldArtifacts).filter(file => oldArtifacts[file] !== newArtifacts[file]);
  const allowed = new Set(['miniprogram/app.js', ...['row-framework', 'row-framework-sync',
    'row-native-value', 'row-native-deferred', 'row-vue'].map(name => `miniprogram/components/${name}/index.js`)]);
  assert(changed.every(file => allowed.has(file)), 'Unexpected page, WXML or runtime artifact change');
  const lists = await readReport('wechat-component-lists', '2026-10-14T12-05-08-612Z-c6788efd', 'verification.json', 'passed');
  assert.equal(lists.checks.length, 48);
  assert.equal(lists.before, lists.restored);
  assert.equal(lists.exceptions.length, 0);
  for (const id of ['2026-10-14T12-11-06-317Z-afd7d932', '2026-10-14T12-25-33-012Z-bfd17dad']) {
    await readReport('wechat-column-component', id, 'results.json', 'failed');
  }
  const logs = {};
  if (values['test-log']) {
    const log = await readFile(values['test-log'], 'utf8');
    assert.equal([...log.matchAll(/tests 157\b/g)].length, 2, 'Both benchmark test conditions completed');
    assert.equal([...log.matchAll(/fail 0\b/g)].length, 2, 'Both benchmark test conditions passed');
    await copyFile(values['test-log'], path.join(run.results, 'tests.txt'));
    Object.assign(logs, await hashFiles(run.results, ['tests.txt']));
  }
  await verifyHashes(root, inputs);
  await verifyHashes(root, sources);
  await writeFile(path.join(run.results, 'audit.json'), JSON.stringify({ inputs, sources, reports,
    transportRecoveries: full.transportRecoveries.length, comparison, changedArtifacts: changed, logs,
    limits: 'Read-only audit. Original failures stay failed. Before/after probes are single sequential diagnostics, not causal performance ratios. Vue fixture is optimized; package/scheduler unchanged. No device, physical input, historical compiler fix or simultaneous 10000-view claim.' }, null, 2) + '\n', { flag: 'wx' });
  completeRun(run); console.log(`Saved ${path.relative(root, run.results)}`);
} catch (error) { failRun(run, error); throw error; }
