import test from 'node:test';
import assert from 'node:assert/strict';
import { createRoot, createStore, flush } from '@solidjs/signals';
import { createRecordProjection } from '../experimental/record-projection.mjs';

function fixture(count = 2, delayed = false) {
  let state; let set; let disposeModel;
  const seed = { rows: Array.from({ length: count }, (_, i) => ({ id: i, amount: 0, label: '券' })), flag: false };
  createRoot(dispose => { disposeModel = dispose; [state, set] = createStore(seed); });
  const patches = []; const callbacks = []; const failedCallbacks = []; const errors = [];
  let fail = false;
  const host = { data: structuredClone(seed), setData(patch, done) {
    if (fail) { fail = false; failedCallbacks.push(done); throw new Error('native failure'); }
    const copy = JSON.parse(JSON.stringify(patch)); patches.push(copy);
    for (const [key, value] of Object.entries(copy)) {
      const path = /^rows\[(\d+)\]\.(id|amount|label)$/.exec(key);
      if (path) this.data.rows[Number(path[1])][path[2]] = value;
      else { assert.equal(key, 'flag'); this.data.flag = value; }
    }
    if (delayed) callbacks.push(done); else done?.();
  } };
  const projection = createRecordProjection(host, { rows: state.rows }, { flag: () => state.flag }, ['id', 'amount', 'label'], e => errors.push(e));
  flush(); assert.equal(patches.length, 0);
  return { state, set, host, projection, patches, callbacks, failedCallbacks, errors,
    failNext() { fail = true; }, dispose() { projection.dispose(); disposeModel(); } };
}

test('one edit reads only its record regardless of fixed list size', () => {
  const f = fixture(5000); const before = f.projection.stats();
  f.set(d => { d.rows[4321].amount = 7; }); flush();
  const after = f.projection.stats();
  assert.equal(after.recordComputes - before.recordComputes, 1);
  assert.equal(after.leafReads - before.leafReads, 3);
  assert.deepEqual(f.patches, [{ 'rows[4321].amount': 7 }]);
  assert.equal(f.host.data.rows[4321].amount, 7); f.dispose();
});

test('one flush coalesces fields and composes repeated writes', () => {
  const f = fixture();
  for (let i = 0; i < 20; i++) f.set(d => { d.rows[0].amount++; });
  f.set(d => { d.rows[1].label = '新券'; d.flag = true; }); flush();
  assert.equal(f.patches.length, 1);
  assert.deepEqual(f.patches[0], { 'rows[0].amount': 20, 'rows[1].label': '新券', flag: true }); f.dispose();
});

test('in-flight backpressure retains latest values and reversions', () => {
  const f = fixture(2, true);
  f.set(d => { d.rows[0].amount = 1; }); flush();
  f.set(d => { d.rows[0].amount = 2; }); flush();
  f.set(d => { d.rows[0].amount = 0; d.flag = true; }); flush();
  assert.equal(f.patches.length, 1);
  f.callbacks.shift()();
  assert.deepEqual(f.patches[1], { 'rows[0].amount': 0, flag: true });
  f.set(d => { d.rows[0].amount = 3; }); flush();
  f.set(d => { d.rows[0].amount = 0; }); flush();
  f.callbacks.shift()(); assert.equal(f.patches.length, 2); f.dispose();
});

test('failed native submission retains other fields for next update', () => {
  const f = fixture(); f.failNext();
  f.set(d => { d.rows[0].amount = 1; d.flag = true; }); flush();
  assert.equal(f.errors.length, 1); assert.equal(f.patches.length, 0);
  f.set(d => { d.rows[0].amount = 2; }); flush();
  assert.deepEqual(f.patches, [{ 'rows[0].amount': 2, flag: true }]); f.dispose();
});

test('callback from a throwing request cannot confirm a later request', () => {
  const f = fixture(2, true); f.failNext();
  f.set(d => { d.rows[0].amount = 1; }); flush();
  f.set(d => { d.rows[0].amount = 2; }); flush();
  f.set(d => { d.rows[0].amount = 3; }); flush();
  f.failedCallbacks[0](); assert.equal(f.patches.length, 1);
  f.callbacks.shift()(); assert.deepEqual(f.patches[1], { 'rows[0].amount': 3 });
  f.failedCallbacks[0](); assert.equal(f.patches.length, 2);
  f.callbacks.shift()(); f.dispose();
});

test('duplicate callback cannot release a subsequent request', () => {
  const f = fixture(2, true);
  f.set(d => { d.rows[0].amount = 1; }); flush();
  const first = f.callbacks.shift();
  f.set(d => { d.rows[0].amount = 2; }); flush(); first();
  f.set(d => { d.rows[0].amount = 3; }); flush(); first();
  assert.equal(f.patches.length, 2);
  f.callbacks.shift()(); assert.deepEqual(f.patches[2], { 'rows[0].amount': 3 });
  f.callbacks.shift()(); f.dispose();
});

test('invalid fields report errors without blocking another record and can recover', () => {
  const f = fixture();
  f.set(d => { d.rows[0].amount = Infinity; d.rows[1].amount = 9; }); flush();
  assert.equal(f.errors.length, 1); assert.deepEqual(f.patches, [{ 'rows[1].amount': 9 }]);
  f.set(d => { d.rows[0].amount = 4; }); flush();
  assert.deepEqual(f.patches[1], { 'rows[0].amount': 4 }); f.dispose();
});

test('dispose drops queued work and ignores a late native callback', () => {
  const queued = fixture(); queued.set(d => { d.rows[0].amount = 1; }); queued.dispose(); flush();
  assert.equal(queued.patches.length, 0);
  const f = fixture(2, true);
  f.set(d => { d.rows[0].amount = 1; }); flush();
  f.set(d => { d.rows[0].amount = 2; }); flush(); f.dispose();
  f.callbacks.shift()(); assert.equal(f.patches.length, 1);
});
