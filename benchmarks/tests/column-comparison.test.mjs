import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { applyColumnPatch, canonicalColumnView } from '../shared/column-view.mjs';
import { coupons } from '../shared/workloads.mjs';
import { columnArms, columnCases, columnFixture, columnOperation, applyColumnOperation,
  checkPatchShape } from '../shared/column-cases.mjs';

const bundle = await build({ stdin: { resolveDir: fileURLToPath(new URL('../../', import.meta.url)),
  contents: `export { registerPage } from './benchmarks/adapters/column-comparison.mjs';
    export { flush } from '@solidjs/signals';` },
bundle: true, platform: 'neutral', format: 'cjs', target: 'es2020', write: false,
conditions: process.execArgv.includes('--conditions=development') ? ['development'] : ['default'] });
const module = { exports: {} };
new Function('module', 'exports', 'require', bundle.outputFiles[0].text)(module, module.exports, createRequire(import.meta.url));
const { registerPage, flush } = module.exports;

for (const arm of columnArms) {
  test(`${arm.name}: every render scenario matches its patch contract and independent model`, () => {
    let definition;
    const previous = globalThis.Page;
    globalThis.Page = page => { definition = page; };
    try { registerPage(arm.name); } finally { globalThis.Page = previous; }
    const patches = [];
    const host = { ...definition, data: structuredClone(definition.data ?? {}), setData(patch, callback) {
      const json = JSON.stringify(patch);
      patches.push(json);
      applyColumnPatch(this.data, JSON.parse(json));
      callback?.();
    } };
    host.onLoad({});
    flush();
    try {
      for (const scenario of columnCases) {
        const initial = columnFixture(scenario.n);
        host.resetBenchmark(initial);
        flush();
        patches.length = 0;
        const operation = columnOperation(scenario);
        host.applyBenchmark(operation);
        flush();
        checkPatchShape(arm, scenario, patches);
        assert.deepEqual(canonicalColumnView(host.data, arm.split),
          applyColumnOperation(structuredClone(initial), operation), scenario.id);
      }
    } finally { host.onUnload(); }
  });
}

for (const arm of ['public-loop', 'public-whole', 'column-sparse', 'column-columns', 'column-whole']) {
  test(`${arm}: structural sequences preserve event order and retained methods stop on unload`, () => {
    let definition;
    const previous = globalThis.Page;
    globalThis.Page = page => { definition = page; };
    try { registerPage(arm); } finally { globalThis.Page = previous; }
    const patches = [];
    const host = { ...definition, data: structuredClone(definition.data ?? {}), setData(patch, callback) {
      const copy = JSON.parse(JSON.stringify(patch));
      patches.push(copy);
      applyColumnPatch(this.data, copy);
      callback?.();
    } };
    const expected = coupons(2);
    host.onLoad({});
    flush();
    host.resetBenchmark(expected);
    flush();
    const split = arm.startsWith('column-');
    const extra = coupons(1, false, 2);
    host.applyBenchmark({ type: 'append', rows: extra });
    expected.push(...extra);
    flush();
    host.applyBenchmark({ type: 'remove' });
    expected.shift();
    flush();
    host.applyBenchmark({ type: 'move' });
    expected.push(expected.shift());
    flush();
    host.applyBenchmark({ type: 'hot', count: 1 });
    expected[0].amount++;
    flush();
    assert.deepEqual(canonicalColumnView(host.data, split), expected);
    host.applyBenchmark({ type: 'metadata', count: 1 });
    expected[0].city += '!';
    flush();
    assert.deepEqual(canonicalColumnView(host.data, split), expected);
    host.applyBenchmark({ type: 'clear' });
    flush();
    host.applyBenchmark({ type: 'move' });
    flush();
    assert.deepEqual(canonicalColumnView(host.data, split), []);
    const retained = host.applyBenchmark.bind(host);
    host.onUnload();
    host.onUnload();
    const count = patches.length;
    retained({ type: 'hot', count: 1 });
    flush();
    assert.equal(patches.length, count);
  });
}
