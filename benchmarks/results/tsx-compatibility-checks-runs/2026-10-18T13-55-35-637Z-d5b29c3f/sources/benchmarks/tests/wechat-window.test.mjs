import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { applyWindowPatch } from '../shared/window-view.mjs';
import { canonicalColumnView } from '../shared/column-view.mjs';
import { wechatWindowArms, windowFixture, windowSteps, applyWindowOperation,
  checkWindowSnapshot, checkWindowTrace } from '../shared/wechat-window.mjs';

const copy = value => JSON.parse(JSON.stringify(value));
async function page(arm) {
  const built = await build({ bundle: true, platform: 'neutral', format: 'cjs', write: false,
    conditions: process.execArgv.includes('--conditions=development') ? ['development'] : ['default'],
    stdin: { contents: `import {registerWindowPage} from './adapters/wechat-window.mjs';
      import {installWindowPage} from './wechat-window-driver.mjs';
      installWindowPage(registerWindowPage,${JSON.stringify(arm)});`,
      resolveDir: fileURLToPath(new URL('../', import.meta.url)), loader: 'js' } });
  let definition, host;
  vm.runInNewContext(built.outputFiles[0].text, {
    Page(value) { definition = value; }, console, setTimeout, clearTimeout, queueMicrotask,
    wx: { nextTick: queueMicrotask, getPerformance: () => ({ now: () => performance.now() }),
      pageScrollTo({ scrollTop, success }) {
        queueMicrotask(() => { host.onPageScroll({ scrollTop }); success(); });
      } },
  });
  host = { ...definition, data: {}, setData(patch, callback) {
    applyWindowPatch(this.data, copy(patch)); queueMicrotask(() => callback?.());
  }, createSelectorQuery() {
    const selections = [];
    return { select(selector) { selections.push(selector); return this; },
      selectAll(selector) { selections.push(selector); return this; }, fields() { return this; },
      boundingClientRect() { return this; },
      exec(callback) {
        const data = host.data, rows = canonicalColumnView(data, arm === 'column-list');
        const rendered = data.windowVisible ? rows : [];
        const node = dataset => ({ dataset, width: 300, height: 32 });
        callback(selections.map(selector => {
          if (selector === '#window-summary') return node({ start: data.windowStart, end: data.windowEnd,
            total: data.windowTotal, visible: data.windowVisible, count: rows.length });
          if (selector === '.window-row') return rendered.map(node);
          if (selector === '#window-before') return arm === 'window-list' && data.windowVisible ? { height: data.windowStart * 32 } : null;
          if (selector === '#window-after') return arm === 'window-list' && data.windowVisible ? { height: (data.windowTotal - data.windowEnd) * 32 } : null;
          return rendered.filter(row => selector === '.window-high' ? row.amount >= 20 : row.amount < 20)
            .map(row => node({ id: row.id, amount: row.amount }));
        }));
      } };
  } };
  host.onLoad({}); host.onReady({});
  return host;
}

for (const arm of wechatWindowArms) {
  test(`${arm}: window driver normalizes SDK fixtures, validates all steps and native event routing, then unloads`, async () => {
    const host = await page(arm);
    const state = { rows: windowFixture(100), start: 0, visible: true }, replay = {};
    const check = async (id, measurement) => {
      checkWindowSnapshot(copy(await host.windowSnapshot()), arm, state);
      checkWindowTrace(copy(measurement), arm, state, replay, id);
    };
    try {
      await check('install', await host.windowMeasure(state.rows, true));
      for (const step of windowSteps(100).filter(s => s.id !== 'clear')) {
        applyWindowOperation(state, step.operation);
        await check(step.id, await host.windowMeasure(step.operation));
      }
      // These are protocol fixtures; only the simulator run proves native scroll.
      for (const start of [1, state.rows.length - 30]) {
        const trace = copy(await host.windowNativeScroll(start * 32));
        assert.equal(trace.scrollEvents.at(-1).start, start);
        state.start = start; await check('native', trace);
      }
      const valid = copy(await host.windowSnapshot());
      const stale = copy(valid); stale.summary.dataset.start--;
      assert.throws(() => checkWindowSnapshot(stale, arm, state), /metadata/);
      const wrongRow = copy(valid); wrongRow.rows[0].dataset.amount++;
      assert.throws(() => checkWindowSnapshot(wrongRow, arm, state), /WXML row/);
      const wrongBranch = copy(valid); wrongBranch.high = [];
      assert.throws(() => checkWindowSnapshot(wrongBranch, arm, state), /high count/);
      const badRange = { ...copy(host.windowTrace(0, 0)), patches: ['{"windowStart":0}'], calls: 1, bytes: 17 };
      assert.throws(() => checkWindowTrace(badRange, arm, state, copy(replay), 'fixture'));
      const clear = { type: 'clear' };
      applyWindowOperation(state, clear);
      await check('clear', await host.windowMeasure(clear));
      const count = host.__window.calls;
      const retained = host.windowAct.bind(host);
      host.onUnload();
      retained({ type: 'update', key: 1, patch: { amount: -1 } });
      host.onPageScroll({ scrollTop: 64 });
      await host.windowSettle();
      assert.equal(host.__window.calls, count);
    } finally { host.onUnload(); }
  });
}
