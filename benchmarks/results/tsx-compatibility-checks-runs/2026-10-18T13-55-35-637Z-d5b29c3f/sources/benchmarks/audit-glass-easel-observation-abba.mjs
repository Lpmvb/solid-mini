import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { componentArms, componentFixture, componentSteps, checkComponentSample } from './shared/wechat-component.mjs';
import { applyWindowOperation } from './shared/wechat-window.mjs';
import { verifyJobArchives } from './shared/wechat-job-archives.mjs';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), source = process.argv[2], partial = process.argv.includes('--partial');
const failedFinalization = process.argv.includes('--failed-finalization');
assert(!(partial && failedFinalization));
assert(source, 'Pass the ABBA probe.json; --partial audits only completed legs of a failed launch');
const run = runPaths(root, 'glass-easel-observation-abba-audit'); await reserveRun(run);
const result = { state: 'running', source, samples: [], pairs: [],
  scope: 'Independent offline replay of all 108 raw flat-local steps, byte-identical business work across both ON/OFF orderings, per-job archives, distinct process identities, empty priming, event counts and the exact render-callback/quiet-window fence conditions. Acknowledged original flags and removal of the owned listener are not proof of globally drained queues. Four diagnostic installs are not a normal benchmark, a default SDK/framework fix, crash-cause proof or device evidence.' };
try {
  const probe = JSON.parse(await readFile(source)), directory = path.dirname(source);
  result.measurementState = probe.state; result.completeExperiment = !partial && !failedFinalization;
  let legs = probe.legs;
  if (partial) {
    assert.equal(probe.state, 'failed'); assert.equal(probe.phase, 'launch');
    assert.equal(probe.legs.length, 3); assert.equal(probe.legs[2].engine, undefined);
    assert.equal(probe.deferredCleanup, undefined); assert.equal(probe.pending, undefined);
    legs = probe.legs.slice(0, 2);
    result.scope += ' PARTIAL: only the completed ON/OFF prefix is audited; reverse ordering never launched. The original experiment remains failed. Raw check hashes are first sealed by this audit, not by the failed probe finalizer.';
  } else {
    if (failedFinalization) {
      assert.equal(probe.state, 'failed'); assert.equal(probe.phase, 'final-verification');
      assert.equal(probe.pending, undefined); assert.equal(probe.deferredCleanup, undefined);
      assert.match(probe.error, /inputs or bundles changed/);
      result.scope += ' FAILED FINALIZATION: all four measurement legs finished, but a sealed harness input was edited during the run. This audit does not promote that experiment to success. Check file hashes were first sealed by this audit.';
    } else assert.equal(probe.state, 'complete');
    assert.equal(legs.length, 4);
    assert.deepEqual(probe.retainedAfter, probe.retainedBefore);
    if (probe.releaseCompletedPair) {
      assert.equal(probe.pairRelease.state, 'complete'); assert.equal(probe.pairRelease.legs.length, 2);
      for (const [index, closed] of probe.pairRelease.legs.entries()) {
        assert.equal(closed.index, index); assert.equal(closed.project, legs[index].project.project);
        assert.equal(closed.beforePid, legs[index].pids.app); assert.equal(closed.closed, true);
      }
      result.resourceBoundary = probe.pairRelease.limit;
    } else assert.equal(probe.pairRelease, undefined);
  }
  const steps = legs.length * 27;
  assert.equal(probe.checks.length, steps); assert.equal(probe.jobs.length, steps * 2);
  assert.equal(probe.fences.length, legs.length * 29); assert.deepEqual(probe.exceptions, []);
  const { ['benchmarks/probe-glass-easel-observation-abba.mjs']: probeHash, ...dependencies } = probe.inputs;
  assert.match(probeHash, /^[a-f0-9]{64}$/);
  await verifyHashes(root, dependencies);
  const rawArtifacts = partial || failedFinalization ? await hashFiles(directory, probe.checks.map(check => check.file)) : probe.artifacts;
  await verifyHashes(directory, rawArtifacts);
  const archived = Object.fromEntries(Object.entries(probe.inputs).map(([file, hash]) => [path.join('sources', file), hash]));
  await verifyHashes(directory, archived);
  result.jobArchives = await verifyJobArchives(directory, probe.jobs, probe.jobArtifacts);
  const arm = componentArms.find(a => a.name === 'flat-local'), expectedKeys = [], rawChecks = new Map();
  const appIds = new Set(), appPids = new Set(), buildIds = new Set();
  for (const [index, enabled] of [true, false, false, true].slice(0, legs.length).entries()) {
    const leg = probe.legs[index]; assert.equal(leg.index, index); assert.equal(leg.enabled, enabled); assert.equal(leg.state, 'complete');
    assert(!appIds.has(leg.engine.app.id)); appIds.add(leg.engine.app.id);
    assert(!appPids.has(leg.pids.app)); appPids.add(leg.pids.app);
    assert(!buildIds.has(leg.project.buildId)); buildIds.add(leg.project.buildId);
    assert(Object.values(leg.pids).every(p => Number.isInteger(p) && p > 0)); assert.deepEqual(leg.finalPids, leg.pids);
    assert.equal(leg.engine.logical.framework, 'glass-easel'); assert.equal(leg.engine.nativeView.framework, 'glass-easel');
    assert.equal(leg.engine.nativeView.rows, 0); assert.equal(leg.engine.contextSubscriptionDisposed, true);
    if (failedFinalization) {
      const runner = 'benchmarks/run-wechat-column-component.mjs';
      assert.equal(leg.project.buildInputs[runner], 'ea682756813c2cdd2dd86a5b79f34b8d30ef0d5747dc1177478f5b73b8e3bb45');
      const { [runner]: original, ...rest } = leg.project.buildInputs;
      await verifyHashes(root, rest);
      result.inputDrift = { file: runner, original, current: (await hashFiles(root, [runner]))[runner],
        limit: 'Explicitly excluded only from this failed-run diagnostic audit. Measurement remains failed.' };
    } else await verifyHashes(root, leg.project.buildInputs);
    await verifyHashes(leg.project.project, leg.project.projectHashes);
    await verifyHashes(root, leg.project.bundleHashes);
    assert.equal(leg.before.shared, true); assert.equal(leg.before.dom, true); assert.equal(leg.before.ownListener, false);
    const prime = leg.afterPrime; assert.equal(prime.observation, enabled); assert.equal(prime.ownListener, true);
    assert.equal(prime.observers, enabled ? prime.roots : 0);
    assert.equal(leg.prime.prime.state, 'complete');
    assert.equal(leg.prime.prime.sent, prime.sent); assert.equal(leg.prime.prime.children, prime.children);
    assert.equal(prime.sent, probe.legs[0].afterPrime.sent); assert.equal(prime.children, probe.legs[0].afterPrime.children);
    assert.deepEqual(leg.functionHashes, probe.legs[0].functionHashes);
    for (const key of ['observation', 'dom', 'exparser', 'shared', 'mode']) assert.equal(leg.afterRestore[key], leg.before[key]);
    assert.equal(leg.dispose.removed, true);
    const messages = Object.values(leg.dispose.buckets).reduce((count, bucket) => {
      assert(Number.isInteger(bucket.count) && bucket.count > 0); assert(bucket.first <= bucket.last);
      return count + bucket.count;
    }, 0);
    assert.equal(messages, leg.dispose.events);
    for (const n of [100, 1000, 5000]) {
      const state = { rows: componentFixture(n), start: 0, visible: true }, replay = {};
      for (const step of [{ id: 'install', operation: state.rows, install: true }, ...componentSteps(n)]) {
        if (!step.install) applyWindowOperation(state, step.operation);
        const key = `${index}/${n}/${step.id}`; expectedKeys.push(key);
        const check = probe.checks[expectedKeys.length - 1];
        assert.equal(check.leg, index); assert.equal(check.enabled, enabled); assert.equal(check.n, n); assert.equal(check.id, step.id);
        const raw = JSON.parse(await readFile(path.join(directory, check.file))); rawChecks.set(key, raw);
        const verified = checkComponentSample(raw.snapshot, raw.trace, arm, state, replay, step.id, null);
        for (const [name, value] of Object.entries(verified)) assert.deepEqual(check[name], value);
        assert.equal(raw.observation.observation, enabled); assert.equal(raw.observation.ownListener, true);
        for (const name of ['dom', 'exparser', 'mode']) assert.equal(raw.observation[name], leg.before[name]);
        assert.equal(raw.observation.observers, enabled ? raw.observation.roots : 0);
        const jobs = probe.jobs.filter(job => job.leg === index && job.step.n === n && job.step.id === step.id);
        assert.equal(jobs.length, 2);
        assert.equal(jobs[0].method, n === 5000 && step.install ? '__glassAbbaMeasure' : 'windowMeasure');
        assert.equal(jobs[1].method, 'windowSnapshot');
        const measureJob = JSON.parse(await readFile(path.join(directory, jobs[0].file)));
        const snapshotJob = JSON.parse(await readFile(path.join(directory, jobs[1].file)));
        assert.deepEqual(snapshotJob.value, raw.snapshot);
        assert.deepEqual(measureJob.value, raw.measured ?? raw.trace);
        const label = `${n}/${step.id}/after-operation`;
        const fence = probe.fences.find(f => f.leg === index && f.label === label);
        assert.deepEqual(raw.afterOperation, fence);
        if (n === 5000 && step.install) {
          assert.deepEqual(raw.measured.trace, raw.trace);
          const ticks = [raw.measured.started, ...raw.measured.heartbeat, raw.measured.ended];
          assert(ticks.every(Number.isFinite)); assert(ticks.every((time, i) => i === 0 || time >= ticks[i - 1]));
          const prefix = '5000/install/operation/';
          result.samples.push({ leg: index, enabled, callbackMs: raw.trace.callbackMs,
            nativeReturnMs: raw.trace.submissions[0].returnMs,
            maxHeartbeatGapMs: Math.max(...ticks.slice(1).map((time, i) => time - ticks[i])),
            duringOperation: Object.fromEntries(Object.entries(leg.dispose.buckets).filter(([name]) => name.startsWith(prefix))),
            totalEmittedEvents: leg.dispose.events, sentBeforeHistory: prime.sent, file: check.file });
        }
      }
    }
  }
  assert.equal(new Set(expectedKeys).size, steps);
  const fenceKeys = new Set();
  for (const f of probe.fences) {
    const key = `${f.leg}/${f.label}`; assert(!fenceKeys.has(key)); fenceKeys.add(key);
    assert.equal(f.callbacks.length, 2); assert(f.callbacks.every(Number.isFinite));
    assert(f.started <= f.callbacks[0] && f.callbacks[0] <= f.callbacks[1] && f.callbacks[1] <= f.now);
    assert(f.now - Math.max(f.lastEvent, f.callbacks[1]) >= 200); assert.equal(f.prime.state, 'complete');
  }
  const allowedFences = legs.flatMap(leg => [
    `${leg.index}/empty-prime`, `${leg.index}/before-restore`,
    ...expectedKeys.filter(key => key.startsWith(`${leg.index}/`)).map(key => key + '/after-operation'),
  ]);
  assert.deepEqual([...fenceKeys].sort(), allowedFences.sort());
  for (const [first, second] of [[0, 1], [2, 3]].slice(0, legs.length / 2)) {
    for (const n of [100, 1000, 5000]) for (const id of ['install', ...componentSteps(n).map(s => s.id)]) {
      const a = rawChecks.get(`${first}/${n}/${id}`), b = rawChecks.get(`${second}/${n}/${id}`);
      for (const key of ['clock', 'calls', 'bytes', 'peak', 'patches']) assert.deepEqual(a.trace[key], b.trace[key]);
      assert.deepEqual(a.snapshot.model, b.snapshot.model);
    }
    result.pairs.push({ order: [probe.legs[first].enabled, probe.legs[second].enabled],
      stepsWithIdenticalBusinessWork: 27, samples: result.samples.filter(s => [first, second].includes(s.leg)) });
  }
  result.inputs = await hashFiles(root, [source, 'benchmarks/audit-glass-easel-observation-abba.mjs',
    'benchmarks/shared/wechat-component.mjs', 'benchmarks/shared/wechat-column-layout.mjs',
    'benchmarks/shared/wechat-window.mjs', 'benchmarks/shared/wechat-job-archives.mjs', 'benchmarks/shared/evidence.mjs']);
  await writeFile(path.join(run.results, 'audit-source.mjs'), await readFile(new URL(import.meta.url)), { flag: 'wx' });
  result.artifacts = await hashFiles(run.results, ['audit-source.mjs']);
  result.rawArtifacts = { ...rawArtifacts, ...probe.jobArtifacts };
  result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); throw error; }
finally {
  await writeFile(path.join(run.results, 'audit.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ directory: run.results, state: result.state, samples: result.samples, error: result.error }));
}
