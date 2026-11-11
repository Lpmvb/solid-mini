import assert from 'node:assert/strict';
import { copyFile, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { completeRun, failRun, hashDrift, hashFiles, reserveRun, runPaths,
  verifyHashes } from './shared/evidence.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const { values } = parseArgs({ options: {
  'component-run': { type: 'string' }, 'lists-run': { type: 'string' },
  'legacy-run': { type: 'string' }, 'check-log': { type: 'string' },
  'vue-run': { type: 'string' },
  'experimental-log': { type: 'string' },
} });
const run = runPaths(root, 'component-followup-audit');
await reserveRun(run);
try {
  const inputs = await hashFiles(root, ['benchmarks/audit-component-followup.mjs',
    'benchmarks/shared/evidence.mjs', 'benchmarks/shared/wechat-launch.mjs',
    'benchmarks/shared/wechat-evidence.mjs', 'benchmarks/wechat-ready.mjs',
    'benchmarks/wechat-long-call.mjs', 'benchmarks/reconnect-evidence.mjs',
    'benchmarks/run-wechat-column-component.mjs', 'benchmarks/tests/wechat-launch.test.mjs',
    'benchmarks/tests/wechat-ready.test.mjs', 'benchmarks/tests/wechat-long-call.test.mjs',
    'benchmarks/tests/reconnect-evidence.test.mjs']);
  const allowed = new Set(['benchmarks/shared/wechat-launch.mjs',
    'benchmarks/shared/wechat-evidence.mjs', 'benchmarks/run-wechat-column-component.mjs']);
  const reports = [];
  for (const [option, family, name] of [['component-run', 'wechat-column-component', 'results.json'],
    ['lists-run', 'wechat-component-lists', 'verification.json'],
    ['legacy-run', 'wechat-column-component', 'results.json'],
    ['vue-run', 'wechat-column-component', 'results.json']]) {
    const id = values[option];
    assert(id && /^[a-z0-9-]+$/i.test(id), `Missing or invalid --${option}`);
    const file = `benchmarks/results/${family}-runs/${id}/${name}`;
    const metadataFile = path.join(path.dirname(file), 'run.json');
    const source = await hashFiles(root, [file, metadataFile]);
    const report = JSON.parse(await readFile(path.join(root, file)));
    const metadata = JSON.parse(await readFile(path.join(root, metadataFile)));
    const evidence = report.projectEvidence;
    assert(evidence);
    const drift = hashDrift(evidence.buildInputs,
      await hashFiles(root, Object.keys(evidence.buildInputs)));
    assert(drift.every(entry => allowed.has(entry.file)), 'Unexplained application or verifier drift');
    await verifyHashes(root, evidence.bundleHashes);
    await verifyHashes(evidence.project, evidence.projectHashes);
    for (const shot of report.screenshots ?? []) await verifyHashes(path.join(root, path.dirname(file)),
      { [shot.file]: shot[shot.file] ?? shot.sha256 ?? shot.hashes?.[shot.file] });
    if (option === 'component-run' || option === 'lists-run') {
      assert.equal(report.state, 'passed');
      assert.equal(metadata.state, 'complete');
      assert.equal(report.exceptions.length, 0);
    } else {
      assert.equal(report.state, 'failed');
      assert.equal(metadata.state, 'failed');
    }
    if (option === 'lists-run') {
      assert.equal(report.checks.length, 48);
      assert.equal(report.before, report.restored);
    }
    if (option === 'component-run') {
      assert.equal(report.methodology.suite, 'public-runtime');
      assert.equal(report.measurements.length, 243);
      assert.equal(report.correctness.length, 369);
      assert.equal(report.transportRecoveries.length, 0);
    }
    reports.push({ file, source, state: report.state, runState: metadata.state,
      inputs: Object.keys(evidence.buildInputs).length, drift,
      artifacts: Object.keys(evidence.projectHashes).length,
      screenshots: report.screenshots?.length ?? 0,
      checks: (report.correctness ?? report.checks).length,
      measurements: report.measurements?.length ?? null,
      error: report.error ?? null });
    await verifyHashes(root, source);
  }
  const logs = [];
  for (const name of ['check-log', 'experimental-log']) if (values[name]) {
    await copyFile(values[name], path.join(run.results, `${name}.txt`));
    logs.push(`${name}.txt`);
  }
  await verifyHashes(root, inputs);
  await writeFile(path.join(run.results, 'audit.json'), JSON.stringify({ inputs, reports,
    logs: await hashFiles(run.results, logs),
    limits: 'Read-only provenance check. Allowed drift is named host verification/readiness code only; failed legacy matrix remains failed. No new performance measurement or compiler fix.' }, null, 2) + '\n', { flag: 'wx' });
  completeRun(run);
  console.log(`Saved ${path.relative(root, run.results)}`);
} catch (error) { failRun(run, error); throw error; }
