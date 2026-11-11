import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile, copyFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { runPaths, reserveRun, completeRun, failRun, openRun, hashFiles, verifyHashes, hashDrift } from './shared/evidence.mjs';
import { componentArms, componentFixture, componentSteps, componentStructureSteps, checkComponentSample } from './shared/wechat-component.mjs';
import { applyWindowOperation } from './shared/wechat-window.mjs';

const root = process.cwd();
const { values } = parseArgs({ options: { 'identity-run': { type: 'string' },
  'check-log': { type: 'string' }, 'benchmark-log': { type: 'string' } } });
assert(values['identity-run'] && values['check-log'] && values['benchmark-log']);
const run = runPaths(root, 'high-priority-audit'); await reserveRun(run);
const audit = { state: 'running', reports: {}, tests: {} };
try {
  const reports = [
    ['sdk', 'sdk-node-identity', '2026-10-14T15-01-03-434Z-00741fca', 'probe.json'],
    ['query', 'component-query-identity', '2026-10-14T14-51-33-818Z-018f4bd1', 'diagnostic.json'],
    ['group', 'upstream-page-group', '2026-10-14T14-59-23-726Z-626d4bb6', 'probe.json'],
    ['stages', 'upstream-stages', '2026-10-14T15-07-54-324Z-06c30a45', 'probe.json'],
    ['engine', 'upstream-standard', '2026-10-14T15-13-10-447Z-5c88887f', 'results.json'],
    ['identity', 'component-identity-guards', values['identity-run'], 'probe.json'],
  ];
  for (const [name, category, id, file] of reports) {
    const source = await openRun(root, category, id);
    assert.equal(source.metadata.state, 'complete');
    const report = JSON.parse(await readFile(path.join(source.directory, file)));
    assert.equal(report.state, name === 'engine' ? 'passed' : 'complete');
    if (report.exceptions) assert.deepEqual(report.exceptions, []);
    await verifyHashes(root, report.inputs);
    if (report.original) await verifyHashes(root, report.original);
    if (report.hashes) await verifyHashes(source.directory, report.hashes);
    for (const check of report.checks ?? []) await verifyHashes(source.directory,
      check.hashes ?? { [check.file]: check[check.file] });
    for (const scan of report.scans ?? []) await verifyHashes(source.directory, scan.hashes);
    if (report.projectEvidence) {
      const e = report.projectEvidence;
      await verifyHashes(root, e.buildInputs); await verifyHashes(root, e.bundleHashes);
      await verifyHashes(e.project, e.projectHashes);
    }
    audit.reports[name] = { directory: path.relative(root, source.directory),
      hashes: await hashFiles(source.directory, ['run.json', file]),
      samples: report.samples?.length, checks: report.checks?.length,
      exceptions: report.exceptions?.length, recoveries: report.recoveries?.length };
    if (name === 'sdk') {
      assert.equal(report.controlled.overwritten, true);
      assert.equal(report.controlled.nonCollidingControl, 5000);
      assert.equal(createHash('sha256').update(await readFile(report.package.path)).digest('hex'), report.package.sha256);
    }
    if (name === 'query') {
      assert.equal(report.steps.length, 42); assert.equal(report.scans.length, 12);
      assert(report.scans.every(s => s.rows === s.distinct && !s.duplicate.length && !s.missing.length));
    }
    if (name === 'group') { assert.equal(report.samples.length, 198); assert.equal(report.checks.length, 198); }
    if (name === 'stages') {
      assert.equal(report.samples.length, 99); assert.equal(report.checks.length, 99);
      assert(report.samples.every(s => s.performanceSupported && s.performance.length && s.native.length === 1));
    }
    if (name === 'engine') {
      assert.equal(report.componentFramework, 'glass-easel');
      assert.equal(report.samples.length, 423); assert.equal(report.checks.length, 432);
      assert.equal(report.after, report.before.build);
      const config = JSON.parse(await readFile(path.join(report.projectEvidence.project, 'miniprogram/app.json')));
      assert.equal(config.componentFramework, 'glass-easel');
      await verifyHashes(source.directory, report.screenshots);
      for (const row of report.helloWorld) await verifyHashes(path.join(source.directory, 'hello-world', row.arm), row.hashes);
    }
    if (name === 'identity') {
      assert.equal(report.checks.length, 126);
      assert(report.checks.every(c => c.rows === c.identity.witnesses && c.rows === c.identity.nativeIds && c.rows === c.identity.uniqueNativeIds));
      for (const name of ['native-value-component', 'public-component', 'public-list-component']) {
        const arm = componentArms.find(arm => arm.name === name);
        for (const n of [100, 1000, 5000]) {
          const state = { rows: componentFixture(n), start: 0, visible: true }, replay = {};
          for (const step of [{ id: 'install' }, ...componentSteps(n), ...componentStructureSteps(n)]) {
            if (step.operation) applyWindowOperation(state, step.operation);
            const check = report.checks.find(c => c.arm === name && c.n === n && c.step === step.id);
            assert(check);
            const raw = JSON.parse(await readFile(path.join(source.directory, check.file)));
            const view = checkComponentSample(raw.snapshot, raw.trace, arm, state, replay, step.id, raw.model);
            assert.equal(view.wxmlRows, check.rows);
          }
        }
      }
    }
  }
  const oldPath = 'benchmarks/results/wechat-column-component-runs/2026-10-14T13-30-56-322Z-aa5a1a65/results.json';
  const old = JSON.parse(await readFile(path.join(root, oldPath)));
  assert.equal(old.state, 'failed');
  audit.originalFailure = { hashes: await hashFiles(root, [oldPath]), state: old.state };
  const baselinePath = 'benchmarks/results/upstream-standard-runs/2026-10-14T14-31-27-428Z-e470fa7b/results.json';
  const baseline = JSON.parse(await readFile(path.join(root, baselinePath)));
  assert.equal(baseline.state, 'passed');
  await verifyHashes(root, baseline.projectEvidence.bundleHashes);
  await verifyHashes(baseline.projectEvidence.project, baseline.projectEvidence.projectHashes);
  audit.baseline = { hashes: await hashFiles(root, [baselinePath]),
    currentInputDrift: hashDrift(baseline.inputs, await hashFiles(root, Object.keys(baseline.inputs))) };
  for (const [name, key] of [['check', 'check-log'], ['benchmarks', 'benchmark-log']]) {
    const log = await readFile(values[key], 'utf8');
    assert(!/\bnot ok\b|(?:#|\u2139) fail [1-9]/.test(log));
    assert.equal((log.match(/(?:#|\u2139) fail 0\b/g) ?? []).length, 2);
    if (name === 'check') assert.match(log, /tsconfig\.tsx\.json/);
    const file = `${name}.log`; await copyFile(values[key], path.join(run.results, file));
    audit.tests[name] = await hashFiles(run.results, [file]);
  }
  audit.inputs = await hashFiles(root, ['benchmarks/audit-high-priority.mjs']);
  audit.state = 'passed';
  audit.limits = ['Historical node collision not attributed without its original native IDs.',
    'Stage/group probes are instrumented simulator diagnostics; host load was not isolated.',
    'Glass-easel opt-in is an experiment, not a default engine change or a stable performance fix.',
    'Original compiler main/raw inputs and physical device remain unavailable.'];
  await writeFile(path.join(run.results, 'audit.json'), JSON.stringify(audit, null, 2) + '\n');
  completeRun(run); console.log(run.results);
} catch (error) { failRun(run, error); throw error; }
