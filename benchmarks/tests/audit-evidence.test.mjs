import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { auditInventory, auditReport } from '../audit-evidence.mjs';

const sha256 = value => createHash('sha256').update(value).digest('hex');

test('missing provenance stays unknown and comparison links remain explicit', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'solid-mini-audit-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(path.join(root, 'before.json'), '{"historical":true}');
  await writeFile(path.join(root, 'comparison.json'), JSON.stringify({ evidence: { baseline: 'before.json', optimized: 'missing.json' } }));
  const report = await auditReport(root, 'comparison.json');
  assert.equal(report.inputStatus, 'not recorded');
  assert.equal(report.comparisonOnly, true);
  assert.equal(report.references[0].currentSha256, sha256('{"historical":true}'));
  assert.equal(report.references[1].currentSha256, null);
});

test('source drift, missing build artifacts and terminal failure remain distinct', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'solid-mini-audit-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, 'src'));
  await mkdir(path.join(root, 'benchmarks/results/node-runs/one'), { recursive: true });
  await writeFile(path.join(root, 'src/runtime.ts'), 'new');
  await writeFile(path.join(root, 'package-lock.json'), 'same');
  const directory = 'benchmarks/results/node-runs/one';
  await writeFile(path.join(root, directory, 'run.json'), '{"state":"failed","runId":"one"}');
  await writeFile(path.join(root, directory, 'node.json'), JSON.stringify({
    hashes: { 'src/runtime.ts': sha256('old'), 'package-lock.json': sha256('same') },
    bundleHashes: { 'benchmarks/.generated/deleted.cjs': sha256('old bundle') },
  }));
  const report = await auditReport(root, `${directory}/node.json`);
  assert.equal(report.runState, 'failed');
  assert.equal(report.inputStatus, 'recorded inputs drift');
  assert.equal(report.inputs[0].category, 'runtime');
  assert.equal(report.inputs[0].state, 'drift');
  assert.equal(report.inputs[1].state, 'match');
  assert.equal(report.artifacts[0].state, 'missing');
});

test('a second report cannot silently change a shared input during an inventory', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'solid-mini-audit-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(path.join(root, 'input.txt'), 'first');
  await writeFile(path.join(root, 'report.json'), JSON.stringify({ hashes: { 'input.txt': sha256('first') } }));
  const observed = new Map();
  await auditReport(root, 'report.json', observed);
  await writeFile(path.join(root, 'input.txt'), 'changed while auditing');
  await assert.rejects(auditReport(root, 'report.json', observed), /Input changed during inventory/);
});

test('failed runs without a measurement are included and artifact JSON is not a report', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'solid-mini-audit-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const failure = 'benchmarks/results/costs-runs/failed';
  const artifacts = 'benchmarks/results/wechat-runs/one/artifacts';
  await mkdir(path.join(root, failure), { recursive: true });
  await mkdir(path.join(root, artifacts), { recursive: true });
  await writeFile(path.join(root, failure, 'run.json'), '{"runId":"failed","state":"failed","error":"fixture crash"}');
  await writeFile(path.join(root, artifacts, 'results.json'), '{"not":"measurement"}');
  const inventory = await auditInventory(root);
  assert.equal(inventory.reports.length, 0);
  assert.deepEqual(inventory.runs, [{ file: `${failure}/run.json`, runId: 'failed', state: 'failed', error: 'fixture crash' }]);
});

test('list and encoding experiments, rendered columns, column UI, resources, size and startup reports include artifacts', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'solid-mini-audit-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const [kind, name] of [['batch-list', 'batch-list.json'], ['resources', 'resources.json'],
    ['column-list', 'column-list.json'], ['wechat-columns', 'results.json'],
    ['wechat-column-ui', 'results.json'], ['window-list', 'window-list.json'],
    ['wechat-window', 'results.json'], ['encoding', 'encoding.json'],
    ['size', 'size.json'], ['wechat-startup', 'startup.json'],
    ['wechat-column-component-probe', 'witness-probe.json'], ['tsx', 'tsx.json']]) {
    const directory = `benchmarks/results/${kind}-runs/one`;
    await mkdir(path.join(root, directory), { recursive: true });
    await writeFile(path.join(root, directory, 'run.json'), JSON.stringify({ runId: 'one', state: 'complete' }));
    const artifact = `${directory}/runtime.cjs`;
    await writeFile(path.join(root, artifact), kind);
    await writeFile(path.join(root, directory, name), JSON.stringify({
      purpose: 'fixture inventory', bundleHashes: { [artifact]: sha256(kind) },
    }));
  }
  const inventory = await auditInventory(root);
  assert.equal(inventory.reports.length, 12);
  assert.equal(inventory.runs.length, 12);
  for (const report of inventory.reports) {
    assert.equal(report.runState, 'complete');
    assert.equal(report.artifacts.length, 1);
    assert.equal(report.artifacts[0].state, 'match');
  }
});

test('screenshot hashes in each recorded format distinguish matching, changed, missing and unknown evidence', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'solid-mini-audit-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const directory = 'benchmarks/results/wechat-startup-runs/one';
  await mkdir(path.join(root, directory), { recursive: true });
  for (const file of ['sha.png', 'nested.png', 'flat.png', 'changed.png', 'unknown.png']) {
    await writeFile(path.join(root, directory, file), 'image');
  }
  await writeFile(path.join(root, directory, 'startup.json'), JSON.stringify({
    screenshots: [
      { file: 'sha.png', sha256: sha256('image') },
      { file: 'nested.png', hashes: { 'nested.png': sha256('image') } },
      { file: 'flat.png', 'flat.png': sha256('image') },
      { file: 'changed.png', sha256: sha256('previous image'), hashes: { 'changed.png': sha256('image') } },
      { file: 'missing.png', hashes: { 'missing.png': sha256('image') } },
      { file: 'unknown.png' },
    ],
  }));
  const report = await auditReport(root, `${directory}/startup.json`);
  assert.deepEqual(report.screenshots.map(entry => entry.state),
    ['match', 'match', 'match', 'drift', 'missing', 'not recorded']);
  assert(report.screenshots.slice(0, 3).every(entry => entry.recorded === sha256('image')));
});
