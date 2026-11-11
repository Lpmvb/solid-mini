import assert from 'node:assert/strict';
import { cp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), sources = process.argv.slice(2).map(f => path.relative(root, path.resolve(f)));
assert.equal(sources.length, 12, 'Pass probe/business/listener/binding receipts for control A1, routed B, restored control A2');
const run = runPaths(root, 'inspector-pc13-route-comparison'); await reserveRun(run);
const result = { state: 'running', sources, operations: [],
  limits: 'Sequential same-code A1/B/A2 diagnostic with exact project, engine and PIDs. All operations are instrumented; the first 100-row install includes owned debugger pauses and is excluded from timing comparisons. Scene history, scheduler, cache, console and retained SDK indexes can vary. This is not randomized stable/default SDK performance, full consumer compatibility, an installed fix or device validation.' };
const json = async f => JSON.parse(await readFile(f));
try {
  const script = 'benchmarks/compare-inspector-pc13-route.mjs';
  result.inputs = await hashFiles(root, [...sources, script, 'benchmarks/shared/evidence.mjs']);
  await cp(script, path.join(run.results, 'comparison.mjs'), { errorOnExist: true });
  const legs = [];
  for (let i = 0; i < 3; i++) {
    const [source, businessSource, listenerSource, bindingSource] = sources.slice(i * 4, i * 4 + 4);
    const p = await json(source), b = await json(businessSource), l = await json(listenerSource), binding = await json(bindingSource);
    for (const entry of [p, b, l, binding]) assert.equal(entry.state, 'complete');
    assert.equal(b.source, source); assert.equal(l.source, source); assert.equal(binding.source, source);
    assert.equal(l.businessSource, businessSource); assert.equal(binding.businessSource, businessSource); assert.equal(binding.listenerSource, listenerSource);
    for (const [f, entry] of [[businessSource, b], [listenerSource, l], [bindingSource, binding]]) {
      await verifyHashes(root, entry.inputs); await verifyHashes(path.dirname(f), entry.artifacts);
    }
    await verifyHashes(path.join(path.dirname(source), 'sources'), p.inputs); await verifyHashes(path.dirname(source), p.artifacts);
    assert.equal(p.checks.length, 42); assert.equal(b.replay.length, 42); assert.equal(p.jobs.length, 126);
    assert.equal(p.restored.restored, true); assert.equal(p.viewListenerRestored.restored, true);
    assert.equal(p.viewListenerFinalDebuggerDisabled, true); assert.equal(p.viewListenerHandlesReleased, true);
    assert.deepEqual(p.pidsBefore, p.pidsAfter); assert.deepEqual(p.exceptions, []); assert.deepEqual(p.recoveries, []);
    assert(binding.bindings.every(e => e.wrapperVisible));
    assert(p.listenerBindings.events.every(e => Number.isInteger(e.wrapper.id)), 'All legs require direct event IDs');
    if (i === 1) { assert(p.pc13RoutingSource); assert(l.skipped > 0); }
    else { assert.equal(p.pc13RoutingSource, null); assert.equal(l.skipped, 0); }
    legs.push({ p, b, l, binding });
  }
  const commonCode = p => Object.fromEntries(Object.entries(p.inputs).filter(([f]) =>
    /\.(mjs|tsx?|json)$/.test(f) && !f.startsWith('benchmarks/results/') && !f.startsWith('benchmarks/.generated/')));
  const flags = ['candidate', 'enableInspector', 'verifyMessages', 'profileAttributes', 'filterAttributes', 'exerciseCacheLifecycle',
    'arm', 'protocolVersion', 'exercisePageLifecycle', 'profileInstall', 'profilePseudoReplies', 'batchPseudoReplies', 'profilePseudoQueries',
    'profileNativeStyles', 'profileRenderAcks', 'batchRenderAcks', 'profileRenderRequests', 'profileMessageQueue', 'profileViewBackend',
    'viewListenerSource', 'listenerBindingSource', 'attributeCacheVersion'];
  const first = legs[0];
  result.commonCode = commonCode(first.p); assert(Object.keys(result.commonCode).length > 20);
  for (const leg of legs.slice(1)) {
    assert.deepEqual(commonCode(leg.p), result.commonCode);
    assert.deepEqual(leg.p.pidsBefore, first.p.pidsBefore);
    for (const target of ['current', 'app', 'view', 'ui', 'context']) assert.deepEqual(leg.p.engine[target], first.p.engine[target]);
    assert.equal(leg.p.project.buildId, first.p.project.buildId); assert.deepEqual(leg.p.project.projectHashes, first.p.project.projectHashes);
    assert.deepEqual(leg.p.fresh, first.p.fresh);
    for (const flag of ['observation', 'dom', 'exparser', 'observers', 'roots', 'restored']) assert.equal(leg.p.restored[flag], first.p.restored[flag]);
    for (const flag of flags) assert.deepEqual(leg.p[flag], first.p[flag], flag);
    assert.equal(leg.binding.pc13Candidate.sdkSha256, first.binding.pc13Candidate.sdkSha256);
    assert.deepEqual(leg.p.checks.map(c => [c.n, c.id, c.wxmlRows]), first.p.checks.map(c => [c.n, c.id, c.wxmlRows]));
  }
  for (const check of first.p.checks.filter(c => c.n !== 100 || c.id !== 'install')) {
    const values = legs.map(leg => {
      const entry = leg.l.operations.find(c => c.n === check.n && c.id === check.id); assert(entry);
      return { callbackMs: entry.callbackMs, listenerMs: entry.allSlotMs, calls: entry.calls,
        commands: entry.commands };
    });
    const [a1, b, a2] = values, controlMeanMs = (a1.callbackMs + a2.callbackMs) / 2;
    result.operations.push({ n: check.n, id: check.id, a1, b, a2, controlMeanMs,
      diagnosticReductionMs: controlMeanMs - b.callbackMs,
      diagnosticReductionPercent: controlMeanMs ? (controlMeanMs - b.callbackMs) / controlMeanMs * 100 : null,
      controlDriftPercent: a1.callbackMs ? (a2.callbackMs - a1.callbackMs) / a1.callbackMs * 100 : null });
  }
  result.legs = legs.map((leg, i) => ({ label: ['A1', 'B', 'A2'][i], source: sources[i * 4], calls: leg.l.calls,
    originalCalls: leg.l.originalCalls, skipped: leg.l.skipped, routing: leg.p.pc13RoutingActivated ?? null }));
  result.project = { buildId: first.p.project.buildId, pids: first.p.pidsBefore, viewId: first.p.engine.view.id };
  await verifyHashes(root, result.inputs); result.artifacts = await hashFiles(run.results, ['comparison.mjs']);
  result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
await writeFile(path.join(run.results, 'comparison.json'), JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify({ directory: run.results, state: result.state, legs: result.legs,
  large: result.operations.filter(o => o.n === 5000 && ['install', 'show'].includes(o.id)), error: result.error }));
