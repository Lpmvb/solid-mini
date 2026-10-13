// Behaviour of the experimental column list. These tests fix the contract the public
// runtime would have to keep if metadata rows and hot columns are ever split: the model
// owns keys, positions and cross-column consistency, the strategy comes from declared
// writes before any row is read, and backpressure, reversion, failure repair, structure
// changes and disposal follow the same rules as the other bindings.
import test from 'node:test';
import assert from 'node:assert/strict';
import { columnModule } from '../shared/column-module.mjs';
import { coupons } from '../shared/workloads.mjs';
const { createColumnList, createBridge, createRoot, flush } = await columnModule();

const COLUMNS = ['amount'];
const METADATA = ['type', 'city', 'limit', 'valid', 'date'];
// Synthetic coefficients exercise both estimator branches. They are not calibrated
// against the public list API, WeChat rendering or any device.
const COSTS = { rowMs: 0.0090, scanMs: 0.00006, byteMs: 0.000023 };

function apply(data, patch) {
  for (const [path, value] of Object.entries(patch)) {
    const nested = /^([A-Za-z_$][\w$]*)\[(\d+)\](?:\.([A-Za-z_$][\w$]*))?$/.exec(path);
    if (nested) {
      const [, property, index, field] = nested;
      assert.ok(data[property], `unresolved path ${path}`);
      if (field) data[property][Number(index)][field] = value;
      else data[property][Number(index)] = value;
      continue;
    }
    assert.match(path, /^[A-Za-z_$][\w$]*$/, `unknown path ${path}`);
    data[path] = value;
  }
}

// Rebuild business rows from the split view; verification never trusts the model.
function canonical(host) {
  return host.data.listData.map((meta, index) => ({ ...meta, amount: host.data.listDataAmount[index] }));
}

function fixture(count, { delayed = false, options = {} } = {}) {
  const rows = coupons(count);
  const errors = [];
  const host = {
    data: {}, pending: 0, peak: 0, bytes: 0, failNext: false,
    patches: [], callbacks: [], json: [],
    setData(patch, callback) {
      if (this.failNext) {
        this.failNext = false;
        throw new Error('native failure');
      }
      const json = JSON.stringify(patch);
      this.json.push(json);
      this.patches.push(JSON.parse(json));
      this.bytes += Buffer.byteLength(json, 'utf8');
      apply(this.data, JSON.parse(json));
      this.pending++;
      this.peak = Math.max(this.peak, this.pending);
      let delivered = false;
      const done = () => { if (!delivered) { delivered = true; this.pending--; } callback?.(); };
      if (delayed) this.callbacks.push(done); else done();
    },
  };
  const list = createColumnList(host, { rows, key: 'id', columns: COLUMNS, metadata: METADATA },
    { report: error => errors.push(error), ...options });
  return { rows, host, list, errors };
}

const edits = (keys, patchOf) => keys.map(key => ({ key, patch: patchOf(key) }));

// Delivery is immediate unless the fixture is delayed, so settling the first view is a
// no-op there; a delayed fixture needs its installation callback released explicitly.
function installed(f) { flush(); while (f.host.callbacks.length) f.host.callbacks.shift()(); }

test('installation sends metadata rows plus columns and acknowledges one split view', () => {
  const f = fixture(1000);
  installed(f);
  assert.equal(f.host.patches.length, 1);
  assert.deepEqual(Object.keys(f.host.patches[0]), ['listData', 'listDataAmount']);
  assert.equal(f.host.data.listData.length, 1000);
  assert.equal('amount' in f.host.data.listData[0], false, 'Hot fields must not stay in row metadata');
  assert.deepEqual(Object.keys(f.host.data.listData[0]).sort(), ['city', 'date', 'id', 'limit', 'type', 'valid']);
  assert.equal(f.host.data.listDataAmount.length, 1000);
  assert.deepEqual(canonical(f.host), f.rows);
  assert.deepEqual(f.list.rows(), f.rows);
  assert.equal(f.list.values('amount').length, 1000);
  assert.equal(f.host.pending, 0);
  assert.equal(f.host.peak, 1);
  const stats = f.list.stats();
  assert.equal(stats.installs, 1);
  assert.equal(stats.calls, 0, 'Installation is setup and must not count as update work');
  assert.deepEqual(stats.strategies, { sparse: 0, columns: 0, whole: 0 });
});

test('a single hot change sends one column slot and no row object', () => {
  const f = fixture(1000);
  installed(f);
  f.host.patches = []; f.host.bytes = 0;
  f.list.update(4, { amount: 99 });
  flush();
  const expected = { 'listDataAmount[3]': 99 };
  assert.deepEqual(f.host.patches[0], expected);
  assert.equal(f.host.bytes, Buffer.byteLength(JSON.stringify(expected), 'utf8'));
  assert.deepEqual(canonical(f.host), f.list.rows());
  const stats = f.list.stats();
  assert.deepEqual(stats.strategies, { sparse: 1, columns: 0, whole: 0 });
  assert.equal(stats.sparseColumnReads, 1);
  assert.equal(stats.sparseFieldReads, 0, 'A hot write must not read row metadata');
  assert.equal(stats.sparseRowsVisited, 1);
});

test('a metadata change patches the row object and leaves columns alone', () => {
  const f = fixture(1000);
  installed(f);
  f.host.patches = []; f.host.bytes = 0;
  f.list.update(4, { city: '杭州' });
  flush();
  assert.deepEqual(f.host.patches[0], { 'listData[3].city': '杭州' });
  assert.deepEqual(canonical(f.host), f.list.rows());
  const stats = f.list.stats();
  assert.equal(stats.sparseFieldReads, 1);
  assert.equal(stats.sparseColumnReads, 0, 'A metadata write must not read column slots');
});

test('the sparse payload does not grow with the list length', () => {
  const small = fixture(100);
  const big = fixture(5000);
  for (const f of [small, big]) { installed(f); f.host.patches = []; f.host.bytes = 0; f.list.update(1, { amount: 100 }); flush(); }
  assert.deepEqual(small.host.patches[0], { 'listDataAmount[0]': 100 });
  assert.deepEqual(big.host.patches[0], small.host.patches[0]);
  assert.equal(big.host.bytes, small.host.bytes);
  assert.deepEqual(canonical(big.host), big.list.rows());
});

test('the strategy comes from declared writes before any row is read', () => {
  let handle;
  const reads = [];
  const decisions = [];
  const f = fixture(1000, { options: { costs: COSTS, decide(info) {
    reads.push(handle.list.stats().sparseColumnReads + handle.list.stats().sparseFieldReads
      + handle.list.stats().columnFieldReads + handle.list.stats().tableFieldReads);
    decisions.push(info);
    return 'columns';
  } } });
  handle = f;
  installed(f);
  f.host.patches = [];
  f.list.batch(edits(Array.from({ length: 600 }, (_, i) => i + 1), key => ({ amount: f.rows[key - 1].amount + 1 })));
  flush();
  assert.equal(decisions.length, 1);
  assert.deepEqual([decisions[0].rows, decisions[0].touched, decisions[0].changedColumns, decisions[0].changedMetadata],
    [1000, 600, 1, 0]);
  assert.ok(decisions[0].sparseMs > 0 && decisions[0].columnMs > 0 && decisions[0].wholeMs > 0);
  assert.ok(decisions[0].sparseBytes > 0 && decisions[0].columnBytes > 0 && decisions[0].wholeBytes > 0);
  assert.deepEqual(reads, [0], 'No row or column may be read before the decision');
  assert.deepEqual(f.list.stats().strategies, { sparse: 0, columns: 1, whole: 0 });
  assert.deepEqual(canonical(f.host), f.list.rows());
});

test('a column payload replaces only the changed columns', () => {
  const f = fixture(1000, { options: { strategy: 'columns' } });
  installed(f);
  f.host.patches = [];
  f.list.batch([{ key: 1, patch: { amount: 101 } }]);
  flush();
  assert.deepEqual(Object.keys(f.host.patches[0]), ['listDataAmount']);
  assert.equal(f.host.patches[0].listDataAmount.length, 1000);
  assert.equal(f.host.patches[0].listDataAmount[0], 101);
  assert.deepEqual(canonical(f.host), f.list.rows());
  assert.equal(f.list.stats().columnFieldReads, 1000);
  assert.equal(f.list.stats().sparseColumnReads, 0);
  assert.equal(f.list.stats().bytes, Buffer.byteLength(JSON.stringify(f.host.patches[0]), 'utf8'));
});

test('a forced column payload still patches metadata fields sparsely', () => {
  const f = fixture(1000, { options: { strategy: 'columns' } });
  installed(f);
  f.host.patches = [];
  f.list.batch([{ key: 1, patch: { amount: 101, city: '杭州' } }, { key: 2, patch: { city: '成都' } }]);
  flush();
  assert.deepEqual(Object.keys(f.host.patches[0]).sort(), ['listDataAmount', 'listData[0].city', 'listData[1].city'].sort());
  assert.deepEqual(canonical(f.host), f.list.rows());
});

test('costs select sparse or column payloads without a fixed density', () => {
  const dense = fixture(1000, { options: { costs: COSTS } });
  installed(dense);
  dense.host.patches = [];
  dense.list.batch(edits(Array.from({ length: 1000 }, (_, i) => i + 1), key => ({ amount: dense.rows[key - 1].amount + 1 })));
  flush();
  assert.deepEqual(Object.keys(dense.host.patches[0]), ['listDataAmount'], 'A full-column change should not build paths');
  assert.deepEqual(canonical(dense.host), dense.list.rows());

  const sparse = fixture(1000, { options: { costs: COSTS } });
  installed(sparse);
  sparse.host.patches = [];
  sparse.list.batch([{ key: 1, patch: { amount: 1 } }]);
  flush();
  assert.deepEqual(Object.keys(sparse.host.patches[0]), ['listDataAmount[0]']);
  assert.ok(dense.list.stats().decisions[0].columnMs < dense.list.stats().decisions[0].wholeMs);
  assert.ok(sparse.list.stats().decisions[0].sparseMs < sparse.list.stats().decisions[0].columnMs);
});

test('backpressure keeps one request in flight and sends the latest values', () => {
  const f = fixture(1000, { delayed: true });
  installed(f);
  const calls = f.host.patches.length;
  f.list.update(1, { amount: 101 }); flush();
  f.list.update(2, { amount: 102 }); flush();
  f.list.update(3, { amount: 103 }); flush();
  assert.equal(f.host.patches.length, calls + 1);
  assert.equal(f.host.pending, 1);
  assert.equal(f.host.peak, 1);
  f.host.callbacks.shift()();
  assert.equal(f.host.patches.length, calls + 2);
  assert.deepEqual(f.host.patches.at(-1), { 'listDataAmount[1]': 102, 'listDataAmount[2]': 103 });
  assert.equal(f.host.peak, 1);
  f.host.callbacks.shift()();
  assert.equal(f.host.pending, 0);
  assert.deepEqual(canonical(f.host), f.list.rows());
});

test('a reversion during an in-flight request is still sent once', () => {
  const f = fixture(1000, { delayed: true });
  installed(f);
  const original = f.rows[0].amount;
  f.list.update(1, { amount: original + 1000 }); flush();
  f.list.update(1, { amount: original + 2000 }); flush();
  f.list.update(1, { amount: original }); flush();
  f.list.update(2, { city: '杭州' }); flush();
  assert.equal(f.host.pending, 1);
  f.host.callbacks.shift()();
  // The in-flight payload carried the old value, so returning to it is a real change.
  assert.deepEqual(f.host.patches.at(-1), { 'listDataAmount[0]': original, 'listData[1].city': '杭州' });
  f.host.callbacks.shift()();
  assert.deepEqual(canonical(f.host), f.list.rows());
  // Restating an acknowledged value with nothing in flight sends nothing at all.
  const calls = f.host.patches.length;
  f.list.update(1, { amount: original }); flush();
  assert.equal(f.host.patches.length, calls);
});

test('a failed native submit is repaired by one whole resend', () => {
  const f = fixture(1000);
  installed(f);
  const calls = f.host.patches.length;
  f.host.failNext = true;
  f.list.update(1, { amount: 101 }); flush();
  assert.equal(f.errors.length, 1);
  assert.equal(f.host.patches.length, calls);
  assert.equal(f.list.stats().failedSubmissions, 1);
  f.list.update(2, { amount: 102 }); flush();
  const stats = f.list.stats();
  assert.equal(stats.repairs, 1);
  assert.deepEqual(Object.keys(f.host.patches.at(-1)), ['listData', 'listDataAmount']);
  assert.deepEqual(canonical(f.host), f.list.rows());
});

test('structure changes resend the whole view with the new indices', () => {
  const f = fixture(10);
  installed(f);
  const structural = () => assert.deepEqual(Object.keys(f.host.patches.at(-1)), ['listData', 'listDataAmount']);
  f.list.append(...coupons(3, false, 10));
  flush();
  structural();
  assert.deepEqual(canonical(f.host), f.list.rows());
  const removed = f.list.rows()[0];
  assert.equal(f.list.remove(removed.id), true);
  flush();
  structural();
  assert.deepEqual(canonical(f.host), f.list.rows());
  assert.notEqual(f.host.data.listData[0].id, removed.id);
  assert.equal(f.list.remove(-1), false);
  f.list.replace([...f.list.rows()].reverse());
  flush();
  structural();
  assert.deepEqual(canonical(f.host), f.list.rows());
  f.list.clear();
  flush();
  structural();
  assert.deepEqual(canonical(f.host), []);
  assert.deepEqual(f.list.keys(), []);
  // No structure send consults the strategy rule.
  assert.equal(f.list.stats().decisions.length, 0);
});

test('a move reorders keys, metadata and columns together', () => {
  const f = fixture(5);
  installed(f);
  const before = f.list.rows();
  assert.equal(f.list.move(before[4].id, 0), true);
  flush();
  assert.deepEqual(f.list.keys(), [before[4].id, before[0].id, before[1].id, before[2].id, before[3].id]);
  assert.deepEqual(canonical(f.host), f.list.rows());
  assert.deepEqual(f.host.data.listData.map(row => row.id), f.list.keys());
  assert.deepEqual(f.host.data.listDataAmount, f.list.values('amount'));
  assert.equal(f.list.move(before[4].id, 0), true, 'A move to the current index is a no-op');
  assert.throws(() => f.list.move(before[4].id, 99), /out of range/);
  assert.equal(f.list.move(-1, 0), false);
});

test('late and duplicate callbacks cannot confirm newer values', () => {
  const f = fixture(1000, { delayed: true });
  installed(f);
  f.host.patches = []; f.host.callbacks = [];
  f.list.update(1, { amount: 500 }); flush();
  f.list.update(1, { amount: 700 }); flush();
  assert.equal(f.host.patches.length, 1);
  assert.deepEqual(f.host.patches[0], { 'listDataAmount[0]': 500 });
  const first = f.host.callbacks.shift();
  first();
  assert.deepEqual(f.host.patches.at(-1), { 'listDataAmount[0]': 700 }, 'The second value is still unacknowledged');
  // Replaying the settled callback must not acknowledge anything or submit again.
  const calls = f.host.patches.length;
  first();
  assert.equal(f.host.patches.length, calls);
  assert.equal(f.list.stats().calls, 2);
  f.host.callbacks.shift()();
  assert.equal(f.host.pending, 0);
  assert.deepEqual(canonical(f.host), f.list.rows());
});

test('writes and rows are validated before the model or host changes', () => {
  const f = fixture(10);
  installed(f);
  const before = structuredClone(f.host.data);
  const calls = f.host.patches.length;
  assert.throws(() => f.list.update(999, { amount: 1 }), /Unknown list key/);
  assert.throws(() => f.list.update(1, { nope: 1 }), /cannot write/);
  assert.throws(() => f.list.update(1, { amount: Infinity }), /JSON values/);
  assert.throws(() => f.list.update(1, { city: () => {} }), /JSON values/);
  assert.throws(() => f.list.update(1, { id: 99 }), /cannot change its key/);
  assert.throws(() => f.list.batch([{ key: 1, patch: { amount: 1 } }, { key: 2, patch: { amount: new Date() } }]), /plain objects/);
  assert.throws(() => f.list.batch([{ key: 1 }]), /must be an object|Column patch/);
  assert.throws(() => f.list.replace([{ ...f.rows[0] }, { ...f.rows[1], id: f.rows[0].id }]), /Duplicate list key/);
  assert.throws(() => f.list.replace([{ ...f.rows[0], extra: 1 }]), /cannot hold field/);
  assert.throws(() => f.list.replace([{ ...f.rows[0], amount: null }, 'row']), /plain objects/);
  assert.throws(() => f.list.append({ ...f.rows[0], id: 'x', city: Symbol() }), /JSON values/);
  assert.throws(() => f.list.values('nope'), /Unknown column/);
  flush();
  assert.equal(f.host.patches.length, calls);
  assert.deepEqual(f.host.data, before);
  assert.deepEqual(f.list.rows(), f.rows);
});

test('a functional patch sees this batch earlier writes but an isolated row', () => {
  const f = fixture(10);
  installed(f);
  f.list.batch([
    { key: 1, patch: row => ({ amount: row.amount + 5, city: '杭州' }) },
    { key: 1, patch: row => ({ amount: row.amount + 5 }) },
  ]);
  flush();
  assert.equal(f.list.rows()[0].amount, f.rows[0].amount + 10);
  assert.equal(f.list.rows()[0].city, '杭州');
  assert.deepEqual(canonical(f.host), f.list.rows());
});

test('a disposed list stops submitting and ignores later callbacks', () => {
  const f = fixture(1000, { delayed: true });
  flush();
  const pending = f.host.callbacks.shift();
  f.list.update(1, { amount: 101 }); flush();
  assert.equal(f.host.pending, 1);
  f.list.dispose();
  pending();
  assert.equal(f.host.pending, 0);
  const calls = f.host.patches.length;
  f.list.update(2, { amount: 102 }); flush();
  assert.equal(f.host.patches.length, calls);
  assert.throws(() => f.list.rows(), /disposed/);
  assert.throws(() => f.list.values('amount'), /disposed/);
  f.list.dispose();
});

test('invalid declarations are refused instead of silently creating a split view', () => {
  const host = { setData() {} };
  const rows = coupons(2);
  assert.throws(() => createColumnList(host, { rows, columns: [] }), /declared columns/);
  assert.throws(() => createColumnList(host, { rows, columns: ['amount'], metadata: ['amount'] }), /cannot be both/);
  assert.throws(() => createColumnList(host, { rows, columns: ['id'] }), /cannot be both/);
  assert.throws(() => createColumnList(host, { rows, columns: ['bad-name'] }), /Invalid binding name/);
  assert.throws(() => createColumnList(host, { rows, columns: ['amount'], name: '__proto__' }), /Invalid binding name/);
  assert.throws(() => createColumnList(host, { rows, columns: ['amount'], metadata: ['Amount'] }), /cannot hold field|distinct/);
  assert.throws(() => createColumnList(host, { rows, columns: ['amount'], metadata: ['a'] }, { strategy: 'nope' }), /Unknown column strategy/);
  assert.throws(() => createColumnList(host, { rows, columns: ['amount'] }, { costs: { rowMs: -1, byteMs: 0 } }), /finite nonnegative/);
});
