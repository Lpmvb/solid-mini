import test from 'node:test';
import assert from 'node:assert/strict';
import { createList, createSignal, createWindowList, bindVirtualWindow, visibleRange, flush } from '../dist/index.js';

const clone = value => JSON.parse(JSON.stringify(value));
const rows = n => Array.from({ length: n }, (_, id) => ({ id: id + 1, amount: id, label: 'a' }));

function apply(data, patch) {
  for (const [path, value] of Object.entries(patch)) {
    const entry = /^listData\[(\d+)\]$/.exec(path);
    if (entry) { data.listData[Number(entry[1])] = clone(value); continue; }
    const match = /^listData\[(\d+)\]\.(\w+)$/.exec(path);
    if (!match) { data[path] = clone(value); continue; }
    data.listData[Number(match[1])][match[2]] = clone(value);
  }
}
function setup({ n = 100, size = 10, itemHeight, delayed = false } = {}) {
  const data = {}, calls = [], callbacks = [], errors = [];
  const host = { setData(patch, done) {
    const copy = clone(patch);
    calls.push(copy);
    apply(data, copy);
    callbacks.push(done);
    if (!delayed) done();
  } };
  const list = createWindowList(host, { rows: rows(n), key: 'id', fields: ['amount', 'label'], size },
    { itemHeight, report: error => errors.push(error) });
  flush();
  return { list, data, calls, errors, release() { while (callbacks.length) { callbacks.shift()(); flush(); } } };
}

test('visibleRange keeps a constant window and the rest as padding', () => {
  assert.deepEqual(visibleRange(100, 0, 40, 200, 2), { start: 0, end: 9, padTop: 0, padBottom: 3640 });
  assert.deepEqual(visibleRange(100, 400, 40, 200, 2), { start: 8, end: 17, padTop: 320, padBottom: 3320 });
  assert.deepEqual(visibleRange(5, 1000, 40, 200, 2), { start: 5, end: 5, padTop: 200, padBottom: 0 });
});

test('createWindowList sends only the visible window and isolates input rows', () => {
  const h = setup({ n: 1000, size: 30 });
  assert.equal(h.calls.length, 1);
  assert.equal(h.data.listData.length, 30);
  assert.equal(h.data.listData[0].id, 1);
  assert.equal(h.data.listData.at(-1).id, 30);
  assert.equal(h.data.windowTotal, 1000);
  const input = rows(1000);
  input[0].amount = -1;
  assert.notEqual(h.list.rows()[0].amount, -1);
  h.list.dispose();
});

test('offscreen writes stay in the model and visible writes are one field path', () => {
  const h = setup();
  const before = h.calls.length;
  assert.equal(h.list.update(50, { amount: 7 }), true);
  flush();
  assert.equal(h.calls.length, before);
  assert.equal(h.list.rows().find(row => row.id === 50).amount, 7);
  assert.equal(h.list.update(1, { amount: 9 }), true);
  flush();
  assert.deepEqual(h.calls.at(-1), { 'listData[0].amount': 9 });
  h.list.dispose();
});

test('itemHeight reports placeholder space for the rows that are not sent', () => {
  const h = setup({ n: 100, size: 10, itemHeight: 40 });
  assert.equal(h.data.padTop, 0);
  assert.equal(h.data.padBottom, 90 * 40);
  h.list.setWindow(20);
  flush();
  assert.equal(h.data.windowStart, 20);
  assert.equal(h.data.padTop, 800);
  assert.equal(h.data.padBottom, (100 - 30) * 40);
  assert.equal(h.data.listData.length, 10);
  h.list.dispose();
});

test('invalid window writes change nothing', () => {
  const h = setup({ n: 4, size: 2 });
  const before = clone(h.list.rows());
  const calls = h.calls.length;
  assert.throws(() => h.list.update(1, { id: 2 }));
  assert.throws(() => h.list.update(1, { extra: 1 }));
  assert.throws(() => h.list.update(1, { amount: NaN }));
  assert.throws(() => h.list.setWindow(0, 0));
  flush();
  assert.deepEqual(h.list.rows(), before);
  assert.equal(h.calls.length, calls);
  h.list.dispose();
});

test('append and remove outside the window update only the total and padding', () => {
  const h = setup({ n: 100, size: 10, itemHeight: 40 });
  const visible = clone(h.data.listData);
  const before = h.calls.length;
  h.list.append({ id: 1000, amount: 1, label: 'z' });
  flush();
  assert.equal(h.data.windowTotal, 101);
  assert.equal(h.data.padBottom, (101 - 10) * 40);
  assert.deepEqual(h.data.listData, visible);
  assert.equal(h.calls.at(-1).listData, undefined);
  h.list.remove(80);
  flush();
  assert.equal(h.data.windowTotal, 100);
  assert.equal(h.data.padBottom, (100 - 10) * 40);
  assert.deepEqual(h.data.listData, visible);
  assert.equal(h.calls.length, before + 2);
  h.list.remove(1);
  flush();
  assert.equal(h.data.listData[0].id, 2);
  assert.equal(h.data.listData.length, 10);
  h.list.dispose();
});

test('append into a short window publishes the new visible row', () => {
  const h = setup({ n: 5, size: 10 });
  h.list.append({ id: 9, amount: 3, label: 'z' });
  flush();
  assert.equal(h.data.listData.length, 6);
  assert.equal(h.data.listData.at(-1).id, 9);
  assert.equal(h.data.windowTotal, 6);
  h.list.dispose();
});

test('bindVirtualWindow keeps offscreen edits out of the row array', () => {
  const list = createList(Array.from({ length: 40 }, (_, id) => ({ id, name: `n${id}` })), { key: 'id', fields: ['name'] });
  const [scroll, setScroll] = createSignal(0);
  const win = bindVirtualWindow(() => list.peekRows(), () => list.takeChanges(), scroll,
    { itemHeight: 20, viewport: 80, overscan: 1 }, row => [row.id, row.name]);
  flush();
  const first = win.rows();
  // viewport 80 / 20 = 4, plus overscan 1 on each side, but start is clamped at 0: span = 4+2 = 6.
  assert.equal(first.length, 6);
  assert.equal(win.padTop(), 0);
  assert.equal(win.padBottom(), (40 - 6) * 20);
  const held = first;
  list.update(30, { name: 'off' });
  flush();
  assert.equal(win.rows(), held, 'Offscreen edit reuses the window array');
  list.update(1, { name: 'on' });
  flush();
  assert.notEqual(win.rows(), held);
  assert.equal(win.rows()[1][1], 'on');
  assert.equal(win.rows()[0], held[0], 'Untouched rows keep their tuple');
  setScroll(200);
  flush();
  assert.equal(win.padTop(), visibleRange(40, 200, 20, 80, 1).padTop);
  assert.equal(win.rows().length, visibleRange(40, 200, 20, 80, 1).end - visibleRange(40, 200, 20, 80, 1).start);
});
