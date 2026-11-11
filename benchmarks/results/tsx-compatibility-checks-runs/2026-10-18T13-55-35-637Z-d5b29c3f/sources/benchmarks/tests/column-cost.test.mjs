import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { applyWindowPatch } from '../shared/window-view.mjs';
import { canonicalColumnView } from '../shared/column-view.mjs';
import { applyWindowOperation } from '../shared/wechat-window.mjs';
import { columnCostArms, costFixture, costSteps, checkCostSample } from '../shared/wechat-column-cost.mjs';

const copy = value => JSON.parse(JSON.stringify(value));
async function page(descriptor) {
  const built = await build({ bundle: true, platform: 'neutral', format: 'cjs', write: false,
    conditions: process.execArgv.includes('--conditions=development') ? ['development'] : ['default'],
    stdin: { contents: `import {installColumnCostPage,registerNativeCostPage} from './wechat-column-cost-driver.mjs';
      import {registerWindowPage} from './adapters/wechat-window.mjs';
      installColumnCostPage(${descriptor.framework ? `()=>registerWindowPage(${JSON.stringify(descriptor.framework)})`
        : `()=>registerNativeCostPage(${descriptor.split})`},${JSON.stringify(descriptor.name)});`,
      resolveDir: fileURLToPath(new URL('../', import.meta.url)), loader: 'js' } });
  let definition;
  vm.runInNewContext(built.outputFiles[0].text, {
    Page(value) { definition = value; }, console, setTimeout, clearTimeout, queueMicrotask,
    wx: { nextTick: queueMicrotask, getPerformance: () => ({ now: () => performance.now() }) },
  });
  const host = { ...definition, data: {}, setData(patch, callback) {
    applyWindowPatch(this.data, copy(patch)); queueMicrotask(() => callback?.());
  }, createSelectorQuery() {
    const selectors = [];
    return { select(s) { selectors.push(s); return this; },
      selectAll(s) { selectors.push(s); return this; }, fields() { return this; },
      boundingClientRect() { return this; },
      exec(callback) {
        const data = host.data, rows = canonicalColumnView(data, descriptor.split);
        const rendered = data.windowVisible ? rows : [];
        const node = dataset => ({ dataset, width: 300, height: 32 });
        callback(selectors.map(selector => {
          if (selector === '#window-summary') return node({ start: data.windowStart, end: data.windowEnd,
            total: data.windowTotal, visible: data.windowVisible, count: rows.length });
          if (selector === '.window-row') return rendered.map(node);
          if (selector === '.window-high' || selector === '.window-low') {
            return descriptor.branches
              ? rendered.filter(row => selector === '.window-high' ? row.amount >= 20 : row.amount < 20)
                .map(row => node({ id: row.id, amount: row.amount })) : [];
          }
          return null;
        }));
      } };
  } };
  host.onLoad({}); host.onReady({});
  return host;
}

test('native and framework cost controls agree on all patches, views and callback boundaries', async () => {
  const traces = new Map();
  for (const descriptor of columnCostArms) {
    const host = await page(descriptor);
    const state = { rows: costFixture(100), start: 0, visible: true }, replay = {};
    const accept = async (id, measurement) => {
      const trace = copy(measurement), snapshot = copy(await host.windowSnapshot());
      checkCostSample(snapshot, trace, descriptor, state, replay, id);
      traces.set(`${descriptor.name}/${id}`, JSON.parse(trace.patches[0]));
      const wrongRow = copy(snapshot);
      if (wrongRow.rows.length) {
        wrongRow.rows[0].dataset.amount++;
        assert.throws(() => checkCostSample(wrongRow, trace, descriptor, state, copy(replay), id), /Row 0/);
      }
      const wrongTiming = copy(trace);
      wrongTiming.submissions[0].nativeMs += 1;
      assert.throws(() => checkCostSample(snapshot, wrongTiming, descriptor, state, copy(replay), id),
        /Separate native/);
      const wrongBranch = copy(snapshot);
      wrongBranch.high.push({ dataset: { id: -1, amount: 20 }, width: 300, height: 32 });
      assert.throws(() => checkCostSample(wrongBranch, trace, descriptor, state, copy(replay), id), /high count/);
    };
    try {
      await accept('install', await host.windowMeasure(state.rows, true));
      for (const step of costSteps) {
        applyWindowOperation(state, step.operation);
        await accept(step.id, await host.windowMeasure(step.operation));
      }
      const calls = host.__window.calls;
      host.onUnload();
      host.windowAct({ type: 'update', key: 1, patch: { amount: -1 } });
      await host.windowSettle();
      assert.equal(host.__window.calls, calls);
    } finally { host.onUnload(); }
  }
  for (const id of ['install', ...costSteps.map(step => step.id)]) {
    for (const split of [false, true]) {
      const arms = columnCostArms.filter(arm => arm.split === split);
      for (const arm of arms) assert.deepEqual(traces.get(`${arm.name}/${id}`), traces.get(`${arms[0].name}/${id}`));
    }
    if (!['install', 'visible-one', 'hidden-one'].includes(id)) {
      for (const arm of columnCostArms) assert.deepEqual(traces.get(`${arm.name}/${id}`), traces.get(`native-flat/${id}`));
    }
  }
});
