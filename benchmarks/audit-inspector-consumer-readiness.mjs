import assert from 'node:assert/strict';
import { cp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { groupInspectorListenerEvents } from './shared/inspector-listener-events.mjs';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), sources = process.argv.slice(2).map(p => path.relative(root, path.resolve(p)));
const run = runPaths(root, 'inspector-consumer-readiness'); await reserveRun(run);
const result = { state: 'running', sources, observations: [],
  limits: 'Offline audit of failed controls, later bounded read-only captures and exact SDK source. Later state does not reconstruct the failure instant. A protocol mismatch is an inference; neither complete IB compatibility nor a callback timeout root cause is proved.' };
try {
  assert.equal(sources.length, 2);
  const inputs = [], probes = [];
  for (const [index, source] of sources.entries()) {
    const capture = JSON.parse(await readFile(source)), directory = path.dirname(source);
    assert.equal(capture.state, 'complete'); assert.equal(capture.handlesReleased, true);
    assert.deepEqual(capture.pidsBefore, capture.pidsAfter);
    await verifyHashes(directory, capture.artifacts);
    const archived = await hashFiles(directory, ['capture.mjs']);
    assert.equal(archived['capture.mjs'], capture.inputs['benchmarks/capture-inspector-consumer-surface.mjs']);
    await verifyHashes(root, { [capture.source]: capture.inputs[capture.source] });
    const p = JSON.parse(await readFile(capture.source)), d = path.dirname(capture.source);
    assert.equal(p.state, 'failed'); assert.deepEqual(p.exceptions, []);
    await verifyHashes(path.join(d, 'sources'), p.inputs);
    await verifyHashes(path.join(d, 'artifacts'), p.project.projectHashes);
    if (p.artifacts) await verifyHashes(d, p.artifacts);
    assert.deepEqual(p.pidsBefore, capture.pidsBefore);
    const framework = index === 0 ? 'glass-easel' : 'exparser';
    assert.equal(p.engine.logical.framework, framework); assert.equal(p.engine.nativeView.framework, framework);
    assert.equal(capture.ibReadiness.state.framework, framework);
    assert.equal(capture.ibReadiness.promiseState, index === 0 ? 'pending' : 'fulfilled');
    assert.equal(p.legs.length, 1); assert.equal(p.legs[0].routed, false);
    assert.deepEqual(capture.ibReadiness.state, { enabled: false, extend: false, framework, select: false });
    probes.push(p); inputs.push(source, capture.source, path.join(directory, 'capture.mjs'));
    result.observations.push({ source, probe: capture.source, framework, pids: capture.pidsAfter,
      readiness: capture.ibReadiness.promiseState, passedCases: p.legs[0].cases.length });
  }
  const p = probes[0], leg = p.legs[0], directory = path.dirname(result.observations[0].probe);
  assert.equal(leg.pending, 'ib-select-on'); assert.equal(leg.pendingEvidence, 'leg-0-ib-select-on.json');
  assert.deepEqual(leg.cases.map(c => c.id), ['dynamic-style', 'leaf-style', 'reorder-show', 'event',
    'publish-extra-shape', 'background-color', 'background-light', 'pull-start', 'pull-stop', 'auto-assert-on', 'auto-assert-off']);
  const all = [...leg.bindingEvents];
  for (const file of [...leg.cases.map(c => c.file), leg.pendingEvidence]) {
    const a = JSON.parse(await readFile(path.join(directory, file)));
    assert(Object.hasOwn(p.artifacts, file)); all.push(...a.events);
    for (const marker of [a.before, a.after]) {
      assert.equal(marker.state.owned, true); assert.equal(marker.state.failures, 0);
      assert.equal(marker.state.activeCalls, 0); assert.equal(marker.state.routeSlot, null);
    }
    for (const group of groupInspectorListenerEvents(a.events)) for (const e of group)
      assert(!e.skipped && !e.threw && !e.observationError && e.routeSlot === null);
    if (file === leg.pendingEvidence) {
      assert.equal(a.events.length, 6);
      const groups = groupInspectorListenerEvents(a.events); assert.equal(groups.length, 1);
      assert.equal(groups[0][0].shape.command, 'PC11');
      assert.deepEqual(a.state.ib, { enabled: false, extend: false, select: false });
      assert.equal(a.after.state.originalCalls, all.length);
    }
  }
  for (const [index, event] of all.entries()) assert.equal(event.id, index + 1);
  const sdk = Object.keys(p.inputs).find(f => p.inputs[f] === p.runtime.sdk.sha256);
  assert(sdk); const code = await readFile(path.join(directory, 'sources', sdk), 'utf8');
  assert.equal(p.runtime.sdk.sha256, 'a24f76aae046edfa52ada63ce7805ef2497d6f9ec88941456483a3c971da331b');
  assert.equal(code.split('this._isRenderReadyPromiseResolve()').length - 1, 1);
  result.sourceChecks = [
    'this._isRenderReadyPromise=new Promise(e=>{this._isRenderReadyPromiseResolve=e})',
    'this.beforePublish=(e,t)=>{if("vdSync"===e){const e=((t||{}).data||[])[0];if(e===l.SYNC_EVENT_NAME.SET_DATA_CALLBACK&&this._isRenderReadyPromiseResolve()',
    'async setupSelectMode(e){if(await this._isRenderReadyPromise,this._enabled=Boolean(e.enable)',
    'async setupAllExtend(e){await this._isRenderReadyPromise,this._allExtend=e',
  ].map(text => { const offset = code.indexOf(text); assert(offset >= 0); return { offset, text }; });
  result.glassCalls = all.length; result.sdkSha256 = p.runtime.sdk.sha256;
  result.inference = 'The SDK IB readiness gate only resolves on legacy vdSync SET_DATA_CALLBACK. It remained pending on the glass-easel control and was fulfilled on the exparser control. This supports an engine protocol compatibility gap; it is not caused by PC13 routing, which was disabled in both controls.';
  const script = 'benchmarks/audit-inspector-consumer-readiness.mjs';
  result.inputs = await hashFiles(root, [...inputs, script, 'benchmarks/shared/inspector-listener-events.mjs', 'benchmarks/shared/evidence.mjs']);
  await cp(script, path.join(run.results, 'audit.mjs'), { errorOnExist: true });
  result.artifacts = await hashFiles(run.results, ['audit.mjs']); result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
finally { await writeFile(path.join(run.results, 'audit.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ directory: run.results, state: result.state, observations: result.observations, error: result.error })); }
