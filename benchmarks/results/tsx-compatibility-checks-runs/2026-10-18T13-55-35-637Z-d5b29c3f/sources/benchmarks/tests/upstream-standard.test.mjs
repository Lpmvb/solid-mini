import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { mkdtemp, readFile, rm, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { buildUpstreamStandard, helloWorldSizes } from '../build-upstream-standard.mjs';
import { arms, cases, means, oracle, rounds } from '../upstream-standard/protocol.mjs';
import { verifyHashes } from '../shared/evidence.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const clone = value => JSON.parse(JSON.stringify(value));
function runModule(code, context) {
  const module = { exports: {} };
  // WeChat loads app/page CommonJS modules in separate lexical scopes. Running
  // their minified var declarations as shared global scripts corrupts closures.
  const run = vm.runInContext(`(function(module,exports,require){\n${code}\n})`, context);
  run(module, module.exports, name => { throw Error('Unexpected external module: ' + name); });
  return module.exports;
}

test('protocol preserves upstream histories, background creation, and local selection setup', () => {
  assert.equal(rounds, 3);
  assert.equal(cases.reduce((sum, item) => sum + item.steps.length, 0), 46);
  assert.deepEqual(cases[0].steps.slice(10).map(step => step.method), ['deleteAll', 'addLot', 'update', 'updateAll', 'deleteOne']);
  assert.equal(cases[1].steps[0].method, 'add2Lot');
  assert.equal(cases[3].steps[0].method, 'add2Lot2');
  assert.deepEqual(cases[4].steps.map(step => step.method), ['add2Lot', 'toggleList']);
  assert.deepEqual(cases.slice(5).map(item => item.setup), ['add', 'addLot']);
});

test('summary uses all three arithmetic samples and does not turn missing callbacks into zero', () => {
  const rows = [1, 2, 12].map((totalTime, round) => ({ arm: 'solid', case: 'small', step: 'update', round, totalTime, calls: 1 }));
  assert.equal(means(rows)[0].totalTime, 5);
  assert.throws(() => means(rows.slice(1)), /three distinct/);
  assert.throws(() => means([rows[0], rows[0], rows[1]]), /three distinct/);
  assert.equal(means(rows.map(row => ({ ...row, totalTime: null, calls: 0 })))[0].totalTime, null);
});

test('target callback timer remains distinct from the all-component completion barrier', async () => {
  const bundle = await build({ stdin: { contents: `import {install,initialControl} from './benchmarks/upstream-standard/instrument.mjs';
    install();App({__standard:initialControl()});Page({});Component({});`, resolveDir: root },
    bundle: true, write: false, format: 'cjs', platform: 'node' });
  let app, page, component, clock = 100;
  const context = vm.createContext({ Page: value => { page = value; }, Component: value => { component = value; },
    App: value => { app = value; }, getApp: () => app, Behavior: value => value,
    setTimeout, clearTimeout, Date: { now: () => clock }, wx: { nextTick: callback => setTimeout(callback, 0) } });
  runModule(bundle.outputFiles[0].text, context);
  const host = { data: {}, setData(patch, callback) { setTimeout(() => { clock = 110; callback(); }, 5); } };
  page.onLoad.call(host);
  const child = { setData(patch, callback) { setTimeout(() => { clock = 130; callback(); }, 10); } };
  component.behaviors[0].lifetimes.created.call(child);
  component.behaviors[0].lifetimes.attached.call(child);
  host.action = () => { host.setData({ value: 1 }); child.setData({ selected: true }); };
  const result = await host.__standardMeasure('action');
  assert.equal(result.totalTime, 10); assert.equal(result.setTime, 10);
  assert.equal(result.allCallbacksTime, 30); assert.equal(result.pending, 0);
  assert.equal(result.calls, 2); assert.equal(result.targetCalls, 1);
  assert(result.trace.every(call => Number.isFinite(call.end)));
});

test('sealed upstream project executes every sequential page workload with identical data and native whole-array patches', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'solid-mini-upstream-contract-'));
  try {
    const manifest = await buildUpstreamStandard(path.join(directory, 'project'));
    const appConfig = JSON.parse(await readFile(path.join(directory, 'project/miniprogram/app.json')));
    assert.equal(Object.hasOwn(appConfig, 'componentFramework'), false, 'Default baseline keeps SDK engine selection');
    await verifyHashes(root, manifest.inputs);
    await verifyHashes(path.join(directory, 'project'), manifest.artifacts);
    const nativeWxml = await readFile(path.join(root, 'benchmarks/upstream-standard/vendor/native-benchmark/src/pages/index/index.html'), 'utf8');
    for (const arm of arms) {
      assert.equal(await readFile(path.join(directory, `project/miniprogram/pages/${arm}/index.wxml`), 'utf8'), nativeWxml);
      for (const scenario of cases.filter(item => !item.setup)) {
        let definition, host;
        const app = {}, errors = [], patches = [];
        const context = vm.createContext({ console: { log() {}, warn() {}, error: (...args) => errors.push(args) },
          setTimeout, clearTimeout, queueMicrotask, Promise,
          Page(value) { definition = value; }, Component() {}, Behavior: value => value,
          App(value) { Object.assign(app, value); }, getApp: () => app, getCurrentPages: () => host ? [host] : [],
          wx: { nextTick: callback => setTimeout(callback, 0) } });
        const globals = Object.keys(context).sort();
        runModule(await readFile(path.join(directory, 'project/miniprogram/app.js'), 'utf8'), context);
        runModule(await readFile(path.join(directory, `project/miniprogram/pages/${arm}/index.js`), 'utf8'), context);
        assert.deepEqual(Object.keys(context).sort(), globals, 'Module-private symbols must not leak into shared App/Page globals');
        host = { ...definition, route: `pages/${arm}/index`, data: clone(definition.data ?? {}),
          setData(patch, callback) {
            patches.push(clone(patch));
            for (const [key, value] of Object.entries(clone(patch))) {
              const segments = key.replace(/\[(\d+)\]/g, '.$1').split('.'); let target = this.data;
              for (const part of segments.slice(0, -1)) target = target[part] ??= {};
              target[segments.at(-1)] = value;
            }
            callback?.();
          } };
        for (const name of ['createSelectorQuery', 'createIntersectionObserver', 'createMediaQueryObserver',
          'selectComponent', 'selectAllComponents', 'getTabBar', 'getPageId', 'animate', 'clearAnimation',
          'getOpenerEventChannel', 'applyAnimatedStyle', 'clearAnimatedStyle', 'setUpdatePerformanceListener',
          'getPassiveEvent', 'setPassiveEvent', 'setInitialRenderingCache']) host[name] = () => {};
        definition.onLoad.call(host, {});
        await new Promise(resolve => setTimeout(resolve, 10));
        const expected = oracle();
        for (const step of scenario.steps) {
          let timing;
          try { timing = await host.__standardMeasure(step.method); }
          catch (error) { error.message = `${arm} ${scenario.id}/${step.label}: ${error.message}`; throw error; }
          const state = expected.apply(step.method);
          for (const key of ['listData', 'listData2', 'show2']) assert.deepEqual(clone(host.data[key]), state[key], `${arm} ${scenario.id}/${step.label}/${key}`);
          assert.equal(timing.pending, 0);
          if (arm === 'native') {
            const key = step.method === 'toggleList' ? 'show2' : step.method.startsWith('add2') ? 'listData2' : 'listData';
            assert.deepEqual(Object.keys(patches.at(-1)), [key]);
            assert.equal(timing.targetCalls, 1);
          }
        }
        definition.onUnload?.call(host);
        assert.deepEqual(errors, []);
      }
    }
    const sizes = await helloWorldSizes(path.join(directory, 'hello'));
    assert.equal(sizes.length, 3);
    for (const size of sizes) await verifyHashes(path.join(directory, 'hello', size.arm), size.hashes);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('engine experiments opt in globally and reject unknown engines before creating a project', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'solid-mini-upstream-engine-'));
  try {
    const project = path.join(directory, 'glass');
    const manifest = await buildUpstreamStandard(project, { componentFramework: 'glass-easel' });
    const config = JSON.parse(await readFile(path.join(project, 'miniprogram/app.json')));
    assert.equal(config.componentFramework, 'glass-easel');
    for (const arm of arms) assert(config.pages.includes(`pages/${arm}/index`));
    await verifyHashes(project, manifest.artifacts);
    const invalid = path.join(directory, 'invalid');
    await assert.rejects(buildUpstreamStandard(invalid, { componentFramework: 'unknown' }), /Unsupported component framework/);
    await assert.rejects(access(invalid), { code: 'ENOENT' });
  } finally { await rm(directory, { recursive: true, force: true }); }
});
