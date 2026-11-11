import { notifyObservers } from './native-observers.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { action } from '@solidjs/signals';
import {
  bindList, createList, createSignal, createMemo, createEffect, createRoot, defineComponent, definePage,
  flush, onAttached, onCleanup, useInstance,
} from '../dist/index.js';

let component, page;
globalThis.Component = definition => { component = definition; };
globalThis.Page = definition => { page = definition; };
const clone = value => JSON.parse(JSON.stringify(value));
const rows = () => [{ id: 1, amount: 10 }, { id: 2, amount: 20 }];
const fields = { key: 'id', fields: ['amount'] };
function host(properties = {}) {
  const patches = [], callbacks = [];
  const instance = { properties, data: {}, setData(patch, done) {
    patches.push(clone(patch));
    callbacks.push(done);
  } };
  return { instance, patches, callbacks };
}

test('component mounts one local frame after attached without flushing other owners or pages', () => {
  let effects = 0, cleanup = 0;
  const dispose = createRoot(dispose => { createEffect(() => 1, () => { effects++; }); return dispose; });
  definePage(() => ({ data: { pending: () => true } }));
  const p = host();
  page.onLoad.call(p.instance, {});
  let list;
  defineComponent({ setup() {
    const instance = useInstance();
    const [title, setTitle] = createSignal('before');
    list = createList(rows(), fields);
    const empty = createList([], fields);
    onCleanup(() => { cleanup++; });
    onAttached(() => { instance.change(); list.update(2, { amount: 22 }); });
    return { data: { title }, lists: { items: list, empty }, methods: { change: () => setTitle('attached') } };
  } });
  const c = host();
  component.lifetimes.attached.call(c.instance);
  assert.deepEqual(c.patches, [{ title: 'before', items: rows(), empty: [] }]);
  assert.equal(effects, 0);
  assert.equal(p.patches.length, 0);
  flush();
  assert.equal(effects, 1);
  assert.deepEqual(p.patches, [{ pending: true }]);
  c.callbacks.shift()();
  assert.deepEqual(c.patches[1], { title: 'attached', 'items[1].amount': 22 });
  component.lifetimes.detached.call(c.instance); page.onUnload.call(p.instance); dispose();
  assert.equal(cleanup, 1);
});

test('component initialization inside an action does not need global flush', async () => {
  defineComponent({ setup: () => ({ data: { value: () => 7 } }) });
  const c = host();
  await action(function* () {
    component.lifetimes.attached.call(c.instance);
    assert.deepEqual(c.patches, [{ value: 7 }]);
  })();
  component.lifetimes.detached.call(c.instance);
});

test('pending async component data suspends and later resolves without reporting a JSON error', async () => {
  let resolve;
  const pending = new Promise(done => { resolve = done; });
  const errors = [];
  defineComponent({ onError: error => errors.push(error), setup() {
    const value = createMemo(() => pending);
    return { data: { value } };
  } });
  const c = host(); component.lifetimes.attached.call(c.instance); flush();
  assert.equal(c.patches.length, 0); assert.deepEqual(errors, []);
  resolve(12);
  await pending; await Promise.resolve(); flush();
  assert.deepEqual(c.patches, [{ value: 12 }]); assert.deepEqual(errors, []);
  component.lifetimes.detached.call(c.instance);
});

test('upstream memo errors preserve identity in onError and recover on the normal effect queue', () => {
  const original = new Error('source failed'), errors = [];
  let setFailed;
  defineComponent({ onError: error => errors.push(error), setup() {
    const [failed, write] = createSignal(true); setFailed = write;
    const value = createMemo(() => { if (failed()) throw original; return 9; });
    return { data: { value } };
  } });
  const c = host(); component.lifetimes.attached.call(c.instance); flush();
  assert.equal(errors.length, 1); assert.equal(errors[0], original); assert.equal(c.patches.length, 0);
  setFailed(false); flush(); assert.deepEqual(c.patches, [{ value: 9 }]);
  component.lifetimes.detached.call(c.instance);
});

test('a rejected pending first frame reports the original error once and can recover', async () => {
  let reject, recover;
  const pending = new Promise((_, fail) => { reject = fail; });
  const original = new Error('pending first frame rejected'), errors = [];
  defineComponent({ onError: error => errors.push(error), setup() {
    const [ready, setReady] = createSignal(false); recover = () => setReady(true);
    const value = createMemo(() => ready() ? 12 : pending);
    return { data: { value } };
  } });
  const c = host(); component.lifetimes.attached.call(c.instance);
  assert.deepEqual(c.patches, []); assert.deepEqual(errors, []);
  reject(original);
  await pending.catch(() => {}); await Promise.resolve(); flush();
  assert.deepEqual(c.patches, []);
  assert.equal(errors.length, 1); assert.equal(errors[0], original);
  recover(); flush();
  assert.deepEqual(c.patches, [{ value: 12 }]);
  assert.equal(errors.length, 1);
  component.lifetimes.detached.call(c.instance);
});

test('synchronous native props notification is retained and duplicate callbacks cannot release newer frames', () => {
  defineComponent({ properties: { amount: Number }, setup: props => ({ data: { value: () => props.amount } }) });
  const c = host({ amount: 1 });
  const send = c.instance.setData;
  c.instance.setData = function (patch, done) {
    send.call(this, patch, done);
    if (c.patches.length === 1) {
      this.properties.amount = 2;
      notifyObservers(component, this, ['amount']);
    }
  };
  component.lifetimes.attached.call(c.instance);
  assert.deepEqual(c.patches, [{ value: 1 }]);
  flush();
  assert.equal(c.patches.length, 1);
  const first = c.callbacks.shift(); first();
  assert.deepEqual(c.patches[1], { value: 2 });
  c.instance.properties.amount = 3; notifyObservers(component, c.instance, ['amount']); flush();
  first(); assert.equal(c.patches.length, 2);
  c.callbacks.shift()(); assert.deepEqual(c.patches[2], { value: 3 });
  component.lifetimes.detached.call(c.instance);
  c.callbacks.shift()(); flush(); assert.equal(c.patches.length, 3);
});

test('initial list backpressure merges structure and data, and detach cancels saved methods and callbacks', () => {
  let list, cleanup = 0;
  defineComponent({ setup() {
    list = createList(rows(), fields);
    const [flag, setFlag] = createSignal(false);
    onCleanup(() => { cleanup++; });
    return { data: { flag }, lists: { items: list }, methods: { toggle: () => setFlag(value => !value) } };
  } });
  const c = host(); component.lifetimes.attached.call(c.instance);
  const toggle = c.instance.toggle;
  list.update(1, { amount: 11 }); flush();
  list.remove(1); list.append({ id: 3, amount: 30 }); list.update(3, { amount: 31 }); toggle(); flush();
  assert.equal(c.patches.length, 1);
  c.callbacks.shift()();
  assert.deepEqual(c.patches[1], { flag: true, items: [{ id: 2, amount: 20 }, { id: 3, amount: 31 }] });
  list.update(3, { amount: 32 }); flush(); c.callbacks.shift()();
  assert.deepEqual(c.patches[2], { 'items[1].amount': 32 });
  list.update(3, { amount: 33 }); toggle(); flush();
  component.lifetimes.detached.call(c.instance); toggle(); c.callbacks.shift()(); flush();
  assert.equal(c.patches.length, 3); assert.equal(cleanup, 1); assert.equal('toggle' in c.instance, false);
});

test('invalid initial data and rows report errors and recover without poisoning the queue', () => {
  const errors = [];
  let setValue, setAmount;
  defineComponent({ onError: error => errors.push(error), setup() {
    const [value, write] = createSignal(NaN); setValue = write;
    const [amount, change] = createSignal(Infinity); setAmount = change;
    return { data: { value }, lists: { items: bindList(() => [{ id: 1, get amount() { return amount(); } }], fields) } };
  } });
  const c = host(); component.lifetimes.attached.call(c.instance); flush();
  assert.equal(errors.length, 2); assert.equal(c.patches.length, 0);
  setValue('ok'); setAmount(12); flush();
  assert.deepEqual(c.patches, [{ value: 'ok', items: [{ id: 1, amount: 12 }] }]);
  c.callbacks.shift()();
  setValue(NaN); setAmount(Infinity); flush();
  assert.equal(errors.length, 4); assert.equal(c.patches.length, 1);
  setValue('next'); setAmount(13); flush();
  assert.deepEqual(c.patches[1], { value: 'next', 'items[0].amount': 13 });
  component.lifetimes.detached.call(c.instance);
});

test('throwing attached and invalid bindings dispose without submitting a frame', () => {
  let cleaned = 0, attached = 0;
  defineComponent({ setup() {
    onCleanup(() => { cleaned++; });
    onAttached(() => { throw new Error('hook'); });
    return { data: { value: () => 1 }, methods: { change() {} } };
  } });
  const a = host();
  assert.throws(() => component.lifetimes.attached.call(a.instance), /hook/);
  assert.equal(a.patches.length, 0); assert.equal(cleaned, 1); assert.equal('change' in a.instance, false);
  defineComponent({ setup() {
    onCleanup(() => { cleaned++; }); onAttached(() => { attached++; });
    return { data: { invalid: 1 } };
  } });
  assert.throws(() => component.lifetimes.attached.call(host().instance), /accessor/);
  flush(); assert.equal(cleaned, 2); assert.equal(attached, 0);
});

test('failed initial native frame retries all channels on a later update and ignores its late callback', () => {
  let list, setCount;
  const errors = [];
  defineComponent({ onError: error => errors.push(error), setup() {
    list = createList(rows(), fields);
    const [count, write] = createSignal(0); setCount = write;
    return { data: { count }, lists: { items: list } };
  } });
  const c = host(); const send = c.instance.setData;
  c.instance.setData = function (patch, done) {
    send.call(this, patch, done);
    if (c.patches.length === 1) throw new Error('native failure');
  };
  component.lifetimes.attached.call(c.instance); flush();
  assert.equal(errors.length, 1); assert.equal(c.patches.length, 1);
  setCount(1); list.update(2, { amount: 22 }); flush();
  assert.deepEqual(c.patches[1], { count: 1, items: [{ id: 1, amount: 10 }, { id: 2, amount: 22 }] });
  const failed = c.callbacks.shift(); failed();
  setCount(2); flush(); assert.equal(c.patches.length, 2);
  c.callbacks.shift()(); assert.deepEqual(c.patches[2], { count: 2 });
  component.lifetimes.detached.call(c.instance);
});
