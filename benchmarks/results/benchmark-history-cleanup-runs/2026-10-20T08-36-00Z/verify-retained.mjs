import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cases, oracle, means } from '../../../upstream-standard/protocol.mjs';

const directory = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(directory, '../../../..');
const hashes = JSON.parse(await readFile(path.join(directory, 'retained-hashes.json'), 'utf8'));
const sha = async file => createHash('sha256').update(await readFile(file)).digest('hex');
for (const [file, hash] of Object.entries(hashes)) {
  assert.equal(await sha(path.join(root, file)), hash, file);
}
let androidSamples = 0;
let androidFiles = 0;
for (const run of ['2026-10-19T01-43-43-459Z-46b64acf', '2026-10-19T01-51-07-244Z-d55c4f95']) {
  const base = path.join(root, 'benchmarks/results/device-lab-prepare-runs', run);
  const rawHashes = JSON.parse(await readFile(path.join(base, 'measurement-hashes.json'), 'utf8'));
  const prep = JSON.parse(await readFile(path.join(base, 'preparation.json'), 'utf8'));
  for (const [prefix, values] of [['', rawHashes], ['sources', prep.project.buildInputs], ['artifacts', prep.project.projectHashes]]) {
    for (const [file, hash] of Object.entries(values)) {
      assert.equal(await sha(path.join(base, prefix, file)), hash, file);
      androidFiles++;
    }
  }
  const data = JSON.parse(await readFile(path.join(base, 'device/measurements.json'), 'utf8'));
  assert.equal(data.state, 'complete');
  assert.equal(data.buildId, prep.project.buildId);
  assert.equal(data.samples.length, 250);
  assert.equal(data.memory.length, 30);
  assert.deepEqual(data.errors, []);
  androidSamples += data.samples.length;
}
const current = path.join(root, 'benchmarks/results/upstream-tsx-runs/2026-10-18T13-28-27-430Z-0dac4e0a');
const report = JSON.parse(await readFile(path.join(current, 'results.json'), 'utf8'));
assert.equal(report.state, 'passed');
assert.equal(report.samples.length, 564);
assert.equal(report.checks.length, 576);
assert.deepEqual(report.exceptions, []);
assert.deepEqual(report.recoveries, []);
assert.deepEqual(report.summary, means(report.samples));
for (const [file, hash] of Object.entries(report.screenshots)) {
  assert.equal(await sha(path.join(current, file)), hash, file);
}
for (const [file, hash] of Object.entries(report.projectEvidence.bundleHashes)) {
  assert.equal(await sha(path.join(root, file)), hash, file);
}
let replayed = 0;
for (const arm of report.arms) for (let round = 0; round < 3; round++) for (const scenario of cases) {
  const model = oracle();
  const steps = [...(scenario.setup ? [{ method: scenario.setup, label: 'setup' }] : []), ...scenario.steps];
  for (const step of steps) {
    const expected = model.apply(step.method);
    const check = report.checks.find(row => row.round === round && row.arm === arm && row.case === scenario.id && row.step === step.label);
    assert(check?.passed);
    const file = path.join(current, check.file);
    assert.equal(await sha(file), check[check.file], check.file);
    const raw = JSON.parse(await readFile(file, 'utf8'));
    assert.equal(raw.pending, 0);
    for (const key of ['listData', 'listData2', 'show2']) assert.deepEqual(raw.model[key], expected[key]);
    const rows = expected.show2 ? expected.listData2 : expected.listData;
    assert.equal(raw.nodes.length, rows.length);
    assert(raw.nodes.every(node => node.height > 0 && node.width > 0));
    assert.equal(raw.invalid.length, expected.show2 ? rows.length : 0);
    assert.equal(raw.selected.length, expected.selected.length);
    assert.deepEqual(raw.components.map(value => value.info).sort((a, b) => a.id - b.id), [...rows].sort((a, b) => a.id - b.id));
    replayed++;
  }
}
const cleanup = JSON.parse(await readFile(path.join(directory, 'cleanup.json'), 'utf8'));
assert.equal(cleanup.state, 'complete');
assert.equal(await sha(path.join(root, 'AGENTS.md')), cleanup.agentsSha256);
const verification = { state: 'passed', scope: 'Read-only offline integrity and current formal model replay; no live SDK/device run and no historical replay claim.', retainedFiles: Object.keys(hashes).length, currentSamples: report.samples.length, currentChecksReplayed: replayed, androidSamples, androidFiles };
await writeFile(path.join(directory, 'verification.json'), JSON.stringify(verification, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify(verification, null, 2));
