import { initialState, mutate, scenarios } from './shared/workloads.mjs';
function tracker() {
  const perf = wx.getPerformance?.();
  const now = () => perf?.now ? perf.now() : Date.now();
  let stats = { calls: 0, bytes: 0, pending: 0, peak: 0, lastCallback: 0 };
  const byteLength = value => {
    let n = 0;
    for (let i = 0; i < value.length; i++) {
      const code = value.charCodeAt(i);
      n += code < 0x80 ? 1 : code < 0x800 ? 2 : code >= 0xd800 && code <= 0xdbff ? (i++, 4) : 3;
    }
    return n;
  };
  return {
    now, clock: perf?.now ? 'wx.getPerformance().now' : 'Date.now',
    read: () => ({ ...stats }),
    reset() { if (stats.pending) throw new Error('Native updates still in flight'); stats = { calls: 0, bytes: 0, pending: 0, peak: 0, lastCallback: 0 }; },
    wrap(host) {
      const original = host.setData;
      host.setData = function(patch, callback) {
        stats.calls++; stats.bytes += byteLength(JSON.stringify(patch)); stats.pending++;
        stats.peak = Math.max(stats.peak, stats.pending);
        return original.call(this, patch, (...args) => {
          stats.pending--; stats.lastCallback = now(); callback?.apply(this, args);
        });
      };
    },
    async settle() {
      const start = now();
      // Require two quiet timer/nextTick turns, including child component mounts.
      let quiet = 0;
      while (quiet < 2) {
        const calls = stats.calls;
        await new Promise(resolve => setTimeout(() => wx.nextTick(resolve), 0));
        quiet = stats.pending === 0 && stats.calls === calls ? quiet + 1 : 0;
        if (now() - start > 60000) throw new Error('setData barrier timed out');
      }
    },
  };
}
function getTracker() {
  const app = getApp();
  if (!app.__benchmarkTracker) app.__benchmarkTracker = tracker();
  return app.__benchmarkTracker;
}
export function installPage(register, framework) {
  const rawPage = Page;
  Page = function(definition) {
    const load = definition.onLoad;
    definition.onLoad = function(...args) { getTracker().wrap(this); load?.apply(this, args); };
    definition.benchmarkStatus = function() { return this.__benchmarkStatus ?? { state: 'idle' }; };
    definition.runSuite = function(options = {}) {
      this.__benchmarkStatus = { state: 'running' };
      runSuite(this, framework, options).then(result => { this.__benchmarkStatus = { state: 'complete', result }; })
        .catch(error => { this.__benchmarkStatus = { state: 'error', message: error.stack ?? String(error) }; });
      return { started: true };
    };
    return rawPage(definition);
  };
  try { register(); } finally { Page = rawPage; }
}
export function installComponent(register) {
  const rawComponent = Component;
  Component = function(definition) {
    definition.lifetimes ??= {};
    const created = definition.lifetimes.created ?? definition.created;
    definition.lifetimes.created = function(...args) { getTracker().wrap(this); created?.apply(this, args); };
    return rawComponent(definition);
  };
  try { register(); } finally { Component = rawComponent; }
}
async function runSuite(page, framework, options) {
  const t = getTracker();
  const results = []; const warmups = options.warmups ?? 1; const samples = options.samples ?? 5;
  const ids = options.scenarios;
  const cases = scenarios.filter(s => !ids || ids.includes(s.id));
  await t.settle();
  for (let round = -warmups; round < samples; round++) {
    for (const scenario of cases) {
      page.__benchmarkStatus = { state: 'running', round, id: scenario.id };
      page.resetBenchmark(initialState(scenario.foreground, scenario.background)); await t.settle();
      t.reset(); const start = t.now(); let callbackMilliseconds = 0;
      const steps = [];
      for (const operation of scenario.operations) {
        const stepStart = t.now(); const previousCalls = t.read().calls;
        page.applyBenchmark(operation); await t.settle();
        const stats = t.read();
        const callbackMs = stats.calls > previousCalls ? stats.lastCallback - stepStart : 0;
        callbackMilliseconds += callbackMs;
        steps.push({ callbackMilliseconds: callbackMs, barrierMilliseconds: t.now() - stepStart });
      }
      const barrierMilliseconds = t.now() - start;
      const expected = initialState(scenario.foreground, scenario.background);
      for (const operation of scenario.operations) mutate(expected, operation);
      const actual = { listData: page.data.listData, listData2: page.data.listData2, show2: page.data.show2 };
      if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(`Wrong final state: ${scenario.id}`);
      if (round >= 0) results.push({ round, id: scenario.id, callbackMilliseconds,
        barrierMilliseconds, steps, ...t.read() });
    }
    for (const count of [100, 1000]) {
      page.__benchmarkStatus = { state: 'running', round, id: `component-toggle-${count}` };
      page.resetBenchmark(initialState(count)); await t.settle();
      const component = page.selectComponent('.coupon');
      if (!component) throw new Error('Coupon component missing');
      const before = component.data.selected;
      t.reset(); const start = t.now(); component.toggleSelect(); await t.settle();
      if (component.data.selected !== !before) throw new Error('Component toggle failed');
      if (round >= 0) results.push({ round, id: `component-toggle-${count}`,
        callbackMilliseconds: t.read().lastCallback - start, barrierMilliseconds: t.now() - start, ...t.read() });
    }
  }
  const info = wx.getSystemInfoSync();
  return { framework, warmups, samples, clock: t.clock, environment: info, results };
}
