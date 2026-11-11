// Logic-thread cost of one native component's lifetimes, per upstream arm, against a mock host.
// Usage: node benchmarks/run-component-lifecycle.mjs <built project> [arm...] [--count N]
// Hosts and property values are created outside the timed phases. JavaScript only.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const phases = ['attach', 'update-equal', 'update-changed', 'detach'];
const turn = () => new Promise(resolve => setImmediate(resolve));

async function sample(program, arm, count) {
  const components = [], cache = new Map();
  let app, calls = 0;
  Object.assign(globalThis, { Page() {}, Component: value => components.push(value), Behavior: value => value,
    App: value => { app = value; }, getApp: () => app, getCurrentPages: () => [],
    wx: { nextTick: callback => setImmediate(callback), reLaunch() {} } });
  function load(file) {
    file = path.resolve(file);
    if (cache.has(file)) return cache.get(file).exports;
    const module = { exports: {} }; cache.set(file, module);
    new Function('require', 'module', 'exports', readFileSync(file, 'utf8'))(
      specifier => load(path.resolve(path.dirname(file), specifier)), module, module.exports);
    return module.exports;
  }
  load(path.join(program, 'app.js'));
  load(path.join(program, `components/${arm}/index.js`));
  const card = components[0], stubs = {};
  for (const name of ['createSelectorQuery', 'createIntersectionObserver', 'createMediaQueryObserver', 'selectComponent',
    'selectAllComponents', 'getTabBar', 'animate', 'clearAnimation', 'getOpenerEventChannel', 'applyAnimatedStyle',
    'clearAnimatedStyle', 'setUpdatePerformanceListener', 'getPassiveEvent', 'setPassiveEvent', 'setInitialRenderingCache',
    'getRelationNodes', 'selectOwnerComponent', 'triggerEvent']) stubs[name] = () => {};
  const info = (id, amount) => ({ id, type: '快车', city: '北京', limit: '早高峰', amount, valid: true, date: '2020-1-1' });
  const life = (target, name) => {
    for (const behavior of card.behaviors ?? []) (behavior.lifetimes?.[name] ?? behavior[name])?.call(target);
    (card.lifetimes?.[name] ?? card[name])?.call(target);
  };
  const observers = [...Object.values(card.observers ?? {}), card.properties?.info?.observer].filter(value => typeof value === 'function');
  const result = {};
  for (let round = 0; round < 3; round++) {
    const hosts = Array.from({ length: count }, (_, id) => {
      const properties = { info: info(id, 1) };
      return { data: { ...card.data, ...properties }, properties, getPageId: () => 'page', groupSetData(run) { run(); },
        setData(patch, callback) { calls++; if (callback) setImmediate(() => callback.call(this)); }, ...stubs, ...card.methods };
    });
    const next = [hosts.map((_, id) => info(id, 1)), hosts.map((_, id) => info(id, 2))];
    const time = async (phase, run) => {
      calls = 0;
      const start = performance.now();
      for (let i = 0; i < count; i++) run(hosts[i], i);
      await turn(); await turn();
      result[phase] = { ms: performance.now() - start, calls };
    };
    await time('attach', host => { life(host, 'created'); life(host, 'attached'); });
    for (const [index, phase] of ['update-equal', 'update-changed'].entries()) await time(phase, (host, i) => {
      const value = host.properties.info = host.data.info = next[index][i];
      for (const observer of observers) observer.call(host, value);
    });
    await time('detach', host => life(host, 'detached'));
  }
  return result;
}

if (process.send) {
  const [program, arm, count] = process.argv.slice(2);
  process.send(await sample(program, arm, Number(count)));
} else {
  const args = process.argv.slice(2), at = args.indexOf('--count');
  const count = at === -1 ? 1000 : Number(args.splice(at, 2)[1]);
  const [program, ...arms] = args;
  const table = {};
  for (const arm of arms.length ? arms : ['vue', 'solid', 'solid-tsx']) {
    const runs = [];
    for (let i = 0; i < 9; i++) runs.push(await new Promise((resolve, reject) => {
      const child = fork(fileURLToPath(import.meta.url), [path.join(program, 'miniprogram'), arm, String(count)]);
      child.once('message', resolve); child.once('error', reject);
      child.once('exit', code => code && reject(new Error(`${arm} exited with ${code}`)));
    }));
    for (const phase of phases) {
      const values = runs.map(run => run[phase].ms).sort((a, b) => a - b);
      (table[phase] ??= {})[arm] = `${(values[4] * 1000 / count).toFixed(2)} µs, ${runs[0][phase].calls} calls`;
    }
  }
  console.log(`Third warm round, median of 9 processes, per component (${count} components)`);
  console.table(table);
}
