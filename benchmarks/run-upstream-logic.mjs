// Logic-thread cost of the upstream coupon protocol, per arm, against a mock host.
// Usage: node benchmarks/run-upstream-logic.mjs <built project> [arm...] [--samples N]
// The mock creates, updates and detaches one native component per visible row, as the
// native tree would. It measures JavaScript only: no WXML, transport, or view rendering.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { oracle } from './upstream-standard/protocol.mjs';

const steps = ['addLot', 'update', 'updateAll', 'deleteOne', 'addLot', 'addLot', 'addLot', 'addLot', 'deleteAll'];
const labels = ['create-1000', 'update-1', 'update-all', 'delete-1', 'add-2000', 'add-3000', 'add-4000', 'add-5000', 'delete-all'];
const turn = () => new Promise(resolve => setImmediate(resolve));

async function sample(program, arm) {
  const pages = [], components = [], cache = new Map();
  let app, page, callbacks = 0, calls = 0, bytes = 0, encode = false;
  Object.assign(globalThis, { Page: value => pages.push(value), Component: value => components.push(value),
    Behavior: value => value, App: value => { app = value; }, getApp: () => app,
    getCurrentPages: () => page ? [page] : [], wx: { nextTick: callback => setImmediate(callback), reLaunch() {} } });
  function load(file) {
    file = path.resolve(file);
    if (cache.has(file)) return cache.get(file).exports;
    const module = { exports: {} }; cache.set(file, module);
    new Function('require', 'module', 'exports', readFileSync(file, 'utf8'))(
      specifier => load(path.resolve(path.dirname(file), specifier)), module, module.exports);
    return module.exports;
  }
  function host(definition, properties) {
    const target = { data: { ...definition.data, ...properties }, properties,
      setData(patch, callback) {
        calls++; callbacks++;
        if (encode) bytes += Buffer.byteLength(JSON.stringify(patch));
        setImmediate(() => { callbacks--; callback?.call(target); });
      },
      getPageId: () => 'page', groupSetData(run) { run(); }, triggerEvent() {} };
    for (const name of ['createSelectorQuery', 'createIntersectionObserver', 'createMediaQueryObserver',
      'selectComponent', 'selectAllComponents', 'getTabBar', 'animate', 'clearAnimation',
      'getOpenerEventChannel', 'applyAnimatedStyle', 'clearAnimatedStyle', 'setUpdatePerformanceListener',
      'getPassiveEvent', 'setPassiveEvent', 'setInitialRenderingCache', 'getRelationNodes', 'selectOwnerComponent']) target[name] = () => {};
    Object.assign(target, definition.methods);
    return target;
  }
  const life = (definition, target, name, ...args) => {
    for (const behavior of definition.behaviors ?? []) (behavior.lifetimes?.[name] ?? behavior[name])?.apply(target, args);
    (definition.lifetimes?.[name] ?? definition[name])?.apply(target, args);
  };
  async function settle() {
    for (let quiet = 0; quiet < 2;) { await turn(); quiet = callbacks ? 0 : quiet + 1; }
  }
  load(path.join(program, 'app.js'));
  load(path.join(program, `pages/${arm}/index.js`));
  load(path.join(program, `components/${arm}/index.js`));
  const definition = pages[0], card = components[0];
  page = host(definition, {});
  definition.onLoad.call(page, {});
  await settle();
  const expected = oracle(), mounted = new Map(), result = {};
  for (const [index, method] of steps.entries()) {
    calls = 0;
    const start = performance.now();
    page[method]();
    await settle();
    const action = performance.now();
    const rows = expected.apply(method).listData, keep = new Set(rows.map(row => row.id));
    for (const [id, child] of mounted) {
      if (keep.has(id)) continue;
      life(card, child.target, 'detached'); mounted.delete(id);
    }
    for (const row of rows) {
      const text = JSON.stringify(row), child = mounted.get(row.id);
      if (!child) {
        const target = host(card, { info: JSON.parse(text) });
        life(card, target, 'created'); life(card, target, 'attached');
        mounted.set(row.id, { target, text });
      } else if (child.text !== text) {
        child.text = text;
        const info = child.target.properties.info = child.target.data.info = JSON.parse(text);
        for (const observer of Object.values(card.observers ?? {})) observer.call(child.target, info);
        const declared = card.properties?.info?.observer;
        if (typeof declared === 'function') declared.call(child.target, info);
      }
    }
    await settle();
    const end = performance.now();
    result[labels[index]] = { page: action - start, components: end - action, calls };
  }
  encode = true;
  return result;
}

if (process.send || process.argv[2] === '--single') {
  const [program, arm] = process.argv.slice(process.send ? 2 : 3);
  const result = await sample(program, arm);
  if (process.send) process.send(result); else console.table(result);
} else {
  const args = process.argv.slice(2), at = args.indexOf('--samples');
  const samples = at === -1 ? 9 : Number(args.splice(at, 2)[1]);
  const [program, ...arms] = args;
  const median = values => values.sort((a, b) => a - b)[values.length >> 1];
  const table = {};
  for (const arm of arms.length ? arms : ['vue', 'solid', 'solid-tsx']) {
    const runs = [];
    for (let i = 0; i < samples; i++) {
      runs.push(await new Promise((resolve, reject) => {
        const child = fork(fileURLToPath(import.meta.url), [path.join(program, 'miniprogram'), arm]);
        child.once('message', resolve); child.once('error', reject);
        child.once('exit', code => code && reject(new Error(`${arm} exited with ${code}`)));
      }));
    }
    for (const label of labels) {
      const cell = field => median(runs.map(run => run[label][field]));
      (table[label] ??= {})[arm] = `${(cell('page') + cell('components')).toFixed(1)} (${cell('page').toFixed(1)}+${cell('components').toFixed(1)}) ${cell('calls')}c`;
    }
  }
  console.table(table);
}
