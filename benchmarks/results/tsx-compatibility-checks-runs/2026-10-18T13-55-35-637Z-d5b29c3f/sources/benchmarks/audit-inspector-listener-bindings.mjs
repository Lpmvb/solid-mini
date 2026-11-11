import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), sources = process.argv.slice(2).map(f => path.relative(root, path.resolve(f)));
assert.equal(sources.length, 3, 'Pass completed probe, business audit and listener audit');
const [source, businessSource, listenerSource] = sources, run = runPaths(root, 'inspector-listener-binding-audit'); await reserveRun(run);
const result = { state: 'running', source, businessSource, listenerSource, bindings: [],
  bindingProtocolVersion: 2,
  limits: 'Offline exact-source, resolved breakpoint, actual SDK callback scope and owned wrapper-frame binding audit. PC13 guard evidence applies to these six callbacks in this source and scene. Does not prove arbitrary future registrations, commands, default enablement or deployed performance.' };
const json = async f => JSON.parse(await readFile(f));
try {
  const script = 'benchmarks/audit-inspector-listener-bindings.mjs';
  result.inputs = await hashFiles(root, [...sources, script, 'benchmarks/shared/evidence.mjs']);
  await cp(script, path.join(run.results, 'auditor.mjs'), { errorOnExist: true });
  const p = await json(source), b = await json(businessSource), l = await json(listenerSource), dir = path.dirname(source);
  for (const entry of [p, b, l]) assert.equal(entry.state, 'complete');
  assert.equal(b.source, source); assert.equal(l.source, source); assert.equal(l.businessSource, businessSource);
  for (const [f, entry] of [[businessSource, b], [listenerSource, l]]) {
    await verifyHashes(root, entry.inputs); await verifyHashes(path.dirname(f), entry.artifacts);
  }
  await verifyHashes(path.join(dir, 'sources'), p.inputs); await verifyHashes(dir, p.artifacts);
  assert.equal(p.checks.length, 42); assert.equal(p.restored.restored, true); assert.equal(p.viewListenerRestored.restored, true);
  assert.equal(p.viewListenerFinalDebuggerDisabled, true); assert.equal(p.viewListenerHandlesReleased, true);
  assert.deepEqual(p.pidsBefore, p.pidsAfter); assert.deepEqual(p.exceptions, []); assert.deepEqual(p.recoveries, []);
  const route = await json(p.listenerBindingSource), context = await json(p.viewListenerSource);
  const sdk = route.runtimeSource, code = await readFile(sdk.file, 'utf8');
  assert.equal(sdk.sha256, 'a24f76aae046edfa52ada63ce7805ef2497d6f9ec88941456483a3c971da331b', 'Reviewed complete SDK source only');
  assert.equal(createHash('sha256').update(code).digest('hex'), sdk.sha256);
  assert.equal(context.runtimeSources.find(s => s.scriptId === sdk.scriptId).sha256, sdk.sha256);
  const started = p.listenerBindingStarted, observed = p.listenerBindings;
  assert.equal(started.started, true); assert.equal(started.initialDebuggerDisabled, true); assert.equal(started.sourceMatched, true);
  assert.equal(observed.initialDebuggerDisabled, true); assert.equal(observed.sourceMatched, true); assert.deepEqual(observed.errors, []);
  assert.equal(observed.uiKeyAbsent, true); assert.equal(observed.cleanup.page.keyAbsent, true);
  assert.equal(observed.cleanup.debuggerRestoredDisabled, true); assert.equal(observed.cleanup.subscriptionDisposed, true);
  assert.equal(observed.cleanup.page.seen.length, 6); assert(observed.cleanup.page.seen.every(Boolean));
  assert.equal(observed.events.length, 6); assert.equal(observed.breakpoints.length, 6);
  const check = p.checks.find(c => c.n === 100 && c.id === 'install'), raw = await json(path.join(dir, check.file));
  const guards = [ { AUTO_TEST_CALLBACK: 'autoTest.callback' }, { TRIGGER_ON_EVENT: 'PC8' },
    { APPSERVICE_PUBLISH: 'PC13' }, { IB_SETUP_SELECT_MODE: 'PC11', IB_SETUP_SELECT_EXTEND: 'PC12', IBSERVICE_PUBLISH: 'PC10' },
    { RESET: 'PC14' }, { STOP_PULLDOWN_REFRESH: 'PC2', START_PULLDOWN_REFRESH: 'PC3', SET_BACKGROUND_COLOR: 'PC4', SET_BACKGROUND_TEXT_STYLE: 'PC5' } ];
  for (const event of observed.events) {
    const i = event.callbackIndex, site = p.listenerSites[i], registration = route.registrations[i];
    assert.equal(site.callbackSource, registration.callbackSource);
    assert.equal(code.slice(registration.callbackOffset, registration.callbackOffset + site.callbackSource.length), site.callbackSource);
    const bp = observed.breakpoints.find(b => b.callbackIndex === i); assert.equal(bp.removed, true);
    assert.deepEqual(event.location, bp.actualLocation); assert.equal(event.location.scriptId, sdk.scriptId);
    assert.equal(event.location.lineNumber, site.location.lineNumber);
    assert(event.location.columnNumber >= site.location.columnNumber && event.location.columnNumber < site.end.columnNumber);
    assert.equal(event.sdk.command, 'PC13'); assert.equal(event.sdk.timeOrigin, raw.viewListeners.timeOrigin);
    assert.deepEqual(event.sdk.guards, guards[i]);
    if (Object.hasOwn(event.sdk, 'ibEnabled')) assert.deepEqual(event.sdk.ibEnabled, i === 3 ? { own: true, data: true, type: 'boolean' } : null);
    if (i === 0) {
      assert.deepEqual(event.sdk.tableKeys, ['autoTest.startRecord', 'autoTest.stopRecord', 'autoTest.replayRecord', 'autoTest.changeAssertMode', 'autoTest.startReplay']);
      assert.equal(event.sdk.tableMatch, false);
    } else { assert.equal(event.sdk.tableKeys, null); assert.equal(event.sdk.tableMatch, null); }
    assert(event.wrapper, 'Require a directly visible owned wrapper frame');
    assert(Number.isInteger(event.wrapper.id) && event.wrapper.id > 0, 'Require a direct event ID; historical temporal bindings are not this protocol');
    assert.equal(event.wrapper.owner, p.viewListenerConfig.group); assert.equal(event.wrapper.command, 'PC13');
    assert.equal(event.wrapper.timeOrigin, event.sdk.timeOrigin);
    const calls = raw.viewListeners.events.filter(e => e.id === event.wrapper.id);
    assert.equal(calls.length, 1); const call = calls[0]; assert.equal(call.slot, event.wrapper.slot);
    assert.equal(call.owner, event.wrapper.owner);
    assert(call.at <= event.sdk.at && event.sdk.at <= call.end);
    result.bindings.push({ callbackIndex: i, slot: call.slot, eventId: call.id, sdk: event.sdk, wrapperVisible: true });
  }
  assert.deepEqual(result.bindings, p.listenerSlotBindings);
  assert.equal(new Set(result.bindings.map(b => b.callbackIndex)).size, 6); assert.equal(new Set(result.bindings.map(b => b.slot)).size, 6);
  const forward = result.bindings.find(b => b.callbackIndex === 2);
  result.pc13Candidate = { sdkSha256: sdk.sha256, command: 'PC13', forwardSlot: forward.slot,
    skipSlots: result.bindings.filter(b => b !== forward).map(b => b.slot).sort((a,b) => a-b),
    limits: 'Only an explicit diagnostic with freshly revalidated six original callbacks; unknown commands and shapes must all forward.' };
  await verifyHashes(root, result.inputs); result.artifacts = await hashFiles(run.results, ['auditor.mjs']);
  result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
await writeFile(path.join(run.results, 'audit.json'), JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify({ directory: run.results, state: result.state, candidate: result.pc13Candidate, error: result.error }));
