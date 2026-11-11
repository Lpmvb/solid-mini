import assert from 'node:assert/strict';
import { installInspectorViewListeners } from './inspector-view-listeners.mjs';
import { observeInspectorListenerBindings } from './inspector-listener-bindings.mjs';
import { installInspectorPC13Route } from './experimental/inspector-pc13-route.mjs';
import { installInspectorPC13ConsumerProbe } from './inspector-pc13-consumer-probe.mjs';
import { inspectorListenerSites } from './shared/inspector-listener-sites.mjs';
import { bindInspectorListenerEvent, groupInspectorListenerEvents } from './shared/inspector-listener-events.mjs';

export function auditInspectorRecordRouteBinding(p) {
  const b = p.binding;
  assert(b.start.started && b.start.initialDebuggerDisabled && b.start.sourceMatched);
  assert.deepEqual(b.observation.errors, []);
  assert.equal(b.observation.events.length, 6);
  const cleanup = b.observation.cleanup;
  assert(cleanup.debuggerRestoredDisabled && cleanup.subscriptionDisposed && cleanup.page.keyAbsent);
  assert.deepEqual(cleanup.page.seen, Array(6).fill(true));
  assert(b.observation.breakpoints.every(v => v.removed));
  const expectedGuards = [
    { AUTO_TEST_CALLBACK: 'autoTest.callback' }, { TRIGGER_ON_EVENT: 'PC8' }, { APPSERVICE_PUBLISH: 'PC13' },
    { IB_SETUP_SELECT_MODE: 'PC11', IB_SETUP_SELECT_EXTEND: 'PC12', IBSERVICE_PUBLISH: 'PC10' },
    { RESET: 'PC14' }, { STOP_PULLDOWN_REFRESH: 'PC2', START_PULLDOWN_REFRESH: 'PC3', SET_BACKGROUND_COLOR: 'PC4', SET_BACKGROUND_TEXT_STYLE: 'PC5' },
  ];
  const rebuilt = b.observation.events.map(event => {
    assert.deepEqual(event.sdk.guards, expectedGuards[event.callbackIndex]);
    const breakpoint = b.observation.breakpoints.find(v => v.callbackIndex === event.callbackIndex);
    assert.deepEqual(event.location, breakpoint.actualLocation);
    if (event.callbackIndex === 0) {
      assert.equal(event.sdk.tableMatch, false);
      assert.deepEqual(event.sdk.tableKeys, ['autoTest.startRecord', 'autoTest.stopRecord', 'autoTest.replayRecord', 'autoTest.changeAssertMode', 'autoTest.startReplay']);
    }
    if (event.callbackIndex === 3) assert.deepEqual(event.sdk.ibEnabled, { own: true, data: true, type: 'boolean' });
    return bindInspectorListenerEvent(b.events, event, p.owner, b.start.page.timeOrigin);
  });
  groupInspectorListenerEvents(b.events);
  assert.equal(new Set(rebuilt.map(v => v.slot)).size, 6);
  assert.deepEqual(rebuilt, b.bindings);
  assert.equal(p.publisherSlot, rebuilt.find(v => v.callbackIndex === 2).slot);
  assert(b.restored.restored && b.restored.failures === 0 && b.restored.skipped === 0 && b.restored.activeCalls === 0);
  assert.equal(b.restored.calls, b.events.length);
  return { bindings: rebuilt.length, publisherSlot: p.publisherSlot };
}

export function auditInspectorRecordRoute(p, snapshots) {
  const binding = auditInspectorRecordRouteBinding(p);
  assert.equal(p.boundReferencesMatched, true);
  const activation = p.activation.state;
  assert(activation.installed && activation.enabled && !activation.restored);
  assert.equal(activation.publisherSlot, p.publisherSlot);
  assert.equal(activation.calls, 0); assert.equal(activation.skipped, 0); assert.equal(activation.failures, 0);
  let calls = 0, skipped = 0;
  for (const checkpoint of snapshots) {
    const s = checkpoint.state;
    assert(s.installed && s.enabled && !s.restored && !s.pendingRestore);
    assert.equal(s.reason, null); assert.equal(s.failures, 0); assert.equal(s.activeCalls, 0);
    assert.equal(s.publisherSlot, p.publisherSlot);
    assert(Number.isSafeInteger(s.calls) && s.calls >= calls);
    assert(Number.isSafeInteger(s.skipped) && s.skipped >= skipped && s.skipped <= s.calls);
    assert.equal(s.skipped % 5, 0); assert.equal(s.originalCalls, s.calls - s.skipped);
    calls = s.calls; skipped = s.skipped;
  }
  assert(skipped > 0, 'Real recording business must exercise the active route');
  const s = p.restored;
  assert(s.restored && s.exactReferencesRestored && !s.enabled && !s.pendingRestore);
  assert.equal(s.reason, 'explicit'); assert.equal(s.failures, 0); assert.equal(s.activeCalls, 0);
  assert(s.calls >= calls && s.skipped >= skipped); assert.equal(s.skipped % 5, 0);
  assert.equal(s.originalCalls, s.calls - s.skipped);
  assert.equal(s.publisherSlot, p.publisherSlot); assert.equal(s.listeners, 6);
  assert.equal(s.commandCount, p.binding.restored.commandCount);
  return { ...binding, skipped: s.skipped, exactReferencesRestored: true };
}

export async function bindInspectorRecordRoute({ command, ui, handle, group, viewId, scriptId, sdk, route, owner, result, save }) {
  const checked = response => { assert(!response.exceptionDetails, JSON.stringify(response.exceptionDetails)); return response.result; };
  const call = async (objectId, functionDeclaration, args = [], returnByValue = true) => checked(await command('Runtime.callFunctionOn', {
    objectId, objectGroup: group, functionDeclaration, arguments: args, returnByValue,
  }));
  result.owner = owner;
  const references = (await call(handle, 'function(){return this._cmdListeners.get("51").slice()}', [], false)).objectId;
  const observer = (await call(handle, `function(owner){return (${installInspectorViewListeners})(this,owner)}`, [{ value: owner }], false)).objectId;
  const listener = async (id, method) => (await call(id, 'function(method){return this[method]()} ', [{ value: method }])).value;
  const key = owner + '-route-binding';
  const config = { key, owner, viewId, scriptId, source: sdk, sites: inspectorListenerSites(route, sdk) };
  const b = result.binding = {};
  b.start = await ui(`(${observeInspectorListenerBindings})(${JSON.stringify(config)})`); await save();
  assert.equal(b.start.started, true);
  await call(handle, `function(topic){this._dispatchMessage({cmd:'51',from:'project',fromShortName:'project',data:{command:'PC13',data:{data:{eventName:topic,data:{binding:true},webviewId:0}}}});return true}`, [{ value: owner + '-route-topic' }]);
  b.observation = await ui(`(async()=>{const out=await globalThis[${JSON.stringify(key)}].stop();delete globalThis[${JSON.stringify(key)}];return out})()`);
  b.events = await listener(observer, 'takeEvents');
  b.bindings = b.observation.events.map(event => bindInspectorListenerEvent(b.events, event, owner, b.start.page.timeOrigin));
  result.publisherSlot = b.bindings.find(event => event.callbackIndex === 2)?.slot;
  b.restored = await listener(observer, 'restore'); await save();
  auditInspectorRecordRouteBinding(result);
  await command('Runtime.releaseObject', { objectId: observer });
  const controller = (await call(handle, `function(references,slot){return (${installInspectorPC13ConsumerProbe})(this,references,slot,true,${installInspectorPC13Route})}`,
    [{ objectId: references }, { value: result.publisherSlot }], false)).objectId;
  result.boundReferencesMatched = true;
  result.activation = await listener(controller, 'checkpoint'); await save();
  assert(result.activation.state.enabled && result.activation.state.calls === 0);
  await command('Runtime.releaseObject', { objectId: references });
  return { checkpoint: () => listener(controller, 'checkpoint'), restore: () => listener(controller, 'restore') };
}

// Controlled ownership loss on an owned fixture, after ordinary routing restores.
export function probeInspectorRouteOwnership(service, install, topic, slot) {
  'use strict';
  const check = (value, message) => { if (!value) throw Error(message); };
  const table = service._cmdListeners, list = table.get('51'), references = list.slice();
  const descriptors = references.map((_, i) => Object.getOwnPropertyDescriptor(list, String(i)));
  const route = install(service, { enabled: true, listeners: references, publisherSlot: slot });
  check(route.state().enabled, 'Ownership probe installation rejected');
  const wrappers = list.slice(), foreignList = references.slice(), foreignTable = new Map(table);
  foreignTable.set('51', foreignList); service._cmdListeners = foreignTable;
  // A publisher assumes an existing subscription. Ownership is independent of
  // command kind, so an inert non-PC13 command avoids touching that registry.
  const payload = { command: topic, data: {} };
  const metadata = { from: 'project', fromShortName: 'project' };
  Reflect.apply(wrappers[slot], undefined, [payload, metadata]);
  const stopped = route.state();
  const foreignUntouched = service._cmdListeners === foreignTable && foreignTable.get('51') === foreignList
    && references.every((fn, i) => foreignList[i] === fn) && wrappers.every((fn, i) => list[i] === fn);
  check(foreignUntouched && stopped.reason === 'ownership-changed' && !stopped.enabled && !stopped.restored
    && stopped.activeCalls === 0 && stopped.failures === 0, 'Foreign state was overwritten or route stayed active');
  Reflect.apply(wrappers[slot], undefined, [payload, metadata]);
  const retained = route.state();
  check(retained.calls === stopped.calls && retained.skipped === stopped.skipped, 'Retained wrapper reactivated');
  // Undo only the exact mutation made above; the candidate correctly refused it.
  check(service._cmdListeners === foreignTable && foreignTable.get('51') === foreignList, 'Probe ownership changed');
  service._cmdListeners = table;
  for (let i = 0; i < 6; i++) {
    check(list[i] === wrappers[i], 'Original list changed during ownership probe');
    Object.defineProperty(list, String(i), descriptors[i]);
  }
  const cleaned = service._cmdListeners === table && table.get('51') === list && references.every((fn, i) => list[i] === fn);
  check(cleaned, 'Owned test mutation did not restore exactly');
  return { stopped, retained, foreignUntouched, ownedMutationRestored: cleaned,
    candidateRestoredForeignState: false, forwardedRetainedCalls: 2 };
}
