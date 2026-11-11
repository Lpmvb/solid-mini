import test from 'node:test';
import assert from 'node:assert/strict';
import { installInspectorRenderRequests } from '../inspector-render-requests.mjs';

test('render observation preserves synchronous callback receiver/values/returns and exact descriptor restoration', () => {
  let clock = 0; const callbackThis = {}, value = {}, returned = {}, calls = [];
  const callback = function (...args) { assert.equal(this, callbackThis); assert.deepEqual(args, [null, value]); return returned; };
  const channel = { render(observed) { assert.notEqual(observed, callback); calls.push(this); assert.equal(observed.call(callbackThis, null, value), returned); return value; } };
  const descriptor = Object.getOwnPropertyDescriptor(channel, 'render'), probe = installInspectorRenderRequests(channel, () => ++clock);
  assert.equal(channel.render(callback), value); assert.equal(calls[0], channel);
  const [event] = probe.takeEvents(); assert(event.start <= event.callbacks[0].at); assert(event.callbacks[0].end <= event.returnedAt);
  assert.deepEqual(event.callbacks[0].values, [{ type: 'null' }, { type: 'object' }]); assert(event.startOrder < event.callbacks[0].order);
  assert.equal(probe.state().completed, 1); assert.equal(probe.state().pending, 0); probe.restore();
  assert.deepEqual(Object.getOwnPropertyDescriptor(channel, 'render'), descriptor);
});
test('render observation keeps original promises, independent callbacks and async completion order', async () => {
  const pending = [], promise = Promise.resolve('original'), receivers = [], channel = { render(callback) { pending.push(callback); return promise; } };
  let clock = 0; const probe = installInspectorRenderRequests(channel, () => ++clock), other = {};
  const callback = function (error) { receivers.push(this); assert.equal(error, null); return 'callback result'; };
  assert.equal(channel.render(callback), promise); assert.equal(channel.render(callback), promise);
  assert.equal(probe.state().peak, 2); assert.throws(() => probe.takeEvents(), /pending/);
  assert.equal(pending[1].call(other, null), 'callback result'); assert.equal(pending[0].call(other, null), 'callback result');
  const events = probe.takeEvents(); assert(events[1].callbacks[0].order < events[0].callbacks[0].order);
  assert(events.every(event => event.returnedAt < event.callbacks[0].at)); assert.deepEqual(receivers, [other, other]);
  assert.equal(await promise, 'original'); probe.restore();
});
test('render unsupported argument shapes forward untouched and ownership loss never overwrites a foreign method', () => {
  const args = [() => {}, {}], marker = {}, calls = [], channel = { render(...values) { calls.push({ receiver: this, values }); return marker; } };
  const probe = installInspectorRenderRequests(channel), other = {};
  assert.equal(channel.render.apply(other, args), marker); assert.deepEqual(calls[0].values, args); assert.equal(calls[0].values[0], args[0]);
  assert.equal(calls[0].receiver, other); assert.equal(probe.state().forwarded, 1); assert.equal(probe.state().calls, 0);
  const foreign = () => {}; channel.render = foreign; assert.throws(() => probe.restore(), /owned/); assert.equal(channel.render, foreign);
  assert.throws(() => installInspectorRenderRequests(Object.freeze({ render() {} })), /Unsupported/);
});
test('render duplicate callbacks and callback failures remain observable without retry or successful cleanup', () => {
  let invoke, calls = 0; const channel = { render(callback) { calls++; invoke = callback; } }, probe = installInspectorRenderRequests(channel);
  const failure = Error('callback failed'); channel.render(error => { assert.equal(error, failure); throw failure; });
  assert.throws(() => invoke(failure), error => error === failure); assert.throws(() => invoke(failure), error => error === failure);
  assert.equal(calls, 1); assert.equal(probe.state().duplicates, 1); assert.equal(probe.state().pending, 0); assert.equal(probe.state().completed, 1);
  const [event] = probe.takeEvents(); assert.equal(event.callbacks.length, 2); assert.equal(event.callbacks[0].values[0].message, failure.message);
  assert.throws(() => probe.restore(), /successful/);
});
