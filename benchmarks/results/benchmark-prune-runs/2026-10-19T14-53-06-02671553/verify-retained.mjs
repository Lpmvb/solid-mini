import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cases, oracle, means } from '../../../upstream-standard/protocol.mjs';

const directory = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(directory, '../../../..');
const cleanup = JSON.parse(await readFile(path.join(directory, 'prune.json'), 'utf8'));
const sha = async file => createHash('sha256').update(await readFile(file)).digest('hex');
for (const [file, hash] of Object.entries(cleanup.protectedReportHashes)) {
  assert.equal(await sha(path.join(root, file)), hash, file);
}
for (const copy of cleanup.deduplicatedCopies) {
  assert.equal(await sha(path.join(root, copy.path)), copy.sha256, copy.path);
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
const verification = { state: 'passed', scope: 'Offline retained report hashes, audit aliases, current formal samples/means, archived bundle/screenshot hashes and full-view model replay. No live source/build/SDK or phone validation.', protectedReportHashes: Object.keys(cleanup.protectedReportHashes).length, duplicateAliases: cleanup.deduplicatedCopies.length, currentSamples: report.samples.length, currentChecksReplayed: replayed };
await writeFile(path.join(directory, 'verification.json'), JSON.stringify(verification, null, 2) + '\n');
console.log(JSON.stringify(verification, null, 2));
