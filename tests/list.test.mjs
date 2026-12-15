import { notifyObservers } from './native-observers.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { bindList, createList, createStore, createSignal, definePage, defineComponent, flush, createRoot, createMemo, createEffect } from '../dist/index.js';
import { createBridge } from '../dist/bridge.js';
import { connectList } from '../dist/list.js';

let definition;
globalThis.Page = value => { definition = value; };
globalThis.Component = value => { definition = value; };
const options = { key: 'id', fields: ['amount', 'label'] };
const fixture = () => [{ id: 1, amount: 10, label: 'A' }, { id: 2, amount: 20, label: 'B' }];
const clone = value => JSON.parse(JSON.stringify(value));

// Interpret only the supported path grammar. Reject parent/child collisions and
// unresolved indices so wrong-position writes cannot quietly pass a data check.
function apply(data, patch) {
  for (const [path, value] of Object.entries(patch)) {
    const entry = /^([\w$]+)\[(\d+)\]$/.exec(path);
    if (entry) {
      const [, name, index] = entry;
      assert.ok(!Object.hasOwn(patch, name), 'parent and child in the same frame');
      (data[name] ??= [])[Number(index)] = clone(value);
      continue;
    }
    const match = /^([\w$]+)\[(\d+)\]\.([\w$]+)$/.exec(path);
    if (!match) { data[path] = clone(value); continue; }
    const [, name, index, field] = match;
    assert.ok(!Object.hasOwn(patch, name), 'parent and child in the same frame');
    assert.ok(data[name]?.[index], `missing row ${path}`);
    data[name][index][field] = clone(value);
  }
}
function host(delayed = false) {
  const patches = [], callbacks = [], view = {};
  let pending = 0, peak = 0;
  const instance = { data: {}, setData(patch, done) {
    const copy = clone(patch);
    patches.push(copy);
    apply(this.data, copy);
    pending++; peak = Math.max(peak, pending);
    const finish = () => { apply(view, copy); pending--; done?.(); };
    if (delayed) callbacks.push(finish); else finish();
  } };
  return { instance, patches, callbacks, view, peak: () => peak,
    release() { while (callbacks.length) { callbacks.shift()(); flush(); } } };
}
function page(setup, delayed = false) {
  const errors = [];
  definePage(setup, { onError: error => errors.push(error) });
  const native = definition, mock = host(delayed);
  native.onLoad.call(mock.instance, {});
  return { ...mock, errors, native, unload() { native.onUnload.call(mock.instance); } };
}

test('declared lists and data share initial commit and sparse batched updates', () => {
  let list, setTitle;
  const p = page(() => {
    list = createList(fixture(), options);
    const [title, write] = createSignal('before'); setTitle = write;
    return { data: { title, items: list } };
  });
  flush();
  assert.deepEqual(p.patches, [{ title: 'before', items: fixture() }]);
  list.update(2, row => ({ amount: row.amount + 1 }));
  list.update(2, row => ({ amount: row.amount + 1 }));
  setTitle('after'); flush();
  assert.deepEqual(p.patches[1], { 'items[1].amount': 22, title: 'after' });
  assert.equal(list.rows()[1].amount, 22);
  assert.equal(p.peak(), 1); assert.deepEqual(p.errors, []);
  p.unload();
});

test('new row subscriptions settle before a structural frame and scalar are submitted together', () => {
  let list, setFlag;
  const p = page(() => {
    list = createList(fixture(), options);
    const [flag, set] = createSignal(false); setFlag = set;
    return { data: { flag, items: list } };
  });
  flush();
  list.append({ id: 3, amount: 30, label: 'C' });
  list.update(3, { amount: 31 }); setFlag(true); flush();
  assert.equal(p.patches.length, 2);
  assert.deepEqual(p.patches[1], { flag: true, 'items[2]': { id: 3, amount: 31, label: 'C' } });
  p.unload();
});

test('append to a confirmed list sends only tail indexes and heals after backpressure and failure', () => {
  let list;
  const p = page(() => ({ data: { items: list = createList(fixture(), options) } }), true);
  flush(); p.release();
  assert.equal(p.patches.length, 1);
  const row3 = { id: 3, amount: 30, label: 'C' };
  const row4 = { id: 4, amount: 40, label: 'D' };
  const row5 = { id: 5, amount: 50, label: 'E' };
  const row6 = { id: 6, amount: 60, label: 'F' };
  const row7 = { id: 7, amount: 70, label: 'G' };
  const row8 = { id: 8, amount: 80, label: 'H' };
  list.append(row3); flush();
  assert.deepEqual(p.patches[1], { 'items[2]': row3 });
  const wholeBytes = Buffer.byteLength(JSON.stringify({ items: [...fixture(), row3] }), 'utf8');
  assert.ok(Buffer.byteLength(JSON.stringify(p.patches[1]), 'utf8') * 2 < wholeBytes, 'tail patch is much smaller than the whole list');
  p.callbacks.shift()(); flush();
  assert.deepEqual(p.view.items, [...fixture(), row3]);
  // Backpressure: a second append before the tail acknowledges heals with a whole-table frame.
  list.append(row4); flush();
  assert.deepEqual(p.patches.at(-1), { 'items[3]': row4 });
  list.append(row5); flush();
  assert.equal(p.callbacks.length, 1);
  p.release();
  assert.deepEqual(p.view.items, [...fixture(), row3, row4, row5]);
  assert.ok(Object.hasOwn(p.patches.at(-1), 'items'));
  // A throwing native write after a tail append forces a whole-table repair next time.
  const original = p.instance.setData;
  p.instance.setData = () => { throw new Error('native failed'); };
  list.append(row6); flush();
  assert.equal(p.errors.length, 1);
  p.instance.setData = original;
  list.append(row7); flush(); p.release();
  assert.deepEqual(p.view.items, clone(list.rows()));
  assert.ok(Object.hasOwn(p.patches.at(-1), 'items'), 'a failed tail request falls back to the whole table');
  list.append(row8); flush();
  assert.deepEqual(p.patches.at(-1), { 'items[7]': row8 });
  p.release(); p.unload();
});

test('a prepare failure or unacknowledged setData does not advance list acknowledgements', () => {
  const patches = [], callbacks = [], errors = [], data = {};
  const host = { data, setData(patch, done) {
    const copy = clone(patch);
    patches.push(copy);
    apply(data, copy);
    callbacks.push(done);
  } };
  const bridge = createBridge(host, error => errors.push(error));
  const list = createList(fixture(), options);
  let listChannel, arm = false, thrower;
  const proxy = { submit(channel) {
    listChannel = channel;
    bridge.submit(channel);
    if (arm) { arm = false; bridge.submit(thrower); }
  } };
  const dispose = createRoot(root => {
    connectList('items', list, proxy, error => errors.push(error));
    return root;
  });
  flush(); callbacks.shift()(); flush();
  assert.equal(patches.length, 1);
  let fired = false;
  thrower = { prepare() { if (fired) return; fired = true; throw new Error('other prepare failed'); } };
  arm = true;
  list.update(1, { amount: 11 });
  assert.throws(() => flush(), /other prepare failed/);
  assert.equal(patches.length, 1, 'the frame was never sent');
  assert.equal(data.items[0].amount, 10);
  // The failed frame must not count as acknowledged: reverting to the native
  // value needs no patch, which fails if acknowledgement advanced to 11.
  list.update(1, { amount: 10 });
  flush();
  assert.equal(patches.length, 1, 'acknowledgement did not advance to the unsent value');
  list.update(1, { amount: 13 });
  flush();
  assert.deepEqual(patches.at(-1), { 'items[0].amount': 13 });
  callbacks.shift()(); flush();
  // An unacknowledged setData holds the next update until its callback releases it.
  list.update(1, { amount: 14 });
  flush();
  assert.deepEqual(patches.at(-1), { 'items[0].amount': 14 });
  list.update(1, { amount: 15 });
  flush();
  assert.equal(patches.length, 3, 'the in-flight frame holds the next update');
  callbacks.shift()(); flush();
  assert.deepEqual(patches.at(-1), { 'items[0].amount': 15 });
  callbacks.shift()(); flush();
  assert.equal(data.items[0].amount, 15);
  assert.deepEqual(errors, []);
  dispose(); bridge.stop();
});

test('one row update reads only its declared fields, with no full source rescan', () => {
  let write, sourceReads = 0;
  const reads = Array(1000).fill(0);
  const p = page(() => {
    const stores = reads.map((_, id) => {
      const [value, setValue] = createSignal(id);
      return { row: { id, get amount() { reads[id]++; return value(); }, hidden: () => {} }, setValue };
    });
    write = stores[500].setValue;
    const rows = stores.map(item => item.row);
    return { data: { items: bindList(() => { sourceReads++; return rows; }, { key: 'id', fields: ['amount'] }) } };
  });
  flush(); assert.equal(sourceReads, 1); assert.ok(reads.every(value => value === 1));
  write(9); flush();
  assert.equal(sourceReads, 1); assert.equal(reads[500], 2);
  assert.equal(reads.reduce((a, b) => a + b, 0), 1001);
  assert.deepEqual(p.patches[1], { 'items[500].amount': 9 });
  p.unload(); write(10); flush(); assert.equal(reads[500], 2);
});

test('nested declared fields track deeply and sent snapshots remain immutable', () => {
  let write;
  const p = page(() => {
    const [state, set] = createStore({ rows: [{ id: 1, info: { tags: ['A'] }, private: 1 }] }); write = set;
    return { data: { items: bindList(() => state.rows, { key: 'id', fields: ['info'] }) } };
  });
  flush();
  write(draft => { draft.rows[0].private++; }); flush(); assert.equal(p.patches.length, 1);
  write(draft => { draft.rows[0].info.tags.push('B'); }); flush();
  assert.deepEqual(p.patches[1], { 'items[0].info': { tags: ['A', 'B'] } });
  assert.deepEqual(p.patches[0].items[0], { id: 1, info: { tags: ['A'] } });
  p.unload();
});

test('initial in-flight list retains changes and reversions until acknowledgment', () => {
  let list;
  const p = page(() => ({ data: { items: list = createList(fixture(), options) } }), true);
  flush();
  list.update(1, { amount: 11 }); flush();
  list.update(1, { amount: 10 }); list.update(2, { amount: 22 }); flush();
  assert.equal(p.patches.length, 1);
  p.callbacks.shift()();
  assert.deepEqual(p.patches[1], { 'items[1].amount': 22 });
  list.update(2, { amount: 23 }); flush(); list.update(2, { amount: 22 }); flush();
  p.release(); assert.equal(p.patches.length, 2); assert.equal(p.peak(), 1);
  assert.deepEqual(p.view.items, clone(list.rows())); p.unload();
});

test('append, delete, truncate and reorder supersede pending child paths', () => {
  let list;
  const p = page(() => ({ data: { items: list = createList(fixture(), options) } }), true);
  flush();
  list.update(1, { amount: 11 }); flush();
  list.append({ id: 3, amount: 30, label: 'C' }); list.update(3, { amount: 31 }); flush();
  list.remove(1); list.update(2, { amount: 22 }); flush();
  p.callbacks.shift()();
  assert.deepEqual(p.patches[1], { items: [{ id: 2, amount: 22, label: 'B' }, { id: 3, amount: 31, label: 'C' }] });
  list.replace([{ id: 3, amount: 33, label: 'C' }, { id: 2, amount: 24, label: 'B' }]); flush();
  list.update(3, { amount: 34 }); flush();
  p.callbacks.shift()();
  assert.deepEqual(p.patches[2], { items: [{ id: 3, amount: 34, label: 'C' }, { id: 2, amount: 24, label: 'B' }] });
  list.remove(2); list.update(3, { amount: 35 }); flush(); p.release();
  assert.deepEqual(p.view.items, [{ id: 3, amount: 35, label: 'C' }]);
  list.update(3, { amount: 36 }); flush(); p.release();
  assert.deepEqual(p.patches.at(-1), { 'items[0].amount': 36 });
  list.replace([]); flush(); p.release(); assert.deepEqual(p.view.items, []);
  assert.equal(p.peak(), 1); assert.deepEqual(p.errors, []); p.unload();
});

test('a child request in flight cannot acknowledge a later structural revision', () => {
  let list;
  const p = page(() => ({ data: { items: list = createList(fixture(), options) } }), true);
  flush(); p.release();
  list.update(1, { amount: 11 }); flush();
  const oldDone = p.callbacks.shift();
  list.replace([fixture()[1], { ...fixture()[0], amount: 12 }]); flush();
  oldDone();
  assert.deepEqual(p.patches.at(-1), { items: [fixture()[1], { ...fixture()[0], amount: 12 }] });
  list.update(1, { amount: 13 }); flush();
  // Invoke the native callback itself twice, without reapplying the mock view.
  p.release();
  assert.deepEqual(p.patches.at(-1), { 'items[1].amount': 13 });
  assert.deepEqual(p.view.items, clone(list.rows())); p.unload();
});

test('same-key replacement reuses subscriptions and new objects stay input-isolated', () => {
  let list;
  const input = fixture();
  const p = page(() => ({ data: { items: list = createList(input, options) } }));
  flush();
  const row = list.rows()[0];
  input[0].amount = 999;
  list.replace(fixture().map(value => ({ ...value, amount: value.amount + 1 }))); flush();
  assert.equal(list.rows()[0], row);
  assert.deepEqual(p.patches[1], { 'items[0].amount': 11, 'items[1].amount': 21 });
  list.update(1, { label: 'C' }); flush();
  assert.equal(list.rows()[0].amount, 11); p.unload();
});

test('external same-key row replacement subscribes the new row and disposes the old one', () => {
  let replace, oldWrite, newWrite;
  const p = page(() => {
    const [oldRow, writeOld] = createStore(fixture()[0]); oldWrite = writeOld;
    const [newRow, writeNew] = createStore({ ...fixture()[0], amount: 100 }); newWrite = writeNew;
    const [rows, setRows] = createSignal([oldRow]);
    replace = () => setRows([newRow]);
    return { data: { items: bindList(rows, options) } };
  });
  flush();
  replace(); flush();
  const count = p.patches.length;
  oldWrite(draft => { draft.amount = 999; }); flush();
  assert.equal(p.patches.length, count);
  newWrite(draft => { draft.amount = 101; }); flush();
  assert.deepEqual(p.patches.at(-1), { 'items[0].amount': 101 });
  p.unload();
});

test('failed native write repairs latest full state and ignores failed callbacks', () => {
  let list, setFlag;
  const p = page(() => {
    list = createList(fixture(), options);
    const [flag, set] = createSignal(false); setFlag = set;
    return { data: { flag, items: list } };
  }, true);
  flush(); p.release();
  const original = p.instance.setData;
  let failedDone;
  p.instance.setData = (patch, done) => {
    apply(p.instance.data, patch); apply(p.view, patch);
    failedDone = done; throw new Error('native partially applied');
  };
  list.update(1, { amount: 99 }); flush();
  assert.equal(p.errors.length, 1);
  p.instance.setData = original;
  list.update(1, { amount: 10 }); setFlag(true); flush();
  list.update(2, { amount: 21 }); flush();
  assert.deepEqual(p.patches.at(-1), { items: fixture(), flag: true });
  failedDone(); assert.equal(p.patches.length, 2);
  p.release(); assert.equal(p.patches.length, 3);
  assert.deepEqual(p.patches.at(-1), { 'items[1].amount': 21 });
  assert.deepEqual(p.view.items, clone(list.rows()));
  assert.equal(p.peak(), 1); p.unload();
});

test('failed initial list retries on an unrelated scalar change', () => {
  let set;
  const p = page(() => {
    const [flag, write] = createSignal(false); set = write;
    return { data: { flag, items: createList(fixture(), options) } };
  });
  const original = p.instance.setData;
  p.instance.setData = () => { throw Error('offline'); };
  flush(); assert.equal(p.errors.length, 1);
  p.instance.setData = original; set(true); flush();
  assert.deepEqual(p.patches, [{ flag: true, items: fixture() }]); p.unload();
});

test('duplicate keys in external lists use full-list fallback and recover sparse mode', () => {
  let write;
  const p = page(() => {
    const [rows, set] = createStore([{ id: 1, amount: 10 }, { id: 1, amount: 20 }]); write = set;
    return { data: { items: bindList(() => rows, { key: 'id', fields: ['amount'] }) } };
  });
  flush(); write(draft => { draft[1].amount = 21; }); flush();
  assert.deepEqual(p.patches[1], { items: [{ id: 1, amount: 10 }, { id: 1, amount: 21 }] });
  write(draft => { draft[1].id = 2; }); flush();
  write(draft => { draft[1].amount = 22; }); flush();
  assert.deepEqual(p.patches.at(-1), { 'items[1].amount': 22 });
  assert.deepEqual(p.errors, []); p.unload();
});

test('non-path field names remain literal fields through full-list fallback', () => {
  let write;
  const p = page(() => {
    const [rows, set] = createStore([{ id: 1, 'a.b': 2 }]); write = set;
    return { data: { items: bindList(() => rows, { key: 'id', fields: ['a.b'] }) } };
  });
  flush(); write(draft => { draft[0]['a.b'] = 3; }); flush();
  assert.deepEqual(p.patches[1], { items: [{ id: 1, 'a.b': 3 }] }); p.unload();
});

test('helper rejects ambiguous keys and invalid patches without corrupting pending state', () => {
  assert.throws(() => createList([{ id: 1 }, { id: 1 }], { key: 'id', fields: [] }), /Duplicate/);
  let list;
  const p = page(() => ({ data: { items: list = createList(fixture(), options) } }));
  flush();
  list.update(1, { amount: 11 });
  assert.throws(() => list.update(1, { id: 7, amount: 99 }), /cannot change/);
  assert.throws(() => list.replace([{ id: 1, amount: 77 }, { id: 1, amount: 88 }]), /Duplicate/);
  assert.throws(() => list.append({ id: 3, amount: 30 }, { id: 2, amount: 99 }), /Duplicate/);
  assert.throws(() => list.update(1, { amount: NaN }), /JSON/);
  assert.equal(list.update(77, { amount: 1 }), false);
  flush(); assert.deepEqual(p.view.items, [{ ...fixture()[0], amount: 11 }, fixture()[1]]);
  list.append({ id: 3, amount: 30, label: 'C' }); list.update(3, { amount: 31 }); list.remove(2); flush();
  assert.deepEqual(p.view.items, [{ ...fixture()[0], amount: 11 }, { id: 3, amount: 31, label: 'C' }]);
  p.unload();
});

test('invalid row stalls a structural frame, while independent bindings update and recovery works', () => {
  let write, setFlag;
  const p = page(() => {
    const [rows, set] = createStore([{ id: 1, amount: Infinity }]); write = set;
    const [flag, setValue] = createSignal(false); setFlag = setValue;
    return { data: { flag, items: bindList(() => rows, { key: 'id', fields: ['amount'] }) } };
  });
  flush(); assert.equal(p.errors.length, 1); assert.deepEqual(p.patches, [{ flag: false }]);
  write(draft => { draft[0].amount = 1; }); flush();
  assert.deepEqual(p.view.items, [{ id: 1, amount: 1 }]);
  write(draft => { draft.push({ id: 2, amount: NaN }); }); setFlag(true); flush();
  assert.deepEqual(p.patches.at(-1), { flag: true });
  write(draft => { draft.splice(1, 1); draft[0].amount = 2; }); flush();
  assert.deepEqual(p.view.items, [{ id: 1, amount: 2 }]); p.unload();
});

test('configuration rejects collisions, unsafe fields and forged declarations', () => {
  for (const setup of [
    () => ({ data: { items: {} } }),
    () => ({ data: { 'items[0]': createList([], options) } }),
    () => ({ data: { items: createList([], options) }, methods: { items() {} } }),
    () => ({ data: { items: bindList(() => [], { key: 'id', fields: ['__proto__'] }) } }),
  ]) assert.throws(() => page(setup), TypeError);
  assert.throws(() => createList(Array(2), options), /rows must be objects/);
});

test('unmount cancels row subscriptions and old callbacks across reopen of same host', () => {
  let list;
  const p = page(() => ({ data: { items: list = createList(fixture(), options) } }), true);
  flush(); const previous = list; const oldDone = p.callbacks.shift();
  previous.update(1, { amount: 11 }); flush(); p.unload();
  p.native.onLoad.call(p.instance, {}); flush();
  list.update(2, { amount: 21 }); flush(); oldDone();
  assert.equal(p.patches.length, 2);
  previous.update(1, { amount: 99 }); flush();
  p.release(); assert.deepEqual(p.view.items, [fixture()[0], { ...fixture()[1], amount: 21 }]);
  p.unload();
});

test('nested list updates apply every field of both rows', () => {
  const list = createList(fixture(), options);
  list.update(1, row => {
    list.update(2, { amount: 20, label: 'BB' });
    return { amount: row.amount + 1, label: 'AA' };
  });
  assert.equal(list.peekRows()[0].amount, 11);
  assert.equal(list.peekRows()[0].label, 'AA');
  assert.equal(list.peekRows()[1].amount, 20);
  assert.equal(list.peekRows()[1].label, 'BB');
  const again = createList(fixture(), options);
  const patch = {};
  Object.defineProperty(patch, 'label', { enumerable: true, get() { return 'AA'; } });
  Object.defineProperty(patch, 'amount', {
    enumerable: true,
    get() { again.update(2, { amount: 20, label: 'BB' }); return 11; },
  });
  again.update(1, patch);
  assert.equal(again.peekRows()[0].amount, 11);
  assert.equal(again.peekRows()[0].label, 'AA');
  assert.equal(again.peekRows()[1].amount, 20);
  assert.equal(again.peekRows()[1].label, 'BB');
});

test('change cursors are independent and idle lists do not queue index growth', () => {
  const list = createList(fixture(), options);
  for (let i = 0; i < 1000; i++) list.update(1, { amount: i });
  const first = list.subscribeChanges();
  const second = list.subscribeChanges();
  assert.equal(first(), null);
  assert.equal(second(), null);
  list.update(2, { amount: 21 });
  assert.deepEqual(first(), [1]);
  assert.deepEqual(second(), [1]);
  assert.equal(list.takeChanges(), null);
  list.update(2, { amount: 22 });
  assert.deepEqual(list.takeChanges(), [1]);
});

test('rows keep one reference for untracked and tracked reads and a mistaken write cannot reach the mirror', () => {
  let list, untracked;
  createRoot(() => {
    list = createList(fixture(), options);
    untracked = list.rows()[0];
    const tracked = createMemo(() => list.rows()[0])();
    assert.equal(tracked, untracked);
    assert.notEqual(untracked, list.committedRows()[0]);
  });
  untracked.amount = 999;
  assert.equal(list.rows()[0].amount, 10);
  assert.equal(list.peekRows()[0].amount, 10);
  list.update(1, { amount: 11, label: 'Z' });
  assert.equal(list.committedRows()[0].amount, 10);
  assert.equal(list.rows()[0].label, 'A');
  assert.equal(list.peekRows()[0].amount, 11);
  flush();
  assert.equal(list.committedRows()[0].amount, 11);
  assert.equal(list.rows()[0].label, 'Z');
  assert.equal(list.rows()[0], untracked);
  assert.throws(() => list.update(1, row => { row.amount = 5; return { amount: 7 }; }), /readonly/);
  flush();
  assert.equal(list.rows()[0].amount, 11);
  assert.equal(list.peekRows()[0].amount, 11);
});

test('rows() enumerates like a readonly array and changes identity when the structure changes', () => {
  let list, updates = 0, seen;
  createRoot(() => {
    list = createList(fixture(), options);
    const view = createMemo(() => list.rows());
    seen = view();
    createEffect(() => view(), next => { updates++; seen = next; });
  });
  flush();
  assert.deepEqual(Object.keys(list.rows()), ['0', '1']);
  assert.deepEqual(Object.values(list.rows()).map(row => row.id), [1, 2]);
  assert.equal(Object.values(list.rows())[0], list.rows()[0]);
  assert.equal('-1' in list.rows(), false);
  assert.equal('2' in list.rows(), false);
  assert.equal('0' in list.rows(), true);
  assert.throws(() => { list.rows()[0] = list.rows()[1]; });
  const baseline = updates;
  const initial = list.rows();
  list.append({ id: 3, amount: 30, label: 'C' });
  flush();
  assert.notEqual(list.rows(), initial);
  assert.equal(seen, list.rows());
  assert.equal(seen.length, 3);
  assert.equal(updates, baseline + 1);
  const appended = list.rows();
  list.remove(3);
  flush();
  assert.notEqual(list.rows(), appended);
  assert.equal(seen.length, 2);
  assert.equal(updates, baseline + 2);
  const removed = list.rows();
  list.replace([fixture()[0]]);
  flush();
  assert.notEqual(list.rows(), removed);
  assert.equal(seen.length, 1);
  assert.equal(seen[0].id, 1);
  assert.equal(updates, baseline + 3);
});

test('a saved rows() view keeps its length and elements after later structure edits', () => {
  const list = createList(fixture(), options);
  const prev = list.rows();
  const first = prev[0];
  const second = prev[1];
  list.append({ id: 3, amount: 30, label: 'C' });
  flush();
  assert.equal(prev.length, 2);
  assert.equal(prev[0], first);
  assert.equal(prev[1], second);
  assert.equal(prev[0].id, 1);
  assert.equal(prev[1].amount, 20);
  assert.equal(list.rows().length, 3);
  assert.notEqual(list.rows(), prev);
  list.remove(2);
  flush();
  assert.equal(prev.length, 2);
  assert.equal(prev[0], first);
  assert.equal(prev[1], second);
  assert.equal(list.rows().length, 2);
  assert.equal(list.rows()[0].id, 1);
  assert.notEqual(list.rows(), prev);
  list.replace([{ id: 9, amount: 1, label: 'Z' }]);
  flush();
  assert.equal(prev.length, 2);
  assert.equal(prev[0].id, 1);
  assert.equal(prev[1].id, 2);
  assert.equal(list.rows().length, 1);
  assert.equal(list.rows()[0].id, 9);
  assert.notEqual(list.rows(), prev);
});

test('unmount before initial flush emits nothing', () => {
  const p = page(() => ({ data: { items: createList(fixture(), options) } }));
  p.unload(); flush(); assert.deepEqual(p.patches, []);
});

test('component property lists follow replacement and stop on detached', () => {
  defineComponent({ properties: { source: Array }, setup(props) {
    return { data: { items: bindList(() => props.source, options) } };
  } });
  const native = definition, p = host();
  p.instance.properties = { source: fixture() };
  native.lifetimes.attached.call(p.instance); flush();
  p.instance.properties.source = [fixture()[1]];
  notifyObservers(native, p.instance, ['source']); flush();
  assert.deepEqual(p.view.items, [fixture()[1]]);
  native.lifetimes.detached.call(p.instance);
  p.instance.properties.source = []; notifyObservers(native, p.instance, ['source']); flush();
  assert.equal(p.patches.length, 2);
});

test('deterministic mixed updates replay correctly through delayed acknowledgments', () => {
  for (const seed of [1, 17, 12345]) {
    let list, randomState = seed, nextId = 3, expected = fixture();
    const random = max => { randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0; return randomState % max; };
    const p = page(() => ({ data: { items: list = createList(fixture(), options) } }), true);
    flush();
    for (let step = 0; step < 160; step++) {
      const operation = random(5);
      if (operation < 2 && expected.length) {
        const item = expected[random(expected.length)]; item.amount = random(100);
        list.update(item.id, { amount: item.amount });
      } else if (operation === 2) {
        const item = { id: nextId++, amount: random(100), label: 'new' };
        expected.push(item); list.append(item);
      } else if (operation === 3 && expected.length) {
        const [item] = expected.splice(random(expected.length), 1); list.remove(item.id);
      } else { expected.reverse(); list.replace(expected); }
      if (random(3)) flush();
      if (random(4) === 0 && p.callbacks.length) p.callbacks.shift()();
    }
    flush(); p.release();
    assert.deepEqual(p.view.items, expected, `seed ${seed}`);
    assert.deepEqual(p.instance.data.items, expected);
    assert.equal(p.peak(), 1); assert.deepEqual(p.errors, []); p.unload();
  }
});
