import test from 'node:test';
import assert from 'node:assert/strict';
import { installInspectorViewListeners } from '../inspector-view-listeners.mjs';

function fixture(fn = function () {}) {
  const list = Array.from({ length: 6 }, () => new Proxy(fn, {}));
  return { list, service: { _cmdListeners: new Map([['51', list], ['16', []], ['0', []]]) } };
}

test('every original receives the same arguments and strict receiver, returns and exceptions retain identity', () => {
  const seen = [], marker = {}, failure = new Error('original');
  const { list, service } = fixture(function (...args) {
    seen.push({ receiver: this, args });
    if (args[0].fail) throw failure;
    return marker;
  });
  const originals = list.slice(), p = installInspectorViewListeners(service), payload = { command: 'PC9', data: [1, 2] }, extra = {};
  for (const fn of list) assert.equal(fn.call(undefined, payload, extra), marker);
  assert.equal(seen.length, 6); assert(seen.every(s => s.receiver === undefined && s.args[0] === payload && s.args[1] === extra));
  assert.throws(() => list[3]({ fail: true }), error => error === failure);
  assert.equal(seen.length, 7); assert.throws(() => p.restore(), /unread/);
  const events = p.takeEvents(); assert.equal(events.length, 7); assert.equal(events.at(-1).threw, true);
  assert.equal(new Set(events.slice(0, 6).map(e => e.payloadId)).size, 1);
  assert(events.every(e => e.end >= e.at)); assert.equal(p.restore().restored, true);
  assert.equal(service._cmdListeners.get('51'), list); assert.deepEqual(list, originals);
});

test('large actual payload capture is once, shape observation is bounded, and ownership loss prevents restoration', () => {
  const { list, service } = fixture(), p = installInspectorViewListeners(service);
  const payload = { command: 'PC9', data: { frames: Array.from({ length: 100000 }, (_, i) => [8, i]) } };
  for (let i = 0; i < 2; i++) for (const fn of list) fn(payload);
  const events = p.takeEvents(); assert.equal(events.filter(e => e.payloadJSON).length, 1);
  assert.deepEqual(JSON.parse(events[0].payloadJSON), payload);
  assert.deepEqual(events[0].shape.arrays, [{ path: '$.data.frames', length: 100000 }]);
  assert.equal(p.state().failures, 0);
  const foreign = () => {}; list[2] = foreign;
  assert.throws(() => p.restore(), /ownership/); assert.equal(list[2], foreign);
});

test('unexpected listeners are rejected before mutation', () => {
  const service = { _cmdListeners: new Map([['51', [() => {}]]]) }, original = service._cmdListeners.get('51');
  assert.throws(() => installInspectorViewListeners(service), /Unexpected/);
  assert.equal(service._cmdListeners.get('51'), original);
});

test('explicit PC13 route skips only guarded ordinary dispatcher calls and restores all six originals', () => {
  const seen = [], marker = {}, failure = new Error('publisher');
  const { list, service } = fixture(function (payload) {
    seen.push(this);
    if (payload.data === failure) throw failure;
    return marker;
  });
  const originals = list.slice(), p = installInspectorViewListeners(service, 'owner');
  assert.throws(() => p.routePC13(6), /Invalid/);
  assert.equal(p.routePC13(2).routeSlot, 2); assert.throws(() => p.routePC13(2), /Invalid/);
  const meta = { from: 'app', fromShortName: 'app' }, payload = { command: 'PC13', data: {} };
  for (const [slot, fn] of list.entries()) assert.equal(fn(payload, meta), slot === 2 ? marker : undefined);
  assert.equal(seen.length, 1);
  assert.throws(() => list[2]({ command: 'PC13', data: failure }, meta), e => e === failure);
  for (const unknown of [{ command: 'PC8', data: {} }, { ...payload, future: 1 },
    Object.assign(Object.create(null), payload), Object.create(payload),
    { get command() { return 'PC13'; }, data: {} },
    { ...payload, [Symbol('future')]: 1 }]) {
    const before = seen.length;
    for (const fn of list) assert.equal(fn(unknown, meta), marker);
    assert.equal(seen.length - before, 6);
  }
  for (const args of [[payload], [payload, meta, 1], [payload, {}], [payload, { ...meta, extra: true }]]) {
    const before = seen.length; for (const fn of list) assert.equal(fn(...args), marker);
    assert.equal(seen.length - before, 6);
  }
  const receiver = {}; for (const fn of list) assert.equal(fn.call(receiver, payload, meta), marker);
  assert(seen.slice(-6).every(r => r === receiver));
  assert.equal(p.state().skipped, 5); assert.throws(() => p.restore(), /unread/);
  const events = p.takeEvents(); assert.equal(events.filter(e => e.skipped).length, 5);
  assert(events.every(e => e.owner === 'owner' && e.routeSlot === 2));
  assert.equal(p.restore().restored, true); assert.deepEqual(list, originals);
});

test('unread events and lost ownership cannot activate a PC13 route', () => {
  const { list, service } = fixture(), p = installInspectorViewListeners(service);
  list[0]({ command: 'PC13', data: {} }, { from: 'app', fromShortName: 'app' });
  assert.throws(() => p.routePC13(2), /Invalid/); p.takeEvents();
  list[4] = () => {};
  assert.throws(() => p.routePC13(2), /Invalid/);
});

test('route fails open immediately on ownership loss or observation failure; active calls cannot drain', () => {
  let forwarded = 0;
  const a = fixture(function () { forwarded++; }), p = installInspectorViewListeners(a.service);
  p.routePC13(2); a.list.push(() => {});
  a.list[0]({ command: 'PC13', data: {} }, { from: 'app', fromShortName: 'app' });
  assert.equal(forwarded, 1); assert.equal(p.takeEvents()[0].skipped, false);
  const b = fixture(function () {
    forwarded++;
    assert.throws(() => q.checkpoint(), /Active/); assert.throws(() => q.takeEvents(), /Active/);
    assert.throws(() => q.restore(), /changed/);
  }), q = installInspectorViewListeners(b.service); q.routePC13(2);
  const data = { get bad() { throw Error('observe'); } }, meta = { from: 'app', fromShortName: 'app' };
  for (const fn of b.list) fn({ command: 'PC13', data }, meta);
  assert.equal(forwarded, 7); assert.equal(q.state().failures, 1); assert.equal(q.state().activeCalls, 0);
  assert(q.takeEvents().every(e => !e.skipped)); assert.throws(() => q.restore(), /changed/);
});
