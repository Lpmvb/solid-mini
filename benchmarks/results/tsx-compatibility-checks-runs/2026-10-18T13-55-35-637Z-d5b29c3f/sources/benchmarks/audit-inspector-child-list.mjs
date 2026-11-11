import assert from 'node:assert/strict';
import { cp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { componentArms, componentFixture, componentSteps, componentStructureSteps, checkComponentSample } from './shared/wechat-component.mjs';
import { applyWindowOperation } from './shared/wechat-window.mjs';
import { replayInspectorComponentIdentity } from './inspector-component-identity.mjs';
import { runPaths, reserveRun, hashFiles, verifyHashes, completeRun, failRun } from './shared/evidence.mjs';

const root = process.cwd(), source = process.argv[2] && path.relative(root, path.resolve(process.argv[2]));
assert(source, 'Pass the completed inspector diagnostic probe.json');
const run = runPaths(root, 'inspector-child-list-audit'); await reserveRun(run);
const result = { state: 'running', source, replay: [],
  scope: 'Offline replay of archived business/patch/render checks and raw job associations, input/artifact seals, inspector flags and successful ownership restoration. Does not validate the inspector frontend message tree or establish a performance benefit.' };
const json = async file => JSON.parse(await readFile(file));
try {
  result.inputs = await hashFiles(root, [source, 'benchmarks/audit-inspector-child-list.mjs',
    'benchmarks/shared/wechat-component.mjs', 'benchmarks/shared/wechat-window.mjs', 'benchmarks/shared/evidence.mjs',
    'benchmarks/inspector-component-identity.mjs']);
  await cp('benchmarks/audit-inspector-child-list.mjs', path.join(run.results, 'auditor.mjs'), { errorOnExist: true });
  await cp('benchmarks/inspector-component-identity.mjs', path.join(run.results, 'identity.mjs'), { errorOnExist: true });
  const evidence = await json(source), directory = path.dirname(source);
  const arm = componentArms.find(value => value.name === (evidence.arm ?? 'flat-local'));
  assert(arm, 'Known component arm'); result.arm = arm.name;
  const jobsPerCheck = arm.component ? 3 : 2;
  assert.equal(evidence.state, 'complete');
  assert.equal((await json(path.join(directory, 'run.json'))).state, 'complete');
  await verifyHashes(path.join(directory, 'sources'), evidence.inputs);
  await verifyHashes(evidence.project.project, evidence.project.projectHashes);
  await verifyHashes(path.join(directory, 'artifacts'), evidence.project.projectHashes);
  await verifyHashes(directory, evidence.artifacts); await verifyHashes(directory, evidence.jobArtifacts);
  assert.deepEqual(evidence.pidsAfter, evidence.pidsBefore);
  assert(Object.values(evidence.pidsBefore).every(pid => Number.isInteger(pid) && pid > 0));
  assert.equal(evidence.engine.current.build, evidence.project.buildId);
  assert.equal(evidence.engine.current.route, 'pages/' + arm.name + '/index');
  assert.equal(evidence.engine.logical.framework, 'glass-easel');
  assert.equal(evidence.engine.nativeView.framework, 'glass-easel');
  assert.equal(new URL(evidence.engine.ui.url).searchParams.get('projectpath'), evidence.project.project);
  const initial = evidence.pageLifecycle?.start ?? { engine: evidence.engine, pids: evidence.pidsBefore };
  if (evidence.navigation) {
    const reused = await json(evidence.reuseSource), { before, after } = evidence.navigation;
    assert.deepEqual(before.pids, reused.pidsAfter);
    assert.deepEqual(before.engine.current, reused.engine.current);
    for (const key of ['app', 'view', 'ui']) assert.equal(before.engine[key].id, reused.engine[key].id);
    assert.equal(before.engine.nativeView.rows, 0);
    assert.deepEqual(after.engine, initial.engine); assert.deepEqual(after.pids, initial.pids);
    assert.equal(after.engine.nativeView.rows, 0);
    for (const key of ['app', 'ui']) {
      assert.equal(after.engine[key].id, before.engine[key].id); assert.equal(after.pids[key], before.pids[key]);
    }
    assert.equal(before.engine.current.build, after.engine.current.build);
  }
  assert.deepEqual(evidence.exceptions, []); assert.equal(evidence.restored.restored, true);
  for (const key of ['observation', 'dom', 'exparser']) assert.equal(evidence.restored[key], evidence.fresh[key]);
  assert.equal(evidence.restored.observers, evidence.restored.observation ? evidence.restored.roots : 0);
  assert.equal(evidence.checks.length, 42); assert.equal(evidence.jobs.length, 42 * jobsPerCheck);
  assert.equal(Object.keys(evidence.artifacts).length, 42);
  const lifecycleJobs = evidence.pageLifecycle?.jobs ?? [];
  assert.equal(Object.keys(evidence.jobArtifacts).length, 42 * jobsPerCheck + lifecycleJobs.length);
  const verifyJobs = async (jobs, expected, marker) => {
    assert.equal(jobs.length, expected.length);
    for (let i = 0; i < expected.length; i++) {
      const [method, value] = expected[i], job = jobs[i], archived = await json(path.join(directory, job.file));
      assert.equal(job.method, method); assert.deepEqual(job.check, marker);
      assert.equal(job.status.phase, 'released'); assert.equal(job.status.operationState, 'complete');
      assert.equal(job.status.releaseState, 'acknowledged');
      assert.equal(archived.status.id, job.status.id); assert.equal(archived.status.method, method);
      assert.equal(archived.status.operationState, 'complete'); assert.deepEqual(archived.value, value);
    }
  };
  if (evidence.exercisePageLifecycle) {
    const lifecycle = evidence.pageLifecycle;
    assert(arm.component); assert.equal(evidence.profileAttributes, true);
    assert.equal(lifecycle.steps.length, 4); assert.equal(lifecycle.jobs.length, 10);
    const other = componentArms.find(value => value.name === (arm.name === 'public-list-component' ? 'public-component' : 'public-list-component'));
    let previous = lifecycle.start, offset = 0;
    for (let i = 0; i < 4; i++) {
      const raw = lifecycle.steps[i], currentArm = i === 0 || i === 3 ? arm : other;
      assert.equal(raw.kind, i % 2 === 0 ? 'install' : 'navigate'); assert.equal(raw.arm, currentArm.name);
      assert.deepEqual(raw.engineBefore, previous.engine); assert.deepEqual(raw.pidsBefore, previous.pids);
      const jobs = [['windowSnapshot', raw.snapshot], ['windowComponentRows', raw.componentRows]];
      if (raw.kind === 'install') {
        jobs.unshift(['windowMeasure', raw.trace]);
        checkComponentSample(raw.snapshot, raw.trace, currentArm,
          { rows: componentFixture(100), start: 0, visible: true }, {}, 'install', raw.componentRows);
        assert.deepEqual(raw.engineAfter, raw.engineBefore); assert.deepEqual(raw.pidsAfter, raw.pidsBefore);
      } else {
        assert.deepEqual(raw.snapshot.model, []); assert.deepEqual(raw.snapshot.rows, []); assert.deepEqual(raw.componentRows, []);
        assert.equal(raw.snapshot.pending, 0); assert.equal(raw.snapshot.componentPending, 0);
        assert.equal(raw.engineAfter.nativeView.rows, 0);
      }
      await verifyJobs(lifecycleJobs.slice(offset, offset + jobs.length), jobs, { lifecycle: i }); offset += jobs.length;
      replayInspectorComponentIdentity(raw.nativeIdentity, raw.snapshot.rows.map(row => row.dataset));
      assert.equal(raw.engineAfter.current.route, 'pages/' + currentArm.name + '/index');
      assert.equal(raw.engineAfter.current.build, evidence.project.buildId);
      assert.equal(raw.engineAfter.logical.framework, 'glass-easel'); assert.equal(raw.engineAfter.nativeView.framework, 'glass-easel');
      assert(Object.values(raw.pidsAfter).every(pid => Number.isInteger(pid) && pid > 0));
      for (const key of ['app', 'ui']) {
        assert.equal(raw.engineAfter[key].id, raw.engineBefore[key].id); assert.equal(raw.pidsAfter[key], raw.pidsBefore[key]);
      }
      for (const state of [raw.before, raw.after]) {
        for (const key of ['observation', 'dom', 'exparser', 'shared', 'mode', 'owned']) assert.equal(state[key], evidence.before[key]);
        assert.equal(state.currentTree, true); assert.equal(state.owned, true);
        assert.equal(state.observers, state.roots);
      }
      assert.equal(raw.afterFence.callbacks, 2); assert.equal(raw.afterFence.prime.state, 'complete');
      previous = { engine: raw.engineAfter, pids: raw.pidsAfter };
    }
    assert.deepEqual(lifecycle.end, previous);
    assert.deepEqual(lifecycle.end.engine, evidence.engine); assert.deepEqual(lifecycle.end.pids, evidence.pidsBefore);
    result.pageLifecycleChecks = 4;
  } else assert.equal(lifecycleJobs.length, 0);
  let index = 0, last = evidence.before, verifiedMessages = 0;
  for (const n of [100, 1000, 5000]) {
    const model = { rows: componentFixture(n), start: 0, visible: true }, replay = {};
    for (const step of [{ id: 'install', operation: model.rows, install: true }, ...componentSteps(n), ...componentStructureSteps(n)]) {
      if (!step.install) applyWindowOperation(model, step.operation);
      const check = evidence.checks[index], raw = await json(path.join(directory, check.file));
      assert.deepEqual({ n: check.n, id: check.id }, { n, id: step.id });
      const jobs = [['windowMeasure', raw.trace], ['windowSnapshot', raw.snapshot]];
      if (arm.component) jobs.push(['windowComponentRows', raw.componentRows]);
      await verifyJobs(evidence.jobs.slice(index * jobsPerCheck, (index + 1) * jobsPerCheck), jobs, { n, id: step.id });
      const verified = checkComponentSample(raw.snapshot, raw.trace, arm, model, replay, step.id, raw.componentRows ?? null);
      if (arm.component) verified.nativeIdentity = replayInspectorComponentIdentity(raw.nativeIdentity, raw.snapshot.rows.map(row => row.dataset));
      assert.deepEqual(check, { n, id: step.id, ...verified, callbackMs: raw.trace.callbackMs, file: check.file });
      if (evidence.verifyMessages) {
        const before = raw.before.messageWitness, after = raw.after.messageWitness;
        assert.equal(before.verified, verifiedMessages);
        for (const current of [before, after]) {
          assert.equal(current.owned, true); assert.equal(current.errors, 0); assert.equal(current.pending, 0);
        }
        assert(Array.isArray(raw.messages));
        for (const event of raw.messages) {
          assert.equal(event.matches, true); assert.deepEqual(event.actual, event.expected);
          assert(['childNodeInserted', 'childNodeRemoved', 'childNodeCountUpdated'].includes(event.name));
          assert(Number.isInteger(event.actual.nodeId) && event.actual.nodeId > 0);
        }
        for (const name of ['childNodeInserted', 'childNodeRemoved', 'childNodeCountUpdated']) assert.equal(
          raw.messages.filter(event => event.name === name).length,
          (raw.after.counts.messages[name] ?? 0) - (raw.before.counts.messages[name] ?? 0));
        verifiedMessages += raw.messages.length; assert.equal(after.verified, verifiedMessages);
      }
      for (const current of [raw.before, raw.after]) {
        for (const key of ['observation', 'dom', 'exparser', 'shared', 'mode', 'owned']) assert.equal(current[key], evidence.before[key]);
        assert.equal(current.observation, true); assert.equal(current.dom, true); assert.equal(current.owned, true);
        if (Object.hasOwn(current, 'currentTree')) assert.equal(current.currentTree, true);
        assert.equal(current.observers, current.roots); assert.equal(current.prime.state, 'complete');
        for (const key of ['notifications', 'delegated', 'enumerations', 'returned']) {
          assert(Number.isSafeInteger(current.counts[key]) && current.counts[key] >= last.counts[key]);
        }
        last = current;
      }
      assert.equal(raw.afterFence.callbacks, 2); assert.equal(raw.afterFence.prime.state, 'complete');
      result.replay.push({ n, id: step.id, callbackMs: raw.trace.callbackMs,
        counts: Object.fromEntries(['notifications', 'delegated', 'enumerations', 'returned'].map(key =>
          [key, raw.after.counts[key] - raw.before.counts[key]])) });
      index++;
    }
  }
  assert.equal(index, 42); assert.deepEqual(evidence.beforeRestore.counts, last.counts);
  if (evidence.verifyMessages) {
    assert(verifiedMessages > 0);
    assert.deepEqual(evidence.restored.messageWitness, { restored: true, verified: verifiedMessages, errors: 0, pending: 0 });
    result.verifiedMessages = verifiedMessages;
  }
  await verifyHashes(root, result.inputs);
  result.artifacts = await hashFiles(run.results, ['auditor.mjs', 'identity.mjs']); result.state = 'complete'; completeRun(run);
} catch (error) {
  result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1;
} finally {
  await writeFile(path.join(run.results, 'audit.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ directory: run.results, state: result.state, checks: result.replay.length, error: result.error }));
}
