import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { build } from 'esbuild';
import { coupons } from '../shared/workloads.mjs';
import { applyWindowPatch, checkWindowView } from '../shared/window-view.mjs';

const built = await build({ stdin: { resolveDir: fileURLToPath(new URL('../../', import.meta.url)),
  contents: `export * from './benchmarks/adapters/window-comparison.mjs';
    export { flush } from '@solidjs/signals';` },
  bundle: true, platform: 'neutral', format: 'cjs', write: false, target: 'es2020',
  conditions: process.execArgv.includes('--conditions=development') ? ['development'] : ['default'] });
const module = { exports: {} };
new Function('module', 'exports', 'require', built.outputFiles[0].text)(module, module.exports, createRequire(import.meta.url));
const { createWindowComparison, windowArms, flush } = module.exports;

function mount(arm, delayed = false) {
  const expected = coupons(100), data = {}, patches = [], callbacks = [];
  let cleaned = 0;
  const controller = createWindowComparison(arm, { setData(patch, callback) {
    const copy = JSON.parse(JSON.stringify(patch));
    applyWindowPatch(data, copy); patches.push(copy); callbacks.push(callback);
    if (!delayed) callback();
  } }, expected, 30, () => { cleaned++; });
  flush();
  return { expected, data, patches, callbacks, controller, cleaned: () => cleaned };
}

test('comparison arms preserve viewport semantics and event keys after structure, hide and offscreen writes', () => {
  for (const arm of windowArms) {
    const h = mount(arm);
    const { controller, expected, data } = h;
    assert.equal(h.patches.length, 1, `${arm} installs range and rows together`);
    checkWindowView(data, arm, expected, 0, true);
    const install = h.patches.length;
    expected[99].amount = 100;
    controller.update(100, { amount: 100 }); flush();
    if (arm === 'window-list') assert.equal(h.patches.length, install);
    checkWindowView(data, arm, expected, 0, true);
    controller.setWindow(70); flush();
    checkWindowView(data, arm, expected, 70, true);
    controller.setVisible(false); flush();
    expected[99].amount = 200; controller.update(100, { amount: 200 }); flush();
    checkWindowView(data, arm, expected, 70, false);
    controller.setWindow(0); controller.setVisible(true); flush();
    expected.unshift(expected.pop()); controller.move(100, 0); flush();
    expected[0].amount = 19; controller.update(100, { amount: 19 }); flush();
    checkWindowView(data, arm, expected, 0, true);
    expected.shift(); controller.remove(100); flush();
    if (arm === 'column-list') assert.throws(() => controller.update(100, { amount: -1 }), /Unknown list key/);
    else assert.equal(controller.update(100, { amount: -1 }), false);
    expected.push(...coupons(10, false, 100));
    controller.append(...coupons(10, false, 100)); flush();
    checkWindowView(data, arm, expected, 0, true);
    const replay = {};
    for (const patch of h.patches) applyWindowPatch(replay, patch);
    checkWindowView(replay, arm, expected, 0, true);
    assert.deepEqual(controller.rows(), expected);
    controller.dispose(); controller.dispose();
    const calls = h.patches.length;
    controller.update(1, { amount: -1 }); controller.setWindow(70); controller.setVisible(true);
    controller.append(...coupons(1, false, 200)); controller.clear(); flush();
    assert.equal(h.patches.length, calls);
    assert.equal(h.cleaned(), 1);
  }
});

test('shared full-list bridges cannot acknowledge new metadata with an old or repeated callback', () => {
  for (const arm of windowArms) {
    const h = mount(arm, true);
    h.controller.setWindow(70); h.controller.setVisible(false); h.controller.setVisible(true); flush();
    assert.equal(h.patches.length, 1);
    h.callbacks[0](); flush();
    assert.equal(h.patches.length, 2);
    h.controller.setWindow(0); flush();
    h.callbacks[0](); flush();
    assert.equal(h.patches.length, 2);
    h.callbacks[1](); flush();
    assert.equal(h.patches.length, 3);
    h.callbacks[2](); flush();
    checkWindowView(h.data, arm, h.expected, 0, true);
    h.controller.dispose();
  }
});

test('window replay verification rejects incorrect ranges, stale values and unknown paths', () => {
  const h = mount('window-list');
  assert.throws(() => checkWindowView({ ...h.data, windowStart: 1 }, 'window-list', h.expected, 0, true));
  const wrong = structuredClone(h.data);
  wrong.listData[0].amount++;
  assert.throws(() => checkWindowView(wrong, 'window-list', h.expected, 0, true));
  assert.throws(() => applyWindowPatch({}, { windowTypo: 10 }), /Unknown column view path/);
  assert.throws(() => applyWindowPatch({ listData: [] }, { 'listData[0].amount': 10 }), /Missing slot/);
  h.controller.dispose();
});
