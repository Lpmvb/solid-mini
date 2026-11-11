import test from 'node:test';
import assert from 'node:assert/strict';
import { installInspectorPseudoQueries } from '../inspector-pseudo-queries.mjs';

test('query observation preserves promise, receiver, arguments, values and concurrent completion order', async () => {
  let time = 0; const resolves = [], promises = [], receiver = {}, args = [];
  const viewer = { getPseudoTypes(...values) { assert.equal(this, receiver); args.push(values); const p = new Promise(resolve => resolves.push(resolve)); promises.push(p); time += 2; return p; } };
  const original = Object.getOwnPropertyDescriptor(viewer, 'getPseudoTypes'), probe = installInspectorPseudoQueries(viewer, () => time);
  const a = viewer.getPseudoTypes.call(receiver, 7), b = viewer.getPseudoTypes.call(receiver, 8, 'extra');
  assert.equal(a, promises[0]); assert.equal(b, promises[1]); assert.deepEqual(args, [[7], [8, 'extra']]);
  assert.equal(probe.state().pending, 2); assert.equal(probe.state().peak, 2); assert.throws(() => probe.takeEvents(), /pending/);
  time = 10; resolves[1](['before', 'marker']); await b;
  time = 15; resolves[0](null); await a;
  assert.deepEqual(probe.takeEvents(), [
    { id: 1, start: 0, startOrder: 1, returnedAt: 2, end: 15, endOrder: 4, failed: false, value: null },
    { id: 2, start: 2, startOrder: 2, returnedAt: 4, end: 10, endOrder: 3, failed: false, value: ['before', 'marker'] },
  ]);
  assert.equal(probe.restore().restored, true); assert.deepEqual(Object.getOwnPropertyDescriptor(viewer, 'getPseudoTypes'), original);
});
test('query restoration rejects pending, unarchived, lost ownership and failures', async () => {
  let resolve; const viewer = { getPseudoTypes() { return new Promise(done => { resolve = done; }); } };
  const probe = installInspectorPseudoQueries(viewer), owned = viewer.getPseudoTypes, p = viewer.getPseudoTypes();
  assert.throws(() => probe.restore(), /settled/); resolve([]); await p; assert.throws(() => probe.restore(), /archived/);
  probe.takeEvents(); viewer.getPseudoTypes = () => []; assert.throws(() => probe.restore(), /owned/); viewer.getPseudoTypes = owned; probe.restore();
  const failure = Error('query failed'), bad = { getPseudoTypes() { throw failure; } }, broken = installInspectorPseudoQueries(bad);
  assert.throws(() => bad.getPseudoTypes(), error => error === failure); assert.equal(broken.state().errors, 1);
  assert.equal(broken.takeEvents()[0].failed, true); assert.throws(() => broken.restore(), /settled/);
});
test('query rejection stays on the original promise and inherited methods restore exactly', async () => {
  const failure = Error('async failed'), p = Promise.reject(failure), prototype = { getPseudoTypes() { return p; } };
  const viewer = Object.create(prototype), probe = installInspectorPseudoQueries(viewer);
  assert.equal(viewer.getPseudoTypes(), p); await assert.rejects(p, error => error === failure);
  assert.equal(probe.takeEvents()[0].failed, true); assert.equal(probe.state().errors, 1);
  const good = Object.create({ getPseudoTypes() { return []; } }), other = installInspectorPseudoQueries(good);
  assert.deepEqual(good.getPseudoTypes(), []); other.takeEvents(); other.restore(); assert.equal(Object.hasOwn(good, 'getPseudoTypes'), false);
});
