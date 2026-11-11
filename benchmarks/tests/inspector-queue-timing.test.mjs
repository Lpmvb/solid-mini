import test from 'node:test';
import assert from 'node:assert/strict';
import { installInspectorQueueTiming, installInspectorViewRenderTiming, installInspectorBackendRenderTiming } from '../inspector-queue-timing.mjs';

function fixture() {
  const pending = [], calls = [], marker = {};
  const page = { _sendMessage(...args) { calls.push([this, ...args]); return marker; },
    _recvMessage(...args) { calls.push([this, ...args]); return marker; } };
  page._messageQueue = {
    push(value) { pending.push(value); return value; }, block() { return marker; }, unblock() { return marker; },
    flush() { const frames = pending.splice(0); return page._sendMessage(frames); },
  };
  return { page, calls, marker };
}

test('queue timing retains frame, receiver and return identity with nested flush/send order', () => {
  const { page, calls, marker } = fixture(), queue = page._messageQueue;
  const descriptors = Object.getOwnPropertyDescriptors(queue), send = Object.getOwnPropertyDescriptor(page, '_sendMessage');
  let time = 0; const p = installInspectorQueueTiming(page, () => ++time), message = [8, 14], reply = [9, 14, null];
  assert.equal(queue.push(message), message); assert.equal(queue.block(), marker); assert.equal(queue.unblock(), marker);
  assert.equal(queue.flush(), marker); assert.equal(calls[0][0], page); assert.equal(calls[0][1][0], message);
  assert.equal(page._recvMessage.call(queue, reply), marker); assert.equal(calls[1][0], queue); assert.equal(calls[1][1], reply);
  assert.throws(() => p.restore(), /archived/);
  const events = p.takeEvents(), startsAndEnds = events.flatMap(e => [e.order, e.endOrder]).sort((a,b) => a-b);
  assert.deepEqual(startsAndEnds, Array.from({ length: 12 }, (_,i) => i+1));
  assert.deepEqual(events[0].frame, { opcode: 8, id: 14 }); assert.deepEqual(events[4].frames, [{ opcode: 8, id: 14 }]);
  assert(events[3].at < events[4].at && events[4].end < events[3].end);
  assert.equal(p.checkpoint().state._sendMessage, 1); assert.equal(p.restore().restored, true);
  assert.deepEqual(Object.getOwnPropertyDescriptors(queue), descriptors); assert.deepEqual(Object.getOwnPropertyDescriptor(page, '_sendMessage'), send);
});

test('queue preflight and ownership loss do not partially overwrite methods; original errors propagate once', () => {
  const { page } = fixture(), original = page._messageQueue.push;
  Object.defineProperty(page, '_recvMessage', { configurable: false });
  assert.throws(() => installInspectorQueueTiming(page), /Unsupported/); assert.equal(page._messageQueue.push, original);
  const other = fixture().page, p = installInspectorQueueTiming(other), replacement = () => {};
  other._sendMessage = replacement; assert.throws(() => p.restore(), /owned/); assert.equal(other._sendMessage, replacement);
  const bad = fixture().page, failure = new Error('original'), calls = [];
  bad._sendMessage = function () { calls.push(1); throw failure; };
  const diagnostic = installInspectorQueueTiming(bad);
  assert.throws(() => bad._sendMessage(), error => error === failure); assert.equal(calls.length, 1);
  assert.equal(diagnostic.takeEvents()[0].threw, true); assert.equal(diagnostic.state().errors, 1);
  assert.throws(() => diagnostic.restore(), /successful/);
});

test('view render timing preserves synchronous nested work and descriptor, and never retries failures', () => {
  let time = 0, calls = 0; const receiver = {}, value = {}, wx = { triggerPageReRender(...args) {
    assert.equal(this, receiver); assert.equal(args[0], value); calls++; time += 7; return value;
  } }, descriptor = Object.getOwnPropertyDescriptor(wx, 'triggerPageReRender');
  const p = installInspectorViewRenderTiming(wx, () => time);
  assert.equal(wx.triggerPageReRender.call(receiver, value), value);
  assert.deepEqual(p.takeEvents(), [{ id: 1, at: 0, argumentCount: 1, end: 7 }]); assert.equal(calls, 1);
  assert.equal(p.restore().restored, true); assert.deepEqual(Object.getOwnPropertyDescriptor(wx, 'triggerPageReRender'), descriptor);
  const failure = new Error('view'), bad = { triggerPageReRender() { throw failure; } }, b = installInspectorViewRenderTiming(bad);
  assert.throws(() => bad.triggerPageReRender(), error => error === failure); assert.equal(b.takeEvents()[0].threw, true);
  assert.equal(b.state().errors, 1); assert.throws(() => b.restore(), /successful/);
});

test('inherited backend render observation retains callback identity and removes only its own shadow', () => {
  const result = {}, receiver = {}, callback = () => {};
  const prototype = { render(cb) { assert.equal(this, receiver); assert.equal(cb, callback); return result; } };
  const backend = Object.create(prototype), p = installInspectorBackendRenderTiming(backend);
  assert.equal(backend.render.call(receiver, callback), result); assert(Object.hasOwn(backend, 'render'));
  assert.equal(p.takeEvents()[0].callbackType, 'function'); assert.equal(p.restore().restored, true);
  assert.equal(Object.hasOwn(backend, 'render'), false); assert.equal(backend.render, prototype.render);
  const q = installInspectorBackendRenderTiming(backend), foreign = () => {};
  backend.render = foreign; assert.throws(() => q.restore(), /owned/); assert.equal(backend.render, foreign);
  assert.throws(() => installInspectorBackendRenderTiming(Object.freeze(Object.create(prototype))), /Unsupported/);
});
