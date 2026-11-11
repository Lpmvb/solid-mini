import assert from 'node:assert/strict';
import vm from 'node:vm';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { cases, oracle } from '../upstream-standard/protocol.mjs';

const clone = value => JSON.parse(JSON.stringify(value));
const pause = () => new Promise(resolve => setTimeout(resolve, 0));

function guest(program) {
  const pages = [], components = [], errors = [], cache = new Map();
  let app, page;
  const context = vm.createContext({ Page: value => pages.push(value), Component: value => components.push(value),
    Behavior: value => value, App: value => { app = value; }, getApp: () => app,
    getCurrentPages: () => page ? [page] : [], setTimeout, clearTimeout, queueMicrotask,
    wx: { nextTick: callback => setTimeout(callback, 0) },
    console: { log() {}, warn() {}, error: (...args) => errors.push(args) } });
  function load(file) {
    file = path.resolve(file);
    if (cache.has(file)) return cache.get(file).exports;
    const module = { exports: {} }; cache.set(file, module);
    const run = vm.runInContext(`(function(require,module,exports){\n${readFileSync(file, 'utf8')}\n})`, context, { filename: file });
    run(specifier => {
      assert(specifier.startsWith('.'), 'Unexpected external: ' + specifier);
      return load(path.resolve(path.dirname(file), specifier));
    }, module, module.exports);
    return module.exports;
  }
  function host(properties = {}) {
    const patches = [], callbacks = [];
    const target = { data: {}, properties: vm.runInContext(`JSON.parse(${JSON.stringify(JSON.stringify(properties))})`, context),
      setData(patch, callback) {
        const copy = clone(patch); patches.push(copy);
        for (const [key, value] of Object.entries(copy)) {
          const parts = key.replace(/\[(\d+)\]/g, '.$1').split('.'); let data = this.data;
          for (const part of parts.slice(0, -1)) data = data[part] ??= {};
          data[parts.at(-1)] = value;
        }
        callbacks.push(callback);
        setTimeout(() => { const done = callbacks.shift(); done?.(); }, 0);
      } };
    for (const name of ['createSelectorQuery', 'createIntersectionObserver', 'createMediaQueryObserver',
      'selectComponent', 'selectAllComponents', 'getTabBar', 'getPageId', 'animate', 'clearAnimation',
      'getOpenerEventChannel', 'applyAnimatedStyle', 'clearAnimatedStyle', 'setUpdatePerformanceListener',
      'getPassiveEvent', 'setPassiveEvent', 'setInitialRenderingCache']) target[name] = () => {};
    return { target, patches, callbacks };
  }
  load(path.join(program, 'app.js'));
  load(path.join(program, 'pages/solid-tsx/index.js'));
  load(path.join(program, 'components/solid-tsx/index.js'));
  return { pages, components, errors, host, get app() { return app; },
    setPage(value) { page = value; } };
}

export async function exerciseUpstreamTSX(project, onStep = async () => {}) {
  const program = path.join(project, 'miniprogram');
  const wxml = await readFile(path.join(program, 'pages/solid-tsx/index.wxml'), 'utf8');
  const templates = new Map([...wxml.matchAll(/<template name="([^"]+)">([\s\S]*?)<\/template>/g)]
    .flatMap(([, name, body]) => {
      // Only standalone row templates bind a direct slot; inlined list paths are handled below.
      const slot = /<coupon-card\s+info="{{([A-Za-z_$][\w$]*)}}"/.exec(body)?.[1];
      return slot && slot !== 'item' ? [[name, slot]] : [];
    }));
  // Static native rows omit their template name; locate their actual compiled prop slot.
  const nativeLists = new Map([...wxml.matchAll(/<template name="([^"]+)">([\s\S]*?)<\/template>/g)]
    .flatMap(([, name, body]) => {
      const slots = [...body.matchAll(/<block wx:for="{{(\w+)\.items}}" wx:key="k"><coupon-card\s+info="{{item\.(\w+)}}"/g)]
        .map(([, list, slot]) => [list, slot]);
      // Keyed rows are the list binding's own items, passed whole.
      for (const [, list] of body.matchAll(/<block wx:for="{{(\w+)}}" wx:key="\w+"><coupon-card\s+info="{{item}}"/g)) slots.push([list, null]);
      return slots.length ? [[name, slots]] : [];
    }));
  assert(templates.size || nativeLists.size, 'Actual compiled coupon prop bindings must be located');
  function rendered(value, result = []) {
    if (!value || typeof value !== 'object') return result;
    if (templates.has(value.t)) result.push(clone(value[templates.get(value.t)]));
    for (const [list, slot] of nativeLists.get(value.t) ?? []) {
      for (const row of (slot === null ? value[list] : value[list]?.items) ?? []) result.push(clone(slot === null ? row : row[slot]));
    }
    for (const item of Object.values(value)) rendered(item, result);
    return result;
  }
  const results = [];
  for (const scenario of cases) {
    const g = guest(program), definition = g.pages[0], page = g.host();
    Object.assign(page.target, definition); g.setPage(page.target);
    definition.onLoad.call(page.target, {});
    for (let i = 0; i < 20 && (!page.target.data.__sm || g.app.__standard.pending); i++) await pause();
    assert(page.target.data.__sm); assert.equal(g.app.__standard.pending, 0);
    const expected = oracle();
    const steps = [...(scenario.setup ? [{ method: scenario.setup, label: 'setup' }] : []), ...scenario.steps];
    let child;
    for (const step of steps) {
      if (step.component) {
        const info = clone(expected.state.listData[0]), component = g.components[0];
        child = g.host({ info }); Object.assign(child.target, component.methods);
        for (const behavior of component.behaviors ?? []) behavior.lifetimes?.created?.call(child.target);
        component.lifetimes.attached.call(child.target);
        for (const behavior of component.behaviors ?? []) behavior.lifetimes?.attached?.call(child.target);
        for (let i = 0; i < 20 && g.app.__standard.pending; i++) await pause();
      }
      const before = page.patches.length;
      const timing = clone(await page.target.__standardMeasure(step.method, !!step.component));
      const state = expected.apply(step.method);
      for (const key of ['listData', 'listData2', 'show2']) assert.deepEqual(clone(page.target.__standardModel()[key]), state[key]);
      assert.deepEqual(rendered(page.target.data.__sm), state.show2 ? state.listData2 : state.listData,
        scenario.id + '/' + step.label + ': every rendered native component prop, in order');
      assert.equal(timing.pending, 0);
      assert(timing.trace.every(call => Number.isFinite(call.end)));
      if (step.component) {
        assert.equal(page.patches.length, before, 'Local selection must not write page data');
        assert.equal(child.target.__standardSelected(), true);
        assert.equal(timing.targetCalls, 1);
        assert(timing.trace.every(call => call.kind === 'component' && call.target));
      }
      const row = { case: scenario.id, step: step.label, rows: rendered(page.target.data.__sm).length,
        model: clone(page.target.__standardModel()), rendered: rendered(page.target.data.__sm),
        localSelection: !!step.component, callbacksComplete: timing.pending === 0 };
      results.push(row); await onStep(row);
    }
    if (child) {
      const retained = child.target.toggleSelect;
      g.components[0].lifetimes.detached.call(child.target);
      for (const behavior of g.components[0].behaviors ?? []) behavior.lifetimes?.detached?.call(child.target);
      assert.equal(child.target.toggleSelect, undefined);
      const count = child.patches.length; retained(); await pause(); assert.equal(child.patches.length, count);
    }
    definition.onUnload.call(page.target);
    assert.equal(page.target.add, undefined); assert.equal(page.target.__standardModel, undefined);
    const count = page.patches.length; await pause(); assert.equal(page.patches.length, count);
    assert.equal(page.callbacks.length, 0); assert.equal(g.app.__standard.pending, 0); assert.deepEqual(g.errors, []);
  }
  return { steps: results.length, scenarios: cases.length, rows: results.reduce((sum, row) => sum + row.rows, 0),
    localSelections: results.filter(row => row.localSelection).length, results };
}
