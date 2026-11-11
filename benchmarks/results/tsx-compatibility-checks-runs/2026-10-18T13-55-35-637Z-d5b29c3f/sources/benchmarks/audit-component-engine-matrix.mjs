import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), source = process.argv[2];
assert(source, 'Pass the completed engine matrix results.json');
const run = runPaths(root, 'component-engine-matrix-audit'); await reserveRun(run);
const result = { state: 'running', source,
  scope: 'Offline matrix completeness, actual engine and native identity coverage, unchanged input/artifact hashes, and independent three-sample timing summary. No extra measurement or historical-result rewrite.' };
try {
  const record = JSON.parse(await readFile(source));
  const metadata = JSON.parse(await readFile(path.join(path.dirname(source), 'run.json')));
  assert.equal(record.state, 'passed'); assert.equal(metadata.state, 'complete');
  const { methodology: m, projectEvidence: e } = record;
  assert.equal(m.suite, 'all'); assert.equal(m.arms.length, 13);
  assert.deepEqual(m.sizes, [100, 1000, 5000]); assert.equal(m.rounds, 3);
  assert.equal(m.settleBudgetMs, 45000); assert.equal(m.stepBudgetMs, 300000);
  assert.equal(m.engine.requiredActual, 'glass-easel');
  assert.equal(record.exceptions.length, 0);
  await verifyHashes(root, e.buildInputs); await verifyHashes(root, e.bundleHashes);
  await verifyHashes(e.project, e.projectHashes);
  assert.equal(record.screenshots.length, 13);
  for (const shot of record.screenshots) await verifyHashes(path.dirname(source), { [shot.file]: shot[shot.file] });
  assert.equal(record.engines.length, 52);
  const engineKeys = new Set();
  for (const { round, arm, engine } of record.engines) {
    assert(Number.isInteger(round) && round >= -1 && round < 3 && m.arms.some(a => a.name === arm));
    const key = `${round}/${arm}`; assert(!engineKeys.has(key)); engineKeys.add(key);
    assert.equal(engine.logical.framework, 'glass-easel'); assert.equal(engine.nativeView.framework, 'glass-easel');
    assert.equal(engine.logical.legacyAllocator, null);
    assert.match(engine.logical.generator.gen, /e\+=1/);
    assert.doesNotMatch(engine.logical.generator.gen, /random/);
    assert.equal(engine.current.build, e.buildId); assert.equal(engine.current.route, `pages/${arm}/index`);
  }
  const ids = ['install', 'visible-one', 'visible-last', 'metadata-one', 'range', 'hide', 'hidden-one', 'hidden-range', 'show'];
  const structure = ['move', 'update-moved', 'remove', 'append', 'clear'];
  const expected = new Set();
  for (let round = -1; round < 3; round++) for (const arm of m.arms) for (const n of m.sizes) {
    for (const id of [...ids, ...(round === -1 ? structure : [])]) expected.add(`${round}/${arm.name}/${n}/${id}`);
  }
  const accepted = new Set(); let nativeHosts = 0, nativeChecks = 0;
  for (const check of record.correctness) {
    const key = `${check.round}/${check.arm}/${check.n}/${check.id}`;
    assert(expected.has(key) && !accepted.has(key), 'Exactly one check per required operation'); accepted.add(key);
    for (const field of ['model', 'view', 'wxml', 'branches', 'callback', 'replay', 'patchKeys']) assert.equal(check[field], true);
    const arm = m.arms.find(a => a.name === check.arm);
    assert.equal(!!check.structural, structure.includes(check.id));
    if (arm.component) {
      assert.equal(check.nativeIdentity.hosts, check.wxmlRows);
      assert.equal(check.nativeIdentity.uniqueNativeIds, check.wxmlRows);
      nativeHosts += check.nativeIdentity.hosts; nativeChecks++;
    }
  }
  assert.equal(accepted.size, 1599); assert.equal(accepted.size, expected.size);
  assert.equal(record.measurements.length, 1053);
  const measured = new Set();
  for (const sample of record.measurements) {
    const key = `${sample.round}/${sample.arm}/${sample.n}/${sample.id}`;
    assert(sample.round >= 0 && ids.includes(sample.id) && accepted.has(key) && !measured.has(key)); measured.add(key);
    assert.equal(sample.clock, 'Date.now'); assert.equal(sample.pending, 0);
    if (m.arms.find(a => a.name === sample.arm).component) assert.equal(sample.componentPending, 0);
  }
  assert.equal(record.summary.length, 27);
  const median = values => {
    const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
    return sorted.length ? { median: sorted[Math.floor(sorted.length / 2)], min: sorted[0], max: sorted.at(-1) } : null;
  };
  for (const cell of record.summary) for (const arm of m.arms) {
    const samples = record.measurements.filter(s => s.arm === arm.name && s.n === cell.n && s.id === cell.id);
    assert.equal(samples.length, 3); assert.deepEqual(samples.map(s => s.round).sort(), [0, 1, 2]);
    for (const field of ['callbackMs', 'componentCallbackMs', 'componentCalls', 'hostViewBytes']) {
      assert.deepEqual(cell.arms[arm.name][field], median(samples.map(s => s[field])));
    }
    for (const field of ['bytes', 'calls', 'wxmlRows', 'componentInstances']) {
      assert.equal(new Set(samples.map(s => s[field])).size, 1);
      assert.equal(cell.arms[arm.name][field], samples[0][field]);
    }
  }
  result.inputs = await hashFiles(root, [source, path.join(path.dirname(source), 'run.json'),
    'benchmarks/audit-component-engine-matrix.mjs']);
  await writeFile(path.join(run.results, 'audit-source.mjs'), await readFile(new URL(import.meta.url)));
  if (process.argv[3]) await writeFile(path.join(run.results, 'matrix.log'), await readFile(process.argv[3]));
  result.artifacts = await hashFiles(run.results, ['audit-source.mjs', ...(process.argv[3] ? ['matrix.log'] : [])]);
  Object.assign(result, { state: 'complete', checks: accepted.size, measurements: measured.size,
    nativeChecks, nativeHosts, engineChecks: record.engines.length, screenshots: record.screenshots.length,
    transportRecoveries: record.transportRecoveries.length });
  completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); throw error; }
finally {
  await writeFile(path.join(run.results, 'audit.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ directory: run.results, state: result.state, checks: result.checks }));
}
