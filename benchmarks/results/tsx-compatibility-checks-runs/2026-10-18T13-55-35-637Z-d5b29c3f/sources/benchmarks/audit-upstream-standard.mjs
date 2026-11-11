import assert from 'node:assert/strict';
import { copyFile, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { arch, cpus, platform, release } from 'node:os';
import { arms as wxmlArms, cases, means, oracle, rounds } from './upstream-standard/protocol.mjs';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes, openRun } from './shared/evidence.mjs';
import { upstreamTestNames, assertUpstreamTestLog } from './upstream-test-log.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const { values } = parseArgs({ options: { run: { type: 'string' }, 'test-log': { type: 'string' }, 'dev-test-log': { type: 'string' } } });
assert(values.run && values['test-log'] && values['dev-test-log']);
const audit = runPaths(root, 'upstream-standard-audit'); await reserveRun(audit);
try {
  const source = await openRun(root, 'upstream-standard', values.run);
  const report = JSON.parse(await readFile(path.join(source.directory, 'results.json')));
  assert([undefined, 'wxml', 'tsx-comparison'].includes(report.variant));
  const tsx = report.variant === 'tsx-comparison';
  const arms = tsx ? [...wxmlArms, 'solid-tsx'] : wxmlArms;
  if (report.arms) assert.deepEqual(report.arms, arms);
  assert.equal(source.metadata.state, 'complete'); assert.equal(report.state, 'passed');
  assert.deepEqual(report.exceptions, []);
  assert.equal(report.methodology.rounds, 3);
  assert.equal(report.before.build, report.after);
  await verifyHashes(root, report.inputs);
  await verifyHashes(root, report.projectEvidence.bundleHashes);
  await verifyHashes(report.projectEvidence.project, report.projectEvidence.projectHashes);
  await verifyHashes(source.directory, report.screenshots);
  if (report.inputs['benchmarks/shared/simulator-screenshot.mjs']) {
    assert.equal(report.screenshotCaptures?.length, arms.length);
    for (const arm of arms) {
      const route = `pages/${arm}-static/index`;
      const capture = report.screenshotCaptures.find(row => row.route === route);
      assert(capture); assert.equal(capture.buildId, report.projectEvidence.buildId);
      assert.equal(new URL(capture.target.url).pathname, '/__pageframe__/' + route);
      assert(Number.isInteger(capture.pid) && capture.pid > 0);
      const png = await readFile(path.join(source.directory, `static-${arm}.png`));
      assert.equal(png.length, capture.bytes);
      assert(png.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')));
      assert.equal(png.toString('ascii', 12, 16), 'IHDR');
      assert.equal(png.readUInt32BE(16), capture.width); assert(capture.width > 0);
      assert.equal(png.readUInt32BE(20), capture.height); assert(capture.height > 0);
    }
  }
  for (const row of report.helloWorld) await verifyHashes(path.join(source.directory, 'hello-world', row.arm), row.hashes);
  for (const [repo, source] of Object.entries(report.sources))
    await verifyHashes(path.join(root, 'benchmarks/upstream-standard/vendor', repo), source.files);
  const expected = new Set();
  for (const arm of arms) for (let round = 0; round < rounds; round++) {
    for (const scenario of cases) for (const step of scenario.steps) expected.add(`${round}/${arm}/${scenario.id}/${step.label}`);
    expected.add(`${round}/${arm}/static/page-ready`);
  }
  const sampleCount = arms.length * rounds * (cases.reduce((sum, item) => sum + item.steps.length, 0) + 1);
  assert.equal(report.samples.length, sampleCount);
  for (const sample of report.samples) {
    const id = `${sample.round}/${sample.arm}/${sample.case}/${sample.step}`;
    assert(expected.delete(id), `Missing, duplicate or unplanned sample: ${id}`);
    if (sample.case === 'static') { assert(Number.isFinite(sample.totalTime)); assert(sample.headingWitnesses.length > 0); continue; }
    assert.equal(sample.pending, 0);
    assert.equal(sample.trace.length, sample.calls);
    const targets = sample.trace.filter(call => call.target);
    assert.equal(targets.length, sample.targetCalls);
    assert(sample.trace.every(call => Number.isFinite(call.start) && Number.isFinite(call.end) && call.end >= call.start));
    if (targets.length) {
      const last = targets.reduce((a, b) => a.end > b.end ? a : b);
      assert.equal(sample.totalTime, last.end); assert.equal(sample.setTime, last.end - last.start);
      assert(sample.allCallbacksTime >= sample.totalTime);
    } else assert.equal(sample.totalTime, null);
  }
  assert.equal(expected.size, 0);
  assert.deepEqual(report.summary, means(report.samples));
  assert.equal(report.summary.length, sampleCount / rounds);
  assert.equal(report.checks.length, arms.length * rounds * (cases.reduce((sum, item) => sum + item.steps.length + Number(!!item.setup), 0)));
  const checkIds = new Set(report.checks.map(check => `${check.round}/${check.arm}/${check.case}/${check.step}`));
  assert.equal(checkIds.size, report.checks.length);
  if (tsx) assert(Array.isArray(report.submissions), 'New TSX measurements require durable transport journals');
  const transportIds = new Set();
  if (report.submissions) {
    assert.equal(report.submissions.length, report.checks.length);
    assert.equal(new Set(report.submissions.map(row => `${row.round}/${row.arm}/${row.case}/${row.step}`)).size, report.checks.length);
  }
  for (const arm of arms) for (let round = 0; round < rounds; round++) for (const scenario of cases) {
    const model = oracle();
    const steps = [...(scenario.setup ? [{ method: scenario.setup, label: 'setup' }] : []), ...scenario.steps];
    for (const step of steps) {
      const expected = model.apply(step.method);
      const id = `${round}/${arm}/${scenario.id}/${step.label}`;
      const check = report.checks.find(check => `${check.round}/${check.arm}/${check.case}/${check.step}` === id);
      assert(check?.passed, id);
      if (report.submissions) {
        const submission = report.submissions.find(row => `${row.round}/${row.arm}/${row.case}/${row.step}` === id);
        assert(submission, 'Missing submission: ' + id);
        assert.equal(submission.method, step.method); assert.equal(submission.component, !!step.component);
        const end = submission.transport.at(-1);
        assert.equal(end.phase, 'released'); assert.equal(end.operationState, 'complete');
        assert.equal(end.releaseState, 'acknowledged'); assert(!transportIds.has(end.id)); transportIds.add(end.id);
        assert(submission.transport.every(stage => stage.id === end.id));
        assert.deepEqual(submission.transport.map(stage => stage.phase),
          ['submitting', 'polling', 'operation-complete', 'persisting-result', 'releasing', 'released']);
        assert.equal(submission.timing.pending, 0);
        if (step.label !== 'setup') {
          const sample = report.samples.find(row => `${row.round}/${row.arm}/${row.case}/${row.step}` === id);
          const { arm, case: scenario, round, step: label, ...timing } = sample;
          assert.deepEqual(timing, submission.timing);
        }
      }
      await verifyHashes(source.directory, { [check.file]: check[check.file] });
      const raw = JSON.parse(await readFile(path.join(source.directory, check.file)));
      assert.equal(raw.pending, 0);
      for (const key of ['listData', 'listData2', 'show2']) assert.deepEqual(raw.model[key], expected[key]);
      const rows = expected.show2 ? expected.listData2 : expected.listData;
      assert.equal(raw.nodes.length, rows.length);
      assert(raw.nodes.every(node => node.height > 0 && node.width > 0));
      assert.equal(raw.invalid.length, expected.show2 ? rows.length : 0);
      assert.equal(raw.selected.length, expected.selected.length);
      assert.deepEqual(raw.components.map(value => value.info).sort((a, b) => a.id - b.id), [...rows].sort((a, b) => a.id - b.id));
      assert.deepEqual(raw.components.filter(value => value.selected).map(value => value.info.id).sort((a, b) => a - b), expected.selected);
    }
  }
  const logs = {};
  const testFiles = ['benchmarks/tests/upstream-standard.test.mjs',
    ...(tsx ? ['benchmarks/tests/upstream-tsx.test.mjs'] : [])];
  const testNames = (await Promise.all(testFiles.map(async file => upstreamTestNames(await readFile(path.join(root, file), 'utf8'))))).flat();
  for (const [key, file] of [['default', values['test-log']], ['development', values['dev-test-log']]]) {
    assertUpstreamTestLog(await readFile(file, 'utf8'), testNames);
    const name = `tests-${key}.log`; await copyFile(file, path.join(audit.results, name));
    Object.assign(logs, await hashFiles(audit.results, [name]));
  }
  const evidence = await hashFiles(source.directory, ['results.json', 'run.json', 'README.md']);
  const ownInputs = await hashFiles(root, ['benchmarks/audit-upstream-standard.mjs', 'benchmarks/tests/upstream-standard.test.mjs',
    'benchmarks/upstream-test-log.mjs', 'benchmarks/tests/upstream-test-log.test.mjs',
    'benchmarks/upstream-standard/protocol.mjs', 'benchmarks/shared/evidence.mjs',
    ...(tsx ? ['benchmarks/tests/upstream-tsx.test.mjs', 'benchmarks/shared/upstream-tsx-vm.mjs', 'benchmarks/build-upstream-tsx.mjs'] : [])]);
  const priorFailure = 'benchmarks/results/wechat-column-component-runs/2026-10-14T13-30-56-322Z-aa5a1a65/results.json';
  const original = JSON.parse(await readFile(path.join(root, priorFailure)));
  assert.equal(original.state, 'failed', 'A new protocol must not rewrite the previous failure');
  const previousEvidence = await hashFiles(root, [priorFailure,
    'benchmarks/results/component-witness-diagnostic-runs/2026-10-14T14-09-28-663Z-c46a440b/diagnostic.json',
    'benchmarks/results/component-witness-diagnostic-runs/2026-10-14T14-09-28-663Z-c46a440b/contexts.json',
    'benchmarks/results/component-witness-diagnostic-runs/2026-10-14T14-09-28-663Z-c46a440b/cross-queries.json']);
  await writeFile(path.join(audit.results, 'audit.json'), JSON.stringify({ state: 'passed', source: source.directory,
    evidence, ownInputs, previousEvidence, tests: logs, samples: sampleCount, cells: sampleCount / rounds,
    dynamicChecks: report.checks.length, staticChecks: arms.length * rounds,
    hostObservedAtAudit: { arch: arch(), platform: platform(), release: release(), cpu: cpus()[0]?.model, logicalCpus: cpus().length },
    fullCaseCoverage: true, restoredBuild: report.after, exceptions: 0, recoveries: report.recoveries,
    limits: ['Simulator and programmatic handlers only; not historical device data.', tsx ? 'Separate TSX implementation uses generated templates, not byte-identical WXML; no Taro.' : 'Public WXML API, not TSX or Taro.',
      'Native text/order is not read; complete logical props and native count/geometry/classes are checked.',
      'Old component scoped-query mismatch and historical compiler root cause remain open.'] }, null, 2) + '\n');
  completeRun(audit); console.log(audit.results);
} catch (error) { failRun(audit, error); throw error; }
