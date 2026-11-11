import assert from 'node:assert/strict';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { auditInspectorRecordRouteBinding } from './inspector-record-route.mjs';
import { auditInspectorPublicSubmissions } from './shared/inspector-public-consumer.mjs';
import { inspectorRouteSources } from './experimental/inspector-route-environment.mjs';
import { auditSubmissionJournal } from './shared/incremental-probe.mjs';
import { inspectorPerformanceScales, inspectorPerformanceRounds, inspectorPerformanceSteps,
  auditInspectorPerformanceStep, inspectorPerformanceDistribution } from './shared/inspector-route-performance.mjs';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), sources = process.argv.slice(2).map(file => path.relative(root, path.resolve(file)));
assert(sources.length === 1 || sources.length === 2);
const run = runPaths(root, 'inspector-route-performance-audit'); await reserveRun(run);
const result = { state: 'running', sources, ...(sources.length === 1 ? { source: sources[0] } : {}), projects: [], summary: [],
  limits: 'Independently replay all public requests, actual native patches and complete DOM projections. Separate warmups from all formal samples; report balanced fresh-project distributions. Common host patch cloning is included, view-message diagnostics are absent. Public flat WXML only; not component/upstream/TSX, full IDE or device performance. One project is a partial replication, not the final two-project result.' };
try {
  const samples = [], inputFiles = new Set(['benchmarks/audit-inspector-route-performance.mjs', 'benchmarks/inspector-record-route.mjs',
    'benchmarks/shared/inspector-listener-events.mjs', 'benchmarks/shared/inspector-listener-sites.mjs',
    'benchmarks/shared/inspector-public-consumer.mjs', 'benchmarks/shared/inspector-route-performance.mjs',
    'benchmarks/experimental/inspector-route-environment.mjs', 'benchmarks/shared/evidence.mjs',
    'benchmarks/shared/incremental-probe.mjs']);
  for (const source of sources) {
    inputFiles.add(source);
    const p = JSON.parse(await readFile(source)), directory = path.dirname(source);
    assert.equal(p.state, 'complete'); assert(p.performanceOnly && p.publicRuntime && p.scopedRoute && p.boundedRoute);
    assert.equal(p.coverage, 'non-ib'); assert.equal(p.nativeReadiness, false); assert.equal(p.ibService, false);
    assert.equal(p.businessTransport, 'tracked-page-method-json-string');
    assert(!p.reuseSource); assert.deepEqual(p.exceptions, []); assert.deepEqual(p.pidsBefore, p.pidsAfter);
    assert.equal(p.environment.supported, true); assert.deepEqual(p.environment.hashes, inspectorRouteSources);
    assert.equal(p.runtime.sdk.sha256, inspectorRouteSources.sdk); assert.equal(p.runtime.preload.sha256, inspectorRouteSources.preload);
    assert.equal(p.runtime.webviewSha256, inspectorRouteSources.webview);
    assert.deepEqual(p.observationAfter, p.observationBefore);
    for (const key of ['dom', 'exparser', 'observation']) assert.equal(typeof p.observationBefore[key], 'boolean');
    assert(p.handlesReleased && p.finalDebuggerDisabled && p.sinkRemoved);
    assert.deepEqual(p.bridgeCleanup, [{ method: 'on', absent: true }, { method: 'subscribe', absent: true }]);
    assert.equal(p.final.rows.length, 0); assert.deepEqual(p.final.ib, p.initial.ib); assert.equal(p.final.recorder, p.initial.recorder);
    const order = p.reverseOrder ? [true, false, false, true] : [false, true, true, false];
    assert.deepEqual(p.performanceProtocol, { order, scales: inspectorPerformanceScales, rounds: inspectorPerformanceRounds,
      warmups: 1, callbackDeadlineMs: 45000, timer: 'public-writes-to-last-native-callback', perMessageDiagnostics: false });
    assert.deepEqual(p.legs.map(leg => leg.routed), order);
    await verifyHashes(path.join(directory, 'sources'), p.inputs); await verifyHashes(directory, p.artifacts);
    await verifyHashes(path.join(directory, 'artifacts'), p.project.projectHashes);
    await auditSubmissionJournal(directory, p);
    const publicAudit = auditInspectorPublicSubmissions(p.submissions);
    assert.equal(publicAudit.jobs, 192); assert.equal(publicAudit.final.rows.length, 0);
    const transportJobs = new Set();
    for (const submission of p.submissions) {
      assert.deepEqual(submission.transport.map(call => call.method),
        ['consumerApply', ...submission.polls.map(() => 'consumerStatus')]);
      for (const call of submission.transport) {
        assert(!call.failure); assert(call.stages.length > 0);
        const last = call.stages.at(-1);
        assert.equal(last.phase, 'released'); assert.equal(last.releaseState, 'acknowledged');
        assert.equal(last.operationState, 'complete'); assert(!transportJobs.has(last.id));
        transportJobs.add(last.id);
        for (const stage of call.stages) assert.equal(stage.id, last.id);
        const persisted = call.stages.findIndex(stage => stage.phase === 'persisting-result');
        assert(persisted >= 0 && persisted < call.stages.findIndex(stage => stage.phase === 'releasing'));
      }
    }
    assert(p.acquisition.initial.cmd.endsWith('-acquire'));
    const owner = p.acquisition.initial.cmd.slice(0, -'-acquire'.length);
    let submissionIndex = 0;
    for (const leg of p.legs) {
      assert.equal(leg.formalDebuggerDisabled, true); assert.deepEqual(leg.cases, []); assert(!leg.pending);
      const file = `leg-${leg.index}-binding.json`; assert(p.artifacts[file]);
      const b = JSON.parse(await readFile(path.join(directory, file)));
      assert.deepEqual(b.bindings, leg.bindings); assert.deepEqual(b.binding, leg.binding);
      const slot = leg.bindings.find(event => event.callbackIndex === 2).slot;
      auditInspectorRecordRouteBinding({ owner, publisherSlot: slot, binding: {
        start: b.start, observation: b.binding, events: b.events, bindings: b.bindings, restored: leg.bindingRestored } });
      assert(leg.boundReferencesMatched); assert.equal(leg.activation.state.enabled, leg.routed);
      assert.equal(leg.measurements.length, 48);
      let at = 0, previous = leg.activation.state;
      for (const size of inspectorPerformanceScales) for (let round = -1; round < inspectorPerformanceRounds; round++) {
        for (const step of inspectorPerformanceSteps(size)) {
          const measurement = leg.measurements[at++];
          assert.deepEqual([measurement.size, measurement.round, measurement.operation, measurement.submission],
            [size, round, step.id, submissionIndex]);
          assert(p.artifacts[measurement.file]);
          const evidence = JSON.parse(await readFile(path.join(directory, measurement.file)));
          assert.equal(evidence.routed, leg.routed);
          for (const [key, value] of Object.entries(previous)) {
            if (['calls', 'skipped', 'originalCalls'].includes(key)) assert(evidence.before.state[key] >= value);
            else assert.deepEqual(evidence.before.state[key], value);
          }
          const timing = auditInspectorPerformanceStep(step, p.submissions[submissionIndex++], evidence);
          assert.deepEqual(timing, measurement.timing); assert.deepEqual(timing, evidence.timing);
          assert.equal(evidence.operation.id, measurement.submission); assert.equal(evidence.operation.state, 'complete');
          if (leg.routed) {
            assert.equal(evidence.after.state.reason, null); assert.equal(evidence.after.state.activeCalls, 0);
            assert(evidence.after.state.calls >= previous.calls); assert.equal(evidence.after.state.skipped % 5, 0);
          }
          previous = evidence.after.state;
          if (round >= 0) samples.push({ source, routed: leg.routed, size, operation: step.id, ...timing });
        }
      }
      assert(leg.restored.exactReferencesRestored && leg.restored.restored && !leg.restored.enabled);
      assert.equal(leg.restored.failures, 0); assert.equal(leg.restored.activeCalls, 0); assert.equal(leg.restored.attached, false);
      assert.deepEqual(leg.pidsAfter, p.pidsBefore);
      const cancelled = leg.scopeCancellation;
      assert(cancelled.before.enabled && cancelled.after.restored && !cancelled.after.enabled
        && !cancelled.after.attached && cancelled.exactReferencesRestored);
    }
    assert.equal(submissionIndex, p.submissions.length);
    result.projects.push({ source, reverseOrder: p.reverseOrder, buildId: p.project.buildId, pids: p.pidsAfter,
      jobs: publicAudit.jobs, bindings: 24, observation: p.observationBefore });
  }
  if (sources.length === 2) {
    assert.notEqual(result.projects[0].reverseOrder, result.projects[1].reverseOrder);
    assert.notEqual(result.projects[0].buildId, result.projects[1].buildId);
    for (const key of ['app', 'view', 'ui']) assert.notEqual(result.projects[0].pids[key], result.projects[1].pids[key]);
  }
  for (const size of inspectorPerformanceScales) for (const operation of ['install', 'leaf', 'reorder', 'clear']) {
    const distribution = routed => inspectorPerformanceDistribution(samples.filter(s => s.routed === routed && s.size === size && s.operation === operation).map(s => s.callbackMs));
    const off = distribution(false), on = distribution(true);
    result.summary.push({ size, operation, off, on, medianChangePercent: off.median ? (on.median / off.median - 1) * 100 : null });
  }
  result.inputs = await hashFiles(root, [...inputFiles]);
  for (const file of inputFiles) {
    const destination = path.join(run.results, 'sources', file); await mkdir(path.dirname(destination), { recursive: true }); await cp(file, destination, { errorOnExist: true });
  }
  await verifyHashes(path.join(run.results, 'sources'), result.inputs);
  await cp('benchmarks/audit-inspector-route-performance.mjs', path.join(run.results, 'audit.mjs'), { errorOnExist: true });
  result.artifacts = await hashFiles(run.results, ['audit.mjs']);
  result.formalSamples = samples.length; result.replicationComplete = sources.length === 2;
  result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
await writeFile(path.join(run.results, 'audit.json'), JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify({ directory: run.results, state: result.state, formalSamples: result.formalSamples,
  replicationComplete: result.replicationComplete, error: result.error }));
