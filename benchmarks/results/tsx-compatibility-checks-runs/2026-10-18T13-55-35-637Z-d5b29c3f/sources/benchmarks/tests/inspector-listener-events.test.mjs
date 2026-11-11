import test from 'node:test';
import assert from 'node:assert/strict';
import { groupInspectorListenerEvents, bindInspectorListenerEvent } from '../shared/inspector-listener-events.mjs';
import { installInspectorViewListeners } from '../inspector-view-listeners.mjs';

const group = (payloadId, start) => Array.from({ length: 6 }, (_, slot) => ({ payloadId, slot, at: start + slot, end: start + slot + 1 }));
test('nested dispatch preserves per-payload slot order without assuming global adjacency', () => {
  const outer = group(1, 0), inner = group(2, 1);
  outer[0].end = 7;
  outer.slice(1).forEach(e => { e.at += 7; e.end += 7; });
  assert.deepEqual(groupInspectorListenerEvents([outer[0], ...inner, ...outer.slice(1)]), [outer, inner]);
  assert.throws(() => groupInspectorListenerEvents([...inner.slice(1), inner[0]]), /order/);
  assert.throws(() => groupInspectorListenerEvents(inner.slice(0, 5)), /Incomplete/);
  assert.deepEqual(groupInspectorListenerEvents([...inner, ...group(2, 7)]), [inner, group(2, 7)]);
  const sameObjectInner = inner.map(e => ({ ...e, payloadId: 1 }));
  assert.deepEqual(groupInspectorListenerEvents([outer[0], ...sameObjectInner, ...outer.slice(1)]), [outer, sameObjectInner]);
  const overlap = group(3, 0); overlap[0].end = 2;
  assert.throws(() => groupInspectorListenerEvents(overlap), /overlap/);
});

test('direct wrapper event ID disambiguates nested calls and equal timer ticks', () => {
  const owner = 'owned', timeOrigin = 1000;
  const events = [{ id: 1, owner, slot: 0, at: 0, end: 10 }, { id: 2, owner, slot: 0, at: 1, end: 9 },
    { id: 3, owner, slot: 1, at: 9, end: 9 }];
  const observation = { callbackIndex: 4, wrapper: { id: 2, slot: 0, owner, command: 'PC13', timeOrigin },
    sdk: { at: 9, command: 'PC13', timeOrigin } };
  assert.equal(bindInspectorListenerEvent(events, observation, owner, timeOrigin).eventId, 2);
  assert.throws(() => bindInspectorListenerEvent([...events, events[1]], observation, owner, timeOrigin));
  for (const wrapper of [null, { ...observation.wrapper, id: 4 }, { ...observation.wrapper, owner: 'foreign' },
    { ...observation.wrapper, slot: 1 }, { ...observation.wrapper, timeOrigin: 999 }])
    assert.throws(() => bindInspectorListenerEvent(events, { ...observation, wrapper }, owner, timeOrigin));
  assert.throws(() => bindInspectorListenerEvent(events, { ...observation, sdk: { ...observation.sdk, at: 11 } }, owner, timeOrigin));
});

test('actual wrappers can recursively dispatch the same object and produce complete identity groups', () => {
  let nested = false;
  const payload = { command: 'PC13', data: {} }, meta = { from: 'app', fromShortName: 'app' };
  const original = new Proxy(function () {
    if (!nested) { nested = true; for (const fn of list) fn(payload, meta); }
  }, {});
  const list = Array(6).fill(original), service = { _cmdListeners: new Map([['51', list]]) };
  const p = installInspectorViewListeners(service, 'actual');
  for (const fn of list) fn(payload, meta);
  for (const fn of list) fn(payload, meta);
  const events = p.takeEvents(), groups = groupInspectorListenerEvents(events);
  assert.equal(groups.length, 3); assert.equal(new Set(events.map(e => e.payloadId)).size, 1);
  assert.deepEqual(groups.map(g => g.map(e => e.slot)), Array.from({ length: 3 }, () => [0, 1, 2, 3, 4, 5]));
  const call = groups[1][2], timeOrigin = p.checkpoint().timeOrigin;
  assert.equal(bindInspectorListenerEvent(events, { callbackIndex: 2,
    wrapper: { id: call.id, slot: 2, owner: 'actual', command: 'PC13', timeOrigin },
    sdk: { at: call.at, command: 'PC13', timeOrigin } }, 'actual', timeOrigin).eventId, call.id);
  assert.equal(p.restore().restored, true);
});
