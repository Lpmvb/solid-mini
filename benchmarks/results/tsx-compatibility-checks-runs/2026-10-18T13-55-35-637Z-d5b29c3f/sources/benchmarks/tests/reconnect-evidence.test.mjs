import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { reconnectEvidence } from '../reconnect-evidence.mjs';
import { hashFiles } from '../shared/evidence.mjs';

test('verifier-only reconnect records drift, seals copied artifacts, and refuses application drift', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'solid-mini-reconnect-'));
  try {
    const project = path.join(root, 'project'), results = path.join(root, 'results');
    await mkdir(project); await mkdir(results); await mkdir(path.join(root, 'benchmarks'));
    for (const [file, text] of Object.entries({ 'app-source.js': 'original source',
      'verifier.mjs': 'old verifier', 'source.json': '{}', 'project/app.js': 'sealed application',
      'benchmarks/reconnect-evidence.mjs': 'current helper' })) await writeFile(path.join(root, file), text);
    const source = { buildId: 'recorded-build', project,
      buildInputs: await hashFiles(root, ['app-source.js', 'verifier.mjs']),
      projectHashes: await hashFiles(project, ['app.js']) };
    await writeFile(path.join(root, 'verifier.mjs'), 'corrected verifier');
    const evidence = await reconnectEvidence(root, { results }, source, 'source.json', ['verifier.mjs']);
    assert.equal(evidence.verifierChanges[0].before, source.buildInputs['verifier.mjs']);
    assert.notEqual(evidence.verifierChanges[0].before, evidence.verifierChanges[0].after);
    assert.deepEqual(evidence.originalInputs, source.buildInputs);
    assert.equal(await readFile(path.join(results, 'artifacts/app.js'), 'utf8'), 'sealed application');
    assert.equal(await readFile(path.join(root, 'source.json'), 'utf8'), '{}');
    await writeFile(path.join(root, 'app-source.js'), 'changed application');
    await assert.rejects(reconnectEvidence(root, { results: path.join(root, 'refused') }, source,
      'source.json', ['verifier.mjs']), /Benchmark inputs or bundles changed/);
    await writeFile(path.join(root, 'app-source.js'), 'original source');
    await writeFile(path.join(project, 'app.js'), 'changed artifact');
    await assert.rejects(reconnectEvidence(root, { results: path.join(root, 'refused') }, source,
      'source.json', ['verifier.mjs']), /Benchmark inputs or bundles changed/);
  } finally { await rm(root, { recursive: true, force: true }); }
});
