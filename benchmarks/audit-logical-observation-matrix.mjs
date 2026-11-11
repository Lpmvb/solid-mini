import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';
import { verifyJobArchives } from './shared/wechat-job-archives.mjs';
import { componentFixture, componentSteps, componentStructureSteps, checkComponentSample } from './shared/wechat-component.mjs';
import { applyWindowOperation } from './shared/wechat-window.mjs';

const root = process.cwd(), source = process.argv[2], matrixAudit = process.argv[3];
assert(source && matrixAudit, 'Pass results.json and its successful full engine matrix audit');
const run = runPaths(root, 'logical-observation-matrix-audit'); await reserveRun(run);
const result = { state: 'running', source, matrixAudit, controls: 0, replayed: 0,
  scope: 'Offline replay of every archived measurement, native snapshot and component model; independently verify job associations, exact operation history, original budgets and restored logical controls, in addition to the full engine/identity matrix audit. This validates the explicit simulator observation control, not default SDK performance, old crash causes, a strict ON comparison or device behavior.' };
try {
  const record = JSON.parse(await readFile(source)), audit = JSON.parse(await readFile(matrixAudit));
  const directory = path.dirname(source), m = record.methodology;
  assert.equal(record.state, 'passed'); assert.equal(audit.state, 'complete'); assert.equal(audit.source, source);
  assert.equal(audit.checks, 1599); assert.equal(audit.measurements, 1053); assert.equal(audit.engineChecks, 52);
  await verifyHashes(root, audit.inputs); await verifyHashes(path.dirname(matrixAudit), audit.artifacts);
  await verifyHashes(root, record.projectEvidence.buildInputs);
  const files = [source, matrixAudit, 'benchmarks/audit-logical-observation-matrix.mjs',
    'benchmarks/shared/wechat-job-archives.mjs', 'benchmarks/shared/wechat-component.mjs',
    'benchmarks/shared/wechat-window.mjs', 'benchmarks/shared/wechat-column-layout.mjs', 'benchmarks/shared/evidence.mjs'];
  result.inputs = await hashFiles(root, files);
  assert.match(m.logicalObservation, /Opt-in logical observation control v1/);
  assert.equal(m.debugRecords, 'Default DevTools observation and console entries retained.');
  assert.equal(m.settleBudgetMs, 45000); assert.equal(m.stepBudgetMs, 300000);
  assert.equal(record.deferredLogicalCleanup, undefined); assert.equal(record.pendingSample, undefined);
  assert.equal(record.logicalObservation.length, 52); assert.equal(record.jobs.length, 4551);
  result.jobArchives = await verifyJobArchives(directory, record.jobs, record.jobArtifacts);
  const key = s => `${s.round}/${s.arm}/${s.n}/${s.id}`;
  const jobsByStep = new Map();
  for (const job of record.jobs) {
    const k = key(job.sample), group = jobsByStep.get(k) ?? [];
    group.push(job); jobsByStep.set(k, group);
  }
  let accepted = 0, consumedJobs = 0;
  for (const { round, arm: name, control } of record.logicalObservation) {
    const arm = m.arms.find(a => a.name === name); assert(arm);
    const engine = record.engines.find(e => e.round === round && e.arm === name)?.engine; assert(engine);
    assert.equal(control.version, 1); assert.equal(control.state, 'restored');
    assert.equal(control.deferredCleanup, undefined); assert(control.target.pid > 0);
    assert.equal(control.target.id, engine.app.id); assert.equal(control.target.contextId, engine.context.id);
    assert.equal(control.target.pageId, engine.logical.pageId); assert.equal(control.target.route, engine.current.route);
    assert.equal(control.target.buildId, record.projectEvidence.buildId);
    assert.equal(control.initial.shared, true); assert.equal(typeof control.initial.observation, 'boolean');
    assert.equal(control.initial.pageId, control.target.pageId); assert.equal(control.initial.route, control.target.route);
    assert.equal(control.initial.observers, control.initial.observation ? control.initial.roots : 0);
    assert.equal(control.disabled.observation, false); assert.equal(control.disabled.observers, 0);
    for (const field of ['dom', 'exparser', 'shared', 'mode', 'pageId', 'route']) {
      assert.equal(control.disabled[field], control.initial[field]); assert.equal(control.restored[field], control.initial[field]);
    }
    assert.equal(control.restored.observation, control.initial.observation);
    assert.equal(control.restored.observers, control.initial.observation ? control.restored.roots : 0);
    assert.equal(control.checkpoints.length, 4);
    assert.deepEqual(control.checkpoints.map(c => c.label), [
      ...[100, 1000, 5000].map(n => ({ round, arm: name, n, phase: 'before-size' })),
      { round, arm: name, phase: 'before-restore' },
    ]);
    for (const entry of control.checkpoints) {
      assert.equal(entry.value.observation, false); assert.equal(entry.value.observers, 0);
      for (const field of ['dom', 'exparser', 'shared', 'mode', 'pageId', 'route'])
        assert.equal(entry.value[field], control.initial[field]);
    }
    result.controls++;
    for (const n of [100, 1000, 5000]) {
      const state = { rows: componentFixture(n), start: 0, visible: true }, replay = {};
      const steps = [{ id: 'install', operation: state.rows, install: true }, ...componentSteps(n),
        ...(round === -1 ? componentStructureSteps(n) : [])];
      for (const step of steps) {
        if (!step.install) applyWindowOperation(state, step.operation);
        const sampleKey = key({ round, arm: name, n, id: step.id });
        const jobs = jobsByStep.get(sampleKey); assert(jobs); assert.equal(jobs.length, arm.component ? 3 : 2);
        assert.deepEqual(jobs.map(j => j.method), ['windowMeasure', 'windowSnapshot', ...(arm.component ? ['windowComponentRows'] : [])]);
        const values = [];
        for (const job of jobs) {
          assert.equal(record.jobs[consumedJobs++], job, 'Job order must match the complete operation history');
          const raw = JSON.parse(await readFile(path.join(directory, job.file))); values.push(raw.value);
          assert.equal(job.sample.structural, !['install', ...componentSteps(n).map(s => s.id)].includes(step.id));
        }
        const [trace, snapshot, model] = values;
        const verified = checkComponentSample(snapshot, trace, arm, state, replay, step.id, model ?? null);
        const check = record.correctness[accepted++]; assert.equal(key(check), sampleKey);
        assert.equal(check.wxmlRows, verified.wxmlRows); assert.equal(check.componentInstances, trace.componentInstances);
        if (round >= 0) {
          const measured = record.measurements.find(s => key(s) === sampleKey); assert(measured);
          const expectedMeasurement = { ...trace, ...verified, round, arm: name, n, id: step.id };
          assert.deepEqual(measured, JSON.parse(JSON.stringify(expectedMeasurement)), 'Complete archived measurement');
        }
        result.replayed++; jobsByStep.delete(sampleKey);
      }
    }
  }
  assert.equal(result.controls, 52); assert.equal(result.replayed, 1599); assert.equal(jobsByStep.size, 0);
  assert.equal(accepted, record.correctness.length); assert.equal(consumedJobs, record.jobs.length);
  await verifyHashes(root, record.projectEvidence.buildInputs);
  await verifyHashes(root, result.inputs);
  await writeFile(path.join(run.results, 'audit-source.mjs'), await readFile(new URL(import.meta.url)), { flag: 'wx' });
  result.artifacts = await hashFiles(run.results, ['audit-source.mjs']);
  result.install5000 = m.arms.map(arm => ({ arm: arm.name,
    samples: record.measurements.filter(s => s.arm === arm.name && s.n === 5000 && s.id === 'install')
      .map(s => ({ round: s.round, callbackMs: s.callbackMs, componentCallbackMs: s.componentCallbackMs })) }));
  result.state = 'complete'; await writeFile(path.join(run.results, 'audit.json'), JSON.stringify(result, null, 2) + '\n');
  completeRun(run);
} catch (error) {
  result.state = 'failed'; result.error = error.stack;
  await writeFile(path.join(run.results, 'audit.json'), JSON.stringify(result, null, 2) + '\n');
  failRun(run, error); throw error;
} finally {
  console.log(JSON.stringify({ directory: run.results, state: result.state, controls: result.controls,
    replayed: result.replayed, error: result.error }));
}
