import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { auditInspectorRecordRouteBinding, probeInspectorRouteOwnership } from '../inspector-record-route.mjs';
import { installInspectorPC13Route } from '../experimental/inspector-pc13-route.mjs';

const source = new URL('../results/inspector-consumers-runs/2026-10-17T06-16-49-799Z-c2a686f6/probe.json', import.meta.url);
const fixture = () => {
  const leg = JSON.parse(readFileSync(source)).legs[1];
  const archive = JSON.parse(readFileSync(new URL('leg-1-binding.json', source)));
  return { owner: leg.binding.events[0].wrapper.owner,
    publisherSlot: leg.bindings.find(v => v.callbackIndex === 2).slot,
    binding: { start: leg.bindingStart, observation: leg.binding, events: archive.events,
      bindings: leg.bindings, restored: leg.bindingRestored } };
};

test('record route auditor reconstructs all six bindings from actual SDK pauses', () => {
  const p = fixture();
  assert.deepEqual(auditInspectorRecordRouteBinding(p), { bindings: 6, publisherSlot: p.publisherSlot });
});

test('ownership probe preserves foreign state, forwards retained calls and restores only its own mutation', () => {
  const calls = [];
  const list = Array.from({ length: 6 }, (_, slot) => new Proxy(function (...args) { calls.push({ slot, args }); }, {}));
  Object.defineProperty(list, '1', { enumerable: false });
  const descriptors = Object.getOwnPropertyDescriptors(list), table = new Map([['51', list]]), service = { _cmdListeners: table };
  const out = probeInspectorRouteOwnership(service, installInspectorPC13Route, 'test-topic', 4);
  assert.equal(out.stopped.reason, 'ownership-changed'); assert.equal(out.stopped.restored, false);
  assert(out.foreignUntouched && out.ownedMutationRestored);
  assert.equal(out.stopped.calls, 1); assert.deepEqual(out.retained, out.stopped);
  assert.deepEqual(calls.map(c => c.slot), [4, 4]); assert.equal(calls[0].args[0], calls[1].args[0]);
  assert.equal(service._cmdListeners, table); assert.equal(table.get('51'), list);
  assert.deepEqual(Object.getOwnPropertyDescriptors(list), descriptors);
});

test('ownership probe uses an inert command with the exact SDK publisher instead of an unsubscribed PC13', () => {
  const route = JSON.parse(readFileSync(new URL('../results/inspector-sdk-listener-route-runs/2026-10-16T12-41-54-238Z-89c6352a/analysis.json', import.meta.url)));
  const source = route.registrations[2].callbackSource, gets = [];
  const publisher = vm.runInNewContext(`(${source})`, { s: { EPageframeCMD: { APPSERVICE_PUBLISH: 'PC13' } },
    e: new Proxy({}, { get(_t, key) { gets.push(key); return undefined; } }), o: { webviewID: 1 }, console: { log() {} } });
  assert.throws(() => publisher({ command: 'PC13', data: { data: { eventName: 'unregistered' } } }), /length/);
  gets.length = 0;
  const list = Array.from({ length: 6 }, (_, slot) => new Proxy(slot === 2 ? publisher : function () {}, {}));
  const out = probeInspectorRouteOwnership({ _cmdListeners: new Map([['51', list]]) }, installInspectorPC13Route, 'solidMini.ownershipCheck', 2);
  assert(out.foreignUntouched && out.ownedMutationRestored); assert.deepEqual(gets, []);
});

test('record route auditor rejects guessed slots, altered guards and incomplete debugger cleanup', () => {
  for (const change of [
    p => { p.publisherSlot = (p.publisherSlot + 1) % 6; },
    p => { p.binding.observation.events[2].sdk.guards.APPSERVICE_PUBLISH = 'PC8'; },
    p => { p.binding.observation.cleanup.subscriptionDisposed = false; },
    p => { p.binding.events[0].owner = 'foreign'; },
    p => { p.binding.observation.events[0].location.scriptId = 'foreign'; },
    p => { p.binding.restored.restored = false; },
  ]) {
    const p = fixture(); change(p); assert.throws(() => auditInspectorRecordRouteBinding(p));
  }
});
