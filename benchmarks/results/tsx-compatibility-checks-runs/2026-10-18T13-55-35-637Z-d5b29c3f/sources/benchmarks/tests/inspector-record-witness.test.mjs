import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import vm from 'node:vm';
import { installInspectorRecordMessages, installInspectorRecordWitness } from '../inspector-record-witness.mjs';

function fixture(run) {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const dispatchEvent = () => {};
  const window = { exparser: { Event: { dispatchEvent } } };
  Object.defineProperty(window, '__autotest', { configurable: true, enumerable: false, writable: true, value: undefined });
  const calls = [];
  const prototype = { send(...args) { calls.push({ receiver: this, args }); return 'forwarded'; } };
  const bus = Object.create(prototype), recorder = { messager: bus, isStop: false, assertMode: '' };
  Object.defineProperty(globalThis, 'window', { configurable: true, value: window });
  try { run({ window, recorder, bus, calls, dispatchEvent }); }
  finally { if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow); else delete globalThis.window; }
}

test('record witness forwards with the original receiver and restores absent and undefined descriptors', () => fixture(({ window, recorder, bus, calls }) => {
  const auto = Object.getOwnPropertyDescriptor(window, '__autotest');
  const witness = installInspectorRecordWitness(recorder);
  const message = { command: 'autoTest.command', data: { command: 'tap' } };
  assert.equal(bus.send('project', 'pageframe', message), 'forwarded');
  assert.equal(calls[0].receiver, bus); assert.equal(calls[0].args.at(-1), message);
  message.data.command = 'changed';
  assert.equal(witness.state().messages[0].args.at(-1).data.command, 'tap');
  recorder.isStop = true; recorder.originEventDispatch = undefined; window.__autotest = false;
  const restored = witness.restore();
  assert(restored.restored && restored.autoRestored && restored.messengerRestored);
  assert(!Object.hasOwn(bus, 'send') && !Object.hasOwn(recorder, 'originEventDispatch'));
  assert.equal(recorder.isStop, false); assert.deepEqual(Object.getOwnPropertyDescriptor(window, '__autotest'), auto);
}));

test('record witness refuses foreign ownership and unfinished recording without overwriting either', () => fixture(({ window, recorder, bus, dispatchEvent }) => {
  const witness = installInspectorRecordWitness(recorder), owned = bus.send;
  const foreign = () => {}; bus.send = foreign;
  assert.throws(() => witness.restore(), /ownership changed/); assert.equal(bus.send, foreign);
  bus.send = owned; recorder.originEventDispatch = dispatchEvent;
  window.exparser.Event.dispatchEvent = foreign;
  assert.throws(() => witness.restore(), /Stop recording/);
  assert.equal(window.exparser.Event.dispatchEvent, foreign);
  recorder.originEventDispatch = undefined; window.exparser.Event.dispatchEvent = dispatchEvent;
  witness.restore();
}));

test('record witness rejects an already stopped or patched recorder before changing messenger', () => fixture(({ recorder, bus }) => {
  const original = bus.send;
  recorder.isStop = true; assert.throws(() => installInspectorRecordWitness(recorder), /never stopped/);
  recorder.isStop = false; recorder.originEventDispatch = () => {};
  assert.throws(() => installInspectorRecordWitness(recorder), /unpatched/);
  assert.equal(bus.send, original); assert(!Object.hasOwn(bus, 'send'));
}));

test('record witness rejects proxy get forwarding and rolls back its unused descriptor', () => fixture(({ recorder }) => {
  const target = {};
  recorder.messager = new Proxy(target, { get(object, key) {
    if (key === 'send') return (() => {}).bind(object);
    return object[key];
  } });
  assert.throws(() => installInspectorRecordWitness(recorder), /proxy/);
  assert(!Object.hasOwn(target, 'send'));
  const witness = installInspectorRecordWitness(recorder, { observeMessages: false });
  assert(witness.restore().messengerRestored);
  assert(!Object.hasOwn(target, 'send'));
}));

test('preload witness captures both send overloads, forwards once and restores inherited send', () => {
  const calls = [];
  const prototype = { send(...args) { calls.push({ receiver: this, args }); return 42; } };
  const service = Object.assign(Object.create(prototype), { _beforeSendListeners: new Map() });
  const initial = installInspectorRecordMessages(service, 'owned');
  assert.deepEqual(initial.messages, []);
  const message = { command: 'autoTest.command', data: { value: 'recorded' } };
  assert.equal(service.send('RENDERER_PROJECT', '51', message), 42);
  service.send('51', { command: 'autoTest.callback', data: { callbackID: 'canary' } });
  service.send('other', 'ignored');
  message.data.value = 'mutated';
  assert.equal(calls.length, 3); assert(calls.every(call => call.receiver === service));
  assert.equal(service.owned.state().messages[0].args.at(-1).data.value, 'recorded');
  assert.equal(service.owned.state().messages.length, 2);
  const restored = service.owned.restore();
  assert(restored.sendRestored && restored.keyAbsent);
  assert(!Object.hasOwn(service, 'send')); assert.equal(service.send, prototype.send);
});

test('preload witness refuses foreign ownership and keeps forwarding after its bounded buffer fills', () => {
  let calls = 0;
  const original = function () { calls++; }, foreign = () => {};
  const service = { send: original, _beforeSendListeners: new Map() };
  const descriptor = Object.getOwnPropertyDescriptor(service, 'send');
  installInspectorRecordMessages(service, 'owned');
  assert.throws(() => installInspectorRecordMessages(service, 'owned'), /already exists/);
  const owned = service.send; service.send = foreign;
  assert.throws(() => service.owned.restore(), /ownership changed/); assert.equal(service.send, foreign);
  service.send = owned;
  for (let i = 0; i < 65; i++) service.send('51', { command: 'autoTest.command', data: { i } });
  assert.equal(calls, 65); assert.equal(service.owned.state().messages.length, 64);
  assert.deepEqual(service.owned.state().errors, ['Recording witness limit']);
  service.owned.restore(); assert.deepEqual(Object.getOwnPropertyDescriptor(service, 'send'), descriptor);
});

test('pinned SDK EnvMessagerService bypasses local send writes while the preload witness sees forwarding', () => fixture(({ recorder }) => {
  const directory = new URL('../results/inspector-record-replay-runs/2026-10-17T01-13-25-250Z-4a2242b5/sources/', import.meta.url);
  const route = JSON.parse(readFileSync(new URL('benchmarks/results/inspector-sdk-listener-route-runs/2026-10-16T12-41-54-238Z-89c6352a/analysis.json', directory)));
  const sdk = readFileSync(new URL(route.runtimeSource.file, directory), 'utf8');
  assert.equal(createHash('sha256').update(sdk).digest('hex'), 'a24f76aae046edfa52ada63ce7805ef2497d6f9ec88941456483a3c971da331b');
  const start = sdk.indexOf('t.EnvMessagerService=class{') + 't.EnvMessagerService='.length;
  const text = sdk.slice(start, sdk.indexOf('},7420:', start));
  assert(text.startsWith('class{') && text.endsWith('}'));
  const calls = [], service = { _beforeSendListeners: new Map(), send(...args) { calls.push(args); } };
  recorder.messager = vm.runInNewContext(`new (${text})()`, { window: { __global__: { __messager__: service } } });
  assert.notEqual(recorder.messager.send, recorder.messager.send);
  assert.throws(() => installInspectorRecordWitness(recorder), /proxy/);
  assert(!Object.hasOwn(recorder.messager, 'send'));
  installInspectorRecordMessages(service, 'owned');
  recorder.messager.send('51', { command: 'autoTest.callback', data: { callbackID: 'start-canary' } });
  assert.equal(calls.length, 1);
  assert.equal(service.owned.state().messages[0].args.at(-1).data.callbackID, 'start-canary');
  assert(service.owned.restore().sendRestored);
}));
