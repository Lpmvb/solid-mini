import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { initialState, mutate, scenarios, coupons } from './shared/workloads.mjs';
const framework = process.argv[2];
const require = createRequire(import.meta.url);
const adapter = require(process.env.BENCH_GENERATED_NODE
  ? path.join(process.env.BENCH_GENERATED_NODE, `${framework}.cjs`)
  : `./.generated/node/${framework}.cjs`);
let pageDefinition; let componentDefinition;
globalThis.Page = definition => { pageDefinition = definition; };
globalThis.Component = definition => { componentDefinition = definition; };
const nativeMethods = ['createSelectorQuery','createIntersectionObserver','createMediaQueryObserver',
  'selectComponent','selectAllComponents','getTabBar','getPageId','animate','clearAnimation',
  'getOpenerEventChannel','applyAnimatedStyle','clearAnimatedStyle','setUpdatePerformanceListener',
  'getPassiveEvent','setPassiveEvent','setInitialRenderingCache','triggerEvent','selectOwnerComponent','getRelationNodes'];
function makeHost(definition, component = false, holdCallbacks = false) {
  let stats = { calls: 0, bytes: 0, pending: 0, peak: 0 };
  const callbacks = [];
  const host = { ...definition, ...(definition.methods ?? {}),
    data: JSON.parse(JSON.stringify(definition.data ?? {})),
    properties: component ? { info: coupons(1)[0] } : undefined,
    setData(patch, callback) {
      const json = JSON.stringify(patch);
      stats.calls++; stats.bytes += Buffer.byteLength(json, 'utf8'); stats.pending++;
      stats.peak = Math.max(stats.peak, stats.pending);
      Object.assign(this.data, JSON.parse(json));
      const done = () => { stats.pending--; callback?.(); };
      if (holdCallbacks) callbacks.push(done); else queueMicrotask(done);
    },
  };
  if (component) Object.assign(host.data, host.properties);
  for (const name of nativeMethods) host[name] = () => {};
  return { host, stats: () => stats, async release() {
    while (callbacks.length) { callbacks.shift()(); await settle(); }
    assert.equal(stats.pending, 0);
  }, reset() {
    assert.equal(stats.pending, 0); stats = { calls: 0, bytes: 0, pending: 0, peak: 0 };
  } };
}
// setImmediate gives all queued reactive + callback microtasks a common barrier.
const settle = () => new Promise(resolve => setImmediate(resolve));
async function callbackStress() {
  adapter.registerPage();
  const mock = makeHost(pageDefinition, false, true); const { host } = mock;
  host.onLoad?.({}); await settle(); await mock.release();
  host.resetBenchmark(initialState(100)); await settle(); await mock.release(); mock.reset();
  const expected = initialState(100);
  for (let i = 0; i < 20; i++) {
    host.applyBenchmark({ type: 'one' }); mutate(expected, { type: 'one' }); await settle();
  }
  const beforeRelease = { ...mock.stats() };
  await mock.release();
  assert.deepEqual(host.data, expected, `${framework}/held-callback final data`);
  const result = { framework, operations: 20, beforeRelease, final: mock.stats(), finalDataVerified: true };
  host.onUnload?.(); await settle();
  return result;
}
async function runCase(scenario) {
  adapter.registerPage();
  const mock = makeHost(pageDefinition); const { host } = mock;
  host.onLoad?.({}); await settle();
  host.resetBenchmark(initialState(scenario.foreground, scenario.background)); await settle();
  const expected = initialState(scenario.foreground, scenario.background);
  mock.reset();
  const start = performance.now();
  for (const operation of scenario.operations) { host.applyBenchmark(operation); await settle(); }
  const milliseconds = performance.now() - start;
  assert.equal(mock.stats().pending, 0);
  for (const operation of scenario.operations) mutate(expected, operation);
  assert.deepEqual(host.data, expected, `${framework}/${scenario.id} final data`);
  const result = { id: scenario.id, milliseconds, ...mock.stats() };
  host.onUnload?.(); await settle();
  return result;
}
async function localComponent() {
  adapter.registerComponent();
  const mock = makeHost(componentDefinition, true); const { host } = mock;
  (componentDefinition.lifetimes?.attached ?? componentDefinition.attached)?.call(host);
  await settle(); mock.reset();
  const start = performance.now(); host.toggleSelect(); await settle();
  const milliseconds = performance.now() - start;
  assert.equal(host.data.selected, true); assert.equal(mock.stats().pending, 0);
  const result = { id: 'component-toggle', milliseconds, ...mock.stats() };
  (componentDefinition.lifetimes?.detached ?? componentDefinition.detached)?.call(host);
  return result;
}
if (process.argv.includes('--stress')) {
  console.log(JSON.stringify(await callbackStress()));
} else {
const warmups = Number(process.env.BENCH_WARMUPS ?? 3);
const samples = Number(process.env.BENCH_SAMPLES ?? 15);
const results = [];
for (let round = -warmups; round < samples; round++) {
  // Rotate case order to reduce systematic late-case/GC bias.
  const offset = (round + warmups) % scenarios.length;
  const ordered = [...scenarios.slice(offset), ...scenarios.slice(0, offset)];
  for (const scenario of ordered) {
    const result = await runCase(scenario);
    if (round >= 0) results.push({ round, ...result });
  }
  const component = await localComponent();
  if (round >= 0) results.push({ round, ...component });
}
console.log(JSON.stringify({ framework, warmups, samples, results }));
}
