import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { uiFixture } from '../shared/column-ui.mjs';
import { applyColumnPatch } from '../shared/column-view.mjs';

const bundle = await build({ stdin: { resolveDir: fileURLToPath(new URL('../../', import.meta.url)),
  contents: `export { createWindowList } from './benchmarks/experimental/window-list.mjs';
    export { flush } from '@solidjs/signals';` },
  bundle: true, platform: 'neutral', format: 'cjs', write: false, target: 'es2020',
  conditions: process.execArgv.includes('--conditions=development') ? ['development'] : ['default'] });
const module = { exports: {} };
new Function('module', 'exports', 'require', bundle.outputFiles[0].text)(module, module.exports, createRequire(import.meta.url));
const { createWindowList, flush } = module.exports;
const json = value => JSON.parse(JSON.stringify(value));

function setup({ n = 1000, size = 30, visible = true, delayed = false } = {}) {
  const data = {}, calls = [], callbacks = [], errors = [];
  let fail = false;
  const host = { setData(patch, callback) {
    const copy = json(patch);
    calls.push(copy);
    // Apply arbitrary window metadata separately; row paths use the shared
    // strict list replay, so a stale/wrong index cannot silently become valid.
    for (const [key, value] of Object.entries(copy)) {
      if (key.startsWith('listData')) applyColumnPatch(data, { [key]: value });
      else data[key] = value;
    }
    callbacks.push(callback);
    if (fail) { fail = false; throw new Error('native failure after write'); }
    if (!delayed) callback();
  } };
  const rows = uiFixture(n);
  const list = createWindowList(host, { rows, key: 'id', fields: Object.keys(rows[0] ?? uiFixture(1)[0]), size },
    { visible, report: error => errors.push(error) });
  flush();
  return { list, rows, data, calls, callbacks, errors, failNext() { fail = true; },
    acknowledge() { callbacks.at(-1)(); flush(); } };
}

function check(h) {
  assert.deepEqual(h.data.listData, h.list.view());
  const stats = h.list.stats();
  for (const [field, expected] of Object.entries({ windowStart: stats.start, windowEnd: stats.end,
    windowTotal: stats.total, windowSize: stats.size, windowVisible: stats.visible })) {
    assert.equal(h.data[field], expected, field);
  }
  assert.equal(stats.boundRows, stats.visible ? h.data.listData.length : 0);
}

test('Initial native payload and row stores are bounded by the window, not total rows', () => {
  for (const n of [100, 1000, 5000]) {
    const h = setup({ n });
    check(h);
    assert.equal(h.calls.length, 1);
    assert.equal(h.data.listData.length, 30);
    assert(h.data.listData.every(row => row.id <= 30));
    h.rows[0].amount = -1;
    assert.notEqual(h.list.rows()[0].amount, -1, 'Input isolation');
    h.list.dispose();
  }
});

test('Window transitions project latest offscreen updates and never submit hidden/offscreen changes', () => {
  const h = setup();
  const before = h.calls.length;
  h.list.update(500, { amount: 33 });
  flush();
  assert.equal(h.calls.length, before);
  h.list.setWindow(480);
  flush(); check(h);
  assert.equal(h.data.listData[19].amount, 33);
  h.list.update(500, { amount: 34 });
  flush();
  assert.deepEqual(h.calls.at(-1), { 'listData[19].amount': 34 });
  h.list.setVisible(false);
  flush(); check(h);
  const hidden = h.calls.length;
  h.list.update(500, { amount: 35 });
  h.list.setWindow(990);
  h.list.update(1000, { amount: 41 });
  flush();
  assert.equal(h.calls.length, hidden + 1, 'Hidden window position publishes metadata only');
  assert.deepEqual(h.data.listData, []);
  h.list.setVisible(true);
  flush(); check(h);
  assert.equal(h.data.listData.at(-1).amount, 41);
  assert.equal(h.list.stats().start, 970, 'Last window is clamped');
  h.list.dispose();
});

test('Rapid scroll and hide/show while an old frame is in flight converge to the latest window', () => {
  const h = setup({ delayed: true });
  assert.equal(h.calls.length, 1);
  const old = h.callbacks[0];
  h.list.setWindow(100);
  h.list.setVisible(false);
  h.list.update(500, { amount: 38 });
  h.list.setWindow(490, 10);
  h.list.setVisible(true);
  flush();
  assert.equal(h.calls.length, 1, 'Only one request in flight');
  old(); flush();
  assert.equal(h.calls.length, 2);
  old(); flush();
  assert.equal(h.calls.length, 2, 'Duplicate callback does not release the new frame');
  h.acknowledge(); check(h);
  assert.equal(h.data.listData.at(-1).amount, 38);
  assert.equal(h.list.stats().boundRows, 10);
  assert.equal(h.list.stats().rootsCreated - h.list.stats().rootsDisposed, 1);
  h.list.dispose();
});

test('Structural changes preserve event key lookup and replace stale local paths', () => {
  const h = setup({ n: 8, size: 3 });
  h.list.setWindow(3); flush(); check(h);
  h.list.move(4, 7);
  h.list.remove(1);
  h.list.append({ ...uiFixture(1)[0], id: 9 });
  flush(); check(h);
  const target = h.data.listData[0].id;
  assert.equal(h.list.update(target, row => ({ amount: row.amount + 1 })), true);
  flush(); check(h);
  assert.deepEqual(Object.keys(h.calls.at(-1)), ['listData[0].amount']);
  assert.equal(h.list.update(1, { amount: 99 }), false, 'Deleted event key ignored');
  h.list.clear(); flush(); check(h);
  h.list.setVisible(false); flush(); check(h);
  h.list.append({ ...uiFixture(1)[0], id: 20 });
  flush(); check(h);
  h.list.setVisible(true); flush(); check(h);
  assert.equal(h.data.listData[0].id, 20);
  h.list.dispose();
});

test('Old child request cannot confirm a new window after structure or visibility changes', () => {
  const h = setup({ n: 10, size: 3, delayed: true });
  h.acknowledge();
  h.list.update(1, { amount: 21 }); flush();
  const old = h.callbacks.at(-1);
  h.list.remove(1);
  h.list.setWindow(4);
  flush(); assert.equal(h.calls.length, 2);
  old(); flush();
  assert.equal(h.calls.length, 3);
  h.list.update(6, { amount: 31 }); flush();
  old(); flush(); assert.equal(h.calls.length, 3);
  h.acknowledge();
  assert.equal(h.calls.length, 4);
  h.acknowledge(); check(h);
  assert.equal(h.data.listData[0].id, 6);
  assert.equal(h.data.listData[0].amount, 31);
  h.list.dispose();
});

test('Native failure does not spin and later updates repair the current window', () => {
  const h = setup();
  h.failNext();
  h.list.setWindow(100); flush();
  assert.equal(h.errors.length, 1);
  assert.equal(h.calls.length, 2, JSON.stringify(h.calls.map(patch => Object.keys(patch))));
  const calls = h.calls.length;
  flush(); assert.equal(h.calls.length, calls);
  h.list.setWindow(200);
  flush(); check(h);
  assert.equal(h.calls.length, calls + 1, JSON.stringify(h.calls.map(patch => Object.keys(patch))));
  h.list.dispose();
});

test('A failed hidden frame repairs on an offscreen write without recreating row subscriptions', () => {
  const h = setup();
  h.failNext(); h.list.setVisible(false); flush();
  const before = h.calls.length;
  h.list.update(1000, { amount: 31 }); flush(); check(h);
  assert.equal(h.calls.length, before + 1);
  assert.equal(h.list.stats().boundRows, 0);
  h.list.dispose();
});

test('Invalid changes are atomic and leave the current projection usable', () => {
  const h = setup({ n: 5, size: 3 });
  const before = h.list.rows(), calls = h.calls.length;
  for (const change of [
    () => h.list.update(1, { id: 2 }),
    () => h.list.update(1, { other: 4 }),
    () => h.list.update(1, { amount: NaN }),
    () => h.list.append({ ...before[0] }),
    () => h.list.replace([before[0], before[0]]),
    () => h.list.setWindow(1, 0),
    () => h.list.move(1, 5),
    () => h.list.setVisible('yes'),
  ]) {
    assert.throws(change);
    flush(); check(h);
    assert.deepEqual(h.list.rows(), before);
    assert.equal(h.calls.length, calls);
  }
  h.list.update(1, { amount: 33 }); flush(); check(h);
  h.list.dispose();
});

test('Thirty mount/hide/show/unmount cycles leave retained setters and late callbacks inert', () => {
  for (let i = 0; i < 30; i++) {
    const h = setup({ delayed: true, visible: false });
    assert.equal(h.list.stats().boundRows, 0);
    h.list.setVisible(true); flush();
    h.acknowledge(); h.acknowledge(); check(h);
    const retained = h.list.update;
    h.list.dispose(); h.list.dispose();
    const calls = h.calls.length;
    retained(1, { amount: 41 });
    h.list.setWindow(100); h.list.setVisible(true);
    for (const callback of h.callbacks) callback();
    flush();
    assert.equal(h.calls.length, calls);
    assert.equal(h.list.stats().boundRows, 0);
    assert.equal(h.list.stats().rootsCreated, h.list.stats().rootsDisposed);
    assert.deepEqual(h.list.rows(), []);
  }
});
