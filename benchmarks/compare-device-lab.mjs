import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runPaths, reserveRun, completeRun, failRun } from './shared/evidence.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const directories = process.argv.slice(2).map(value => path.resolve(value));
assert.equal(directories.length, 2, 'Pass default-identity and stable-id result directories');
const run = runPaths(root, 'device-lab-comparison');
await reserveRun(run);
const json = async file => JSON.parse(await readFile(file, 'utf8'));
try {
  const rounds = [];
  for (const directory of directories) {
    const prep = await json(path.join(directory, 'preparation.json'));
    const analysis = await json(path.join(directory, 'analysis.json'));
    assert.equal(analysis.state, 'passed');
    const hashes = await json(path.join(directory, 'measurement-hashes.json'));
    for (const [file, expected] of Object.entries(hashes)) {
      assert.equal(createHash('sha256').update(await readFile(path.join(directory, file))).digest('hex'), expected, file);
    }
    rounds.push({ directory: path.relative(root, directory), prep, analysis,
      manifestSha256: createHash('sha256').update(await readFile(path.join(directory, 'measurement-hashes.json'))).digest('hex') });
  }
  const [before, after] = rounds;
  assert.equal(after.prep.variant, 'stable-id');
  assert.deepEqual(before.analysis.device, after.analysis.device);
  const stableInputs = Object.keys(before.prep.project.buildInputs).filter(file =>
    /^(src\/|compiler\/|examples\/tsx-workbench\/|package-lock\.json$)/.test(file)
    || ['benchmarks/device-lab/app.ts', 'benchmarks/device-lab/native-list.js'].includes(file));
  for (const file of stableInputs) assert.equal(before.prep.project.buildInputs[file], after.prep.project.buildInputs[file], file);
  for (const file of ['miniprogram/vendor/solid-mini.js', 'miniprogram/pages/native/index.js',
    'miniprogram/pages/native/index.wxml', 'miniprogram/pages/native/index.wxss']) {
    assert.equal(before.prep.project.projectHashes[file], after.prep.project.projectHashes[file], file);
  }
  const performance = {};
  for (const key of ['create-100', 'update-100', 'create-1000', 'update-1000', 'clear-0']) {
    const b = before.analysis.groups, a = after.analysis.groups;
    performance[key] = {
      defaultIdentityNativeMs: b['native-' + key].mean, defaultIdentityTsxMs: b['tsx-' + key].mean,
      stableIdNativeMs: a['native-' + key].mean, stableIdTsxMs: a['tsx-' + key].mean,
      defaultIdentityRatio: b['tsx-' + key].mean / b['native-' + key].mean,
      stableIdRatio: a['tsx-' + key].mean / a['native-' + key].mean,
      tsxMeanReductionPercent: 100 * (1 - a['tsx-' + key].mean / b['tsx-' + key].mean),
    };
  }
  const comparison = { state: 'passed', rounds: rounds.map(r => ({ directory: r.directory,
    buildId: r.analysis.buildId, manifestSha256: r.manifestSha256 })), stableInputs, performance,
    limits: 'Sequential previews on one device; production/runtime/native fixture hashes match. Default For identity changes versus stable row.id are an application choice, not a compiler/runtime optimization. Whole-process memory cannot prove leak absence.' };
  await writeFile(path.join(run.results, 'comparison.json'), JSON.stringify(comparison, null, 2));
  completeRun(run);
  console.log(JSON.stringify({ directory: run.results, performance }, null, 2));
} catch (error) { failRun(run, error); throw error; }
