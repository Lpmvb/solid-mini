// Behaviour of the experimental density-selected batch list. These tests fix the
// contract the public runtime would have to keep: the strategy is picked from batch
// metadata before any row is read, the sparse payload matches a per-row loop, and
// backpressure, reversion, failure repair, structure changes and unmount behave.
import test from 'node:test';
import assert from 'node:assert/strict';
import { flush } from '@solidjs/signals';
import { createBatchList, utf8Bytes } from '../experimental/batch-list.mjs';
import { coupons } from '../shared/workloads.mjs';

const FIELDS = ['type', 'city', 'limit', 'amount', 'valid', 'date'];
// Synthetic coefficients exercise estimator branches. They are not a calibrated
// model of this prototype, the public list API, or the WeChat renderer.
const COSTS = { rowMs: 0.0090, byteMs: 0.000023 };

function apply(data, patch) {
  for (const [key, value] of Object.entries(patch)) {
    if (key === 'listData') { data.listData = value; continue; }
    const match = /^listData\[(\d+)\]\.([A-Za-z_$][\w$]*)$/.exec(key);
    assert.ok(match, `unknown path ${key}`);
    assert.ok(data.listData?.[Number(match[1])], `unresolved row path ${key}`);
    data.listData[Number(match[1])][match[2]] = value;
  }
}

function fixture(count, { delayed = false, fields = FIELDS, options = {} } = {}) {
  const rows = coupons(count);
  const errors = [];
  const host = {
    data: { listData: structuredClone(rows) }, pending: 0, peak: 0, bytes: 0, failNext: false,
    patches: [], callbacks: [], failedCallbacks: [], json: [],
    setData(patch, callback) {
      if (this.failNext) {
        this.failNext = false;
        this.failedCallbacks.push(callback);
        throw new Error('native failure');
      }
      const json = JSON.stringify(patch);
      this.json.push(json);
      this.patches.push(JSON.parse(json));
      this.bytes += Buffer.byteLength(json, 'utf8');
      apply(this.data, JSON.parse(json));
      this.pending++; this.peak = Math.max(this.peak, this.pending);
      let delivered = false;
      const done = () => { if (!delivered) { delivered = true; this.pending--; } callback?.(); };
      if (delayed) this.callbacks.push(done); else done();
    },
  };
  const list = createBatchList(host, { rows, key: 'id', fields }, { report: error => errors.push(error), ...options });
  return { rows, host, list, errors };
}

const edits = (keys, patchOf) => keys.map(key => ({ key, patch: patchOf(key) }));
const count = (total, ratio) => Math.max(1, Math.round(total * ratio));

test('a dense batch sends the whole table without reading a row for paths', () => {
  const n = 1000;
  const f = fixture(n, { options: { costs: COSTS } });
  const touched = count(n, 0.6);
  f.list.batch(edits(Array.from({ length: touched }, (_, i) => i + 1), key => ({ amount: f.rows[key - 1].amount + 1 })));
  flush();
  const stats = f.list.stats();
  assert.deepEqual(stats.strategies, { sparse: 0, whole: 1 });
  assert.equal(stats.sparseFieldReads, 0);
  assert.equal(stats.tableFieldReads, n * 7);
  assert.equal(stats.sparseRowsVisited, 0);
  assert.equal(stats.inputFieldWrites, touched);
  assert.equal(stats.calls, 1);
  assert.equal(f.host.patches.length, 1);
  assert.deepEqual(Object.keys(f.host.patches[0]), ['listData']);
  assert.deepEqual(f.host.data.listData, f.list.rows());
  assert.equal(f.host.data.listData[0].amount, f.rows[0].amount + 1);
  assert.equal(f.host.pending, 0);
  assert.equal(f.host.peak, 1);
});

test('a sparse batch emits exactly the changed paths of the touched rows', () => {
  const f = fixture(1000, { options: { costs: COSTS } });
  const keys = [7, 8, 9, 10, 11, 12, 13, 14, 15, 16];
  f.list.batch(edits(keys, key => ({ amount: f.rows[key - 1].amount + 1 })));
  flush();
  const stats = f.list.stats();
  assert.deepEqual(stats.strategies, { sparse: 1, whole: 0 });
  assert.equal(stats.tableFieldReads, 0);
  assert.equal(stats.sparseFieldReads, keys.length * 7);
  assert.equal(stats.sparseRowsVisited, keys.length);
  assert.equal(stats.tableFieldReads, 0);
  const expected = Object.fromEntries(keys.map(key => [`listData[${key - 1}].amount`, f.rows[key - 1].amount + 1]));
  assert.deepEqual(f.host.patches[0], expected);
  assert.equal(f.host.bytes, Buffer.byteLength(JSON.stringify(expected), 'utf8'));
  assert.deepEqual(f.host.data.listData, f.list.rows());
  assert.equal(f.host.pending, 0);
});

test('the sparse payload does not grow with the list length', () => {
  const small = fixture(1000);
  const big = fixture(5000, { options: { costs: COSTS } });
  for (const f of [small, big]) { f.list.batch([{ key: 1, patch: { amount: 100 } }]); flush(); }
  assert.deepEqual(small.host.patches[0], { 'listData[0].amount': 100 });
  assert.deepEqual(big.host.patches[0], small.host.patches[0]);
  assert.equal(big.host.bytes, small.host.bytes);
  assert.equal(big.list.stats().sparseFieldReads, 7);
  assert.deepEqual(big.host.data.listData, big.list.rows());
});

test('the strategy comes from batch metadata before any row is read', () => {
  let handle;
  const reads = [];
  const decisions = [];
  const f = fixture(1000, { options: { costs: COSTS, decide(info) {
    reads.push(handle.list.stats().sparseFieldReads + handle.list.stats().tableFieldReads);
    decisions.push(info);
    return 'whole';
  } } });
  handle = f;
  f.list.batch(edits(Array.from({ length: 600 }, (_, i) => i + 1), key => ({ amount: f.rows[key - 1].amount + 1 })));
  flush();
  assert.equal(decisions.length, 1);
  assert.deepEqual([decisions[0].rows, decisions[0].touched, decisions[0].fields], [1000, 600, 7]);
  assert.ok(decisions[0].sparseMs > 0 && decisions[0].wholeMs > 0);
  assert.ok(decisions[0].sparseBytes > 0 && decisions[0].wholeBytes > 0);
  assert.deepEqual(reads, [0]);
  assert.deepEqual(f.list.stats().strategies, { sparse: 0, whole: 1 });
  assert.equal(f.list.stats().sparseFieldReads, 0);
  assert.deepEqual(f.host.data.listData, f.list.rows());
});

test('injected costs select both strategies at multiple list sizes', () => {
  const expectations = [
    { n: 100, touched: 1, strategy: 'sparse' }, { n: 100, touched: 10, strategy: 'sparse' },
    { n: 100, touched: 50, strategy: 'whole' }, { n: 100, touched: 100, strategy: 'whole' },
    { n: 1000, touched: 1, strategy: 'sparse' }, { n: 1000, touched: 100, strategy: 'sparse' },
    { n: 1000, touched: 500, strategy: 'whole' }, { n: 1000, touched: 1000, strategy: 'whole' },
    { n: 5000, touched: 1, strategy: 'sparse' }, { n: 5000, touched: 500, strategy: 'sparse' },
    { n: 5000, touched: 2500, strategy: 'whole' }, { n: 5000, touched: 5000, strategy: 'whole' },
  ];
  for (const { n, touched, strategy } of expectations) {
    const f = fixture(n, { options: { costs: COSTS } });
    f.list.batch(edits(Array.from({ length: touched }, (_, i) => i + 1), key => ({ amount: f.rows[key - 1].amount + 1 })));
    flush();
    const stats = f.list.stats();
    assert.deepEqual(stats.strategies, { sparse: strategy === 'sparse' ? 1 : 0, whole: strategy === 'whole' ? 1 : 0 },
      `${n} rows / ${touched} touched`);
    assert.equal(stats.calls, 1);
    assert.equal(f.host.peak, 1);
    assert.equal(f.host.data.listData[0].amount, f.rows[0].amount + 1, `${n} rows / ${touched} touched`);
    assert.deepEqual(f.host.data.listData, f.list.rows(), `${n} rows / ${touched} touched`);
  }
});

test('the cost model depends on the declared schema, not on a fixed density', () => {
  // Same length/density, different schema: exercise the model, not measured winners.
  const wide = fixture(1000, { options: { costs: COSTS } });
  const narrow = fixture(1000, { fields: ['amount'], options: { costs: COSTS } });
  for (const f of [wide, narrow]) {
    f.list.batch(edits(Array.from({ length: 100 }, (_, i) => i + 1), key => ({ amount: f.rows[key - 1].amount + 1 })));
    flush();
    assert.deepEqual(f.host.data.listData, f.list.rows());
  }
  assert.deepEqual(wide.list.stats().strategies, { sparse: 1, whole: 0 });
  assert.deepEqual(narrow.list.stats().strategies, { sparse: 0, whole: 1 });
});

test('backpressure keeps one in-flight request and sends the latest values', () => {
  const f = fixture(1000, { delayed: true });
  f.list.batch([{ key: 1, patch: { amount: 101 } }]); flush();
  f.list.batch([{ key: 2, patch: { amount: 102 } }]); flush();
  f.list.batch([{ key: 3, patch: { amount: 103 } }]); flush();
  assert.equal(f.host.patches.length, 1);
  assert.equal(f.host.pending, 1);
  assert.equal(f.host.peak, 1);
  f.host.callbacks.shift()();
  assert.equal(f.host.patches.length, 2);
  assert.deepEqual(f.host.patches[1], { 'listData[1].amount': 102, 'listData[2].amount': 103 });
  assert.equal(f.host.peak, 1);
  f.host.callbacks.shift()();
  assert.equal(f.host.pending, 0);
  assert.deepEqual(f.host.data.listData, f.list.rows());
});

test('a reversion during an in-flight request is still sent', () => {
  const f = fixture(1000, { delayed: true });
  const original = f.rows[0].amount;
  f.list.batch([{ key: 1, patch: { amount: original + 1000 } }]); flush();
  f.list.batch([{ key: 1, patch: { amount: original + 2000 } }]); flush();
  f.list.batch([{ key: 1, patch: { amount: original } }, { key: 2, patch: { valid: false } }]); flush();
  assert.equal(f.host.patches.length, 1);
  f.host.callbacks.shift()();
  // The in-flight request sent original + 1000, so returning to the old value is a change.
  assert.deepEqual(f.host.patches[1], { 'listData[0].amount': original, 'listData[1].valid': false });
  f.host.callbacks.shift()();
  assert.deepEqual(f.host.data.listData, f.list.rows());
  // With nothing in flight, a batch that only restates the acknowledged value sends nothing.
  const calls = f.host.patches.length;
  f.list.batch([{ key: 1, patch: { amount: original } }]); flush();
  assert.equal(f.host.patches.length, calls);
  assert.equal(f.list.stats().sparseFieldReads, 7 * 4);
});

test('a failed native submit is repaired by a whole-table resend', () => {
  const f = fixture(1000);
  f.host.failNext = true;
  f.list.batch([{ key: 1, patch: { amount: 101 } }]); flush();
  assert.equal(f.errors.length, 1);
  assert.equal(f.host.patches.length, 0);
  assert.equal(f.list.stats().failedSubmissions, 1);
  assert.deepEqual(f.list.stats().strategies, { sparse: 1, whole: 0 });
  f.list.batch([{ key: 2, patch: { amount: 102 } }]); flush();
  const stats = f.list.stats();
  assert.equal(stats.repairs, 1);
  assert.deepEqual(stats.strategies, { sparse: 1, whole: 1 });
  assert.deepEqual(Object.keys(f.host.patches[0]), ['listData']);
  assert.equal(f.host.data.listData[0].amount, 101);
  assert.equal(f.host.data.listData[1].amount, 102);
  assert.deepEqual(f.host.data.listData, f.list.rows());
});

test('structure changes resend the whole table with the new indices', () => {
  const f = fixture(10);
  f.list.append(...coupons(3, false, 10));
  flush();
  assert.deepEqual(Object.keys(f.host.patches.at(-1)), ['listData']);
  assert.deepEqual(f.host.data.listData, f.list.rows());
  const removed = f.list.rows()[0];
  assert.equal(f.list.remove(removed.id), true);
  flush();
  assert.deepEqual(f.host.data.listData, f.list.rows());
  // The old index 1 row moved to index 0 and is part of the resent payload.
  assert.equal(f.host.data.listData[0].id, f.list.rows()[0].id);
  assert.notEqual(f.host.data.listData[0].id, removed.id);
  assert.equal(f.list.remove(-1), false);
  f.list.replace([...f.list.rows()].reverse());
  flush();
  assert.deepEqual(f.host.data.listData, f.list.rows());
  // Every structure send above fell back to the table without consulting the rule.
  assert.equal(f.list.stats().decisions.length, 0);
  f.list.batch([{ key: f.list.rows()[0].id, patch: { valid: false } }]);
  flush();
  assert.deepEqual(f.host.data.listData, f.list.rows());
  assert.equal(f.list.stats().decisions.length, 1);
  assert.deepEqual(f.list.stats().strategies, { sparse: 1, whole: 3 });
});

test('a batch is validated as a whole before the list or host changes', () => {
  const f = fixture(10);
  const before = structuredClone(f.host.data);
  assert.throws(() => f.list.batch([{ key: 999, patch: { amount: 1 } }]), /Unknown list key/);
  assert.throws(() => f.list.batch([{ key: 1, patch: { nope: 1 } }]), /cannot write/);
  assert.throws(() => f.list.batch([{ key: 1, patch: { amount: Infinity } }]), /JSON scalar/);
  assert.throws(() => f.list.batch([{ key: 1, patch: { amount: NaN } }]), /JSON scalar/);
  assert.throws(() => f.list.batch([{ key: 1, patch: { id: 99 } }]), /cannot change its key/);
  assert.throws(() => f.list.batch([{ key: 1, patch: { amount: 1 } }, { key: 2, patch: { amount: null, valid: {} } }]),
    /JSON scalar/);
  assert.throws(() => f.list.update(999, { amount: 1 }), /Unknown list key/);
  assert.throws(() => f.list.replace([{ ...f.rows[0] }, { ...f.rows[1], id: f.rows[0].id }]), /Duplicate list key/);
  flush();
  assert.equal(f.host.patches.length, 0);
  assert.deepEqual(f.host.data, before);
  assert.deepEqual(f.list.rows(), f.rows);
});

test('a batch composes functional patches and leaves no-op fields out', () => {
  const f = fixture(1000);
  const original = f.rows[0].amount;
  f.list.batch([{ key: 1, patch: row => ({ amount: row.amount + 1 }) }, { key: 1, patch: row => ({ amount: row.amount + 1 }) }]);
  f.list.batch([{ key: 2, patch: row => ({ amount: row.amount }) }]);
  flush();
  assert.deepEqual(f.host.patches, [{ 'listData[0].amount': original + 2 }]);
  assert.equal(f.host.data.listData[0].amount, original + 2);
  // The untouched row is still read to prove it needs no patch, but sends nothing.
  assert.equal(f.list.stats().sparseFieldReads, 14);
  assert.deepEqual(f.host.data.listData, f.list.rows());
});

test('dispose drops queued work and ignores late callbacks', () => {
  const queued = fixture(10);
  queued.list.batch([{ key: 1, patch: { amount: 101 } }]);
  queued.list.dispose();
  flush();
  assert.equal(queued.host.patches.length, 0);
  assert.throws(() => queued.list.rows(), /disposed/);
  queued.list.batch([{ key: 1, patch: { amount: 102 } }]);
  queued.list.replace(coupons(3));
  queued.list.append(...coupons(2));
  assert.equal(queued.list.remove(1), false);
  flush();
  assert.equal(queued.host.patches.length, 0);
  const live = fixture(10, { delayed: true });
  live.list.batch([{ key: 1, patch: { amount: 101 } }]); flush();
  live.list.batch([{ key: 2, patch: { amount: 102 } }]); flush();
  live.list.dispose();
  live.host.callbacks.shift()();
  assert.equal(live.host.patches.length, 1);
  assert.equal(live.host.pending, 0);
});

test('without explicitly injected costs even a dense batch stays sparse', () => {
  const f = fixture(1000);
  f.list.batch(f.rows.map(row => ({ key: row.id, patch: { amount: row.amount + 1 } })));
  flush();
  assert.deepEqual(f.list.stats().strategies, { sparse: 1, whole: 0 });
  assert.equal(f.list.stats().sparseRowsVisited, 1000);
  assert.equal(f.list.stats().decisions[0].sparseMs, null);
  assert.deepEqual(f.host.data.listData, f.list.rows());
});

test('cached whole bytes track current scalar sizes, Unicode and empty structure', () => {
  const f = fixture(10, { options: { decide: () => 'whole' } });
  for (const city of ['a', '中文😀', 'long'.repeat(1000), 'quote"\n\\', '\ud800', null, true, 0]) {
    f.list.update(1, { city });
    flush();
    const stats = f.list.stats();
    assert.equal(stats.decisions.at(-1).wholeBytes, Buffer.byteLength(JSON.stringify(f.host.patches.at(-1))));
    assert.deepEqual(f.host.data.listData, f.list.rows());
  }
  f.list.replace([]);
  flush();
  assert.deepEqual(f.host.patches.at(-1), { listData: [] });
  assert.equal(utf8Bytes(JSON.stringify(f.host.patches.at(-1))), Buffer.byteLength(JSON.stringify(f.host.patches.at(-1))));
  for (const text of ['a', '中文😀', '\ud800']) assert.equal(utf8Bytes(text), Buffer.byteLength(text));
});

test('whole then sparse reversions acknowledge sent snapshots only', () => {
  let strategy = 'whole';
  const f = fixture(10, { delayed: true, options: { decide: () => strategy } });
  const original = f.rows[0].amount;
  f.list.update(1, { amount: original + 1 }); flush();
  strategy = 'sparse';
  f.list.update(1, { amount: original }); flush();
  f.host.callbacks.shift()();
  assert.deepEqual(f.host.patches[1], { 'listData[0].amount': original });
  strategy = 'whole';
  f.list.update(2, { city: 'changed' }); flush();
  f.host.callbacks.shift()();
  assert.deepEqual(Object.keys(f.host.patches[2]), ['listData']);
  f.host.callbacks.shift()();
  assert.deepEqual(f.host.data.listData, f.list.rows());
  assert.equal(f.host.peak, 1);
});

test('structure changes during an old child request discard pending child paths', () => {
  const f = fixture(10, { delayed: true });
  f.list.update(1, { amount: 123 }); flush();
  f.list.replace(f.list.rows().reverse());
  f.list.update(1, { amount: 456 }); flush();
  assert.equal(f.host.patches.length, 1);
  f.host.callbacks.shift()();
  assert.deepEqual(Object.keys(f.host.patches[1]), ['listData']);
  assert.equal(f.host.data.listData.at(-1).amount, 456);
  f.list.remove(2);
  f.list.append(...coupons(1, false, 10)); flush();
  f.host.callbacks.shift()();
  assert.deepEqual(Object.keys(f.host.patches[2]), ['listData']);
  f.host.callbacks.shift()();
  assert.deepEqual(f.host.data.listData, f.list.rows());
  assert.equal(f.host.peak, 1);
});

test('duplicate and failed callbacks cannot release a newer request', () => {
  const f = fixture(10, { delayed: true });
  f.host.failNext = true;
  f.list.update(1, { amount: 101 }); flush();
  f.list.update(1, { amount: 102 }); flush();
  f.list.update(1, { amount: 103 }); flush();
  f.host.failedCallbacks[0]();
  assert.equal(f.host.patches.length, 1);
  const first = f.host.callbacks.shift();
  first();
  assert.equal(f.host.patches.length, 2);
  f.list.update(1, { amount: 104 }); flush();
  first(); f.host.failedCallbacks[0]();
  assert.equal(f.host.patches.length, 2);
  assert.equal(f.host.pending, 1);
  f.host.callbacks.shift()();
  assert.equal(f.host.patches.length, 3);
  f.host.callbacks.shift()();
  assert.deepEqual(f.host.data.listData, f.list.rows());
  assert.equal(f.host.peak, 1);
});

test('a throw after native mutation is repaired and callback cannot confirm it', () => {
  const f = fixture(10, { delayed: true });
  const originalSet = f.host.setData;
  let failedCallback;
  f.host.setData = function(patch, callback) {
    apply(this.data, JSON.parse(JSON.stringify(patch)));
    failedCallback = callback;
    throw new Error('native changed data then threw');
  };
  f.list.update(1, { amount: 101 }); flush();
  assert.equal(f.host.data.listData[0].amount, 101);
  f.host.setData = originalSet;
  f.list.update(1, { amount: f.rows[0].amount }); flush();
  failedCallback();
  assert.equal(f.host.pending, 1);
  assert.deepEqual(Object.keys(f.host.patches[0]), ['listData']);
  f.host.callbacks.shift()();
  assert.deepEqual(f.host.data.listData, f.list.rows());
});

test('early native callback waits for the already scheduled batch settle boundary', () => {
  const f = fixture(10, { delayed: true });
  f.list.update(1, { amount: 101 }); flush();
  f.list.update(1, { amount: 102 });
  f.host.callbacks.shift()();
  assert.equal(f.host.patches.length, 1);
  f.list.update(1, { amount: 103 });
  flush();
  assert.deepEqual(f.host.patches[1], { 'listData[0].amount': 103 });
  f.host.callbacks.shift()();
  assert.deepEqual(f.host.data.listData, f.list.rows());
});

test('invalid scalar declarations, models and coefficients are rejected', () => {
  const host = { setData() {} };
  const declaration = { rows: coupons(2), key: 'id', fields: FIELDS };
  for (const row of [new Date(), undefined, [1], Object.create({ id: 1 })]) {
    assert.throws(() => createBatchList(host, { ...declaration, rows: [row] }), /plain objects/);
  }
  assert.throws(() => createBatchList(host, { ...declaration, rows: new Array(2) }), /plain objects/);
  assert.throws(() => createBatchList(host, { ...declaration, fields: new Array(2) }), /Invalid list field/);
  for (const costs of [{ rowMs: -1, byteMs: 1 }, { rowMs: NaN, byteMs: 1 }, { rowMs: 1, byteMs: Infinity }, {}]) {
    assert.throws(() => createBatchList(host, declaration, { costs }), /finite nonnegative/);
  }
});
