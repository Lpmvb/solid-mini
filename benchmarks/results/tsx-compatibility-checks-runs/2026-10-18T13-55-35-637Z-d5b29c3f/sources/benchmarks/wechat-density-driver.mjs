// Measurements wrap only page submissions. Queries run after the callback fence.
import { utf8Bytes } from './experimental/batch-list.mjs';

export function installDensityPage(register, arm) {
  const originalPage = Page;
  Page = definition => {
    const load = definition.onLoad;
    const ready = definition.onReady;
    definition.onLoad = function(...args) {
      this.__renderReady = false;
      const perf = wx.getPerformance?.();
      const now = () => perf?.now ? perf.now() : Date.now();
      const original = this.setData;
      const trace = this.__density = { now, clock: perf?.now ? 'wx.getPerformance().now' : 'Date.now',
        calls: 0, bytes: 0, pending: 0, peak: 0, lastCallback: 0, patches: [] };
      this.setData = function(patch, callback) {
        const json = JSON.stringify(patch);
        trace.patches.push(json); trace.calls++; trace.bytes += utf8Bytes(json);
        trace.pending++; trace.peak = Math.max(trace.peak, trace.pending);
        let completed = false;
        try {
          return original.call(this, patch, (...args) => {
            if (completed) return; completed = true;
            trace.pending--; trace.lastCallback = now(); callback?.apply(this, args);
          });
        } catch (error) { if (!completed) { completed = true; trace.pending--; } throw error; }
      };
      load?.apply(this, args);
    };
    definition.onReady = function(...args) { ready?.apply(this, args); this.__renderReady = true; };
    definition.densitySettle = async function() {
      const t = this.__density;
      const start = t.now();
      let quiet = 0;
      while (quiet < 2) {
        const calls = t.calls;
        await new Promise(resolve => setTimeout(() => wx.nextTick(resolve), 0));
        quiet = !t.pending && calls === t.calls ? quiet + 1 : 0;
        if (t.now() - start > 45000) throw new Error('Density callback barrier timed out');
      }
    };
    definition.densityReset = async function(rows) {
      await this.densitySettle();
      const t = this.__density;
      // Normalize the SDK-crossed fixture before timing: the clone is harness
      // overhead, not installation work.
      const fixture = JSON.parse(JSON.stringify(rows));
      const start = t.now();
      this.resetBenchmark({ listData: fixture });
      const installationMs = t.now() - start;
      await this.densitySettle();
      return { installationMs, installationAndCallbackMs: t.lastCallback - start,
        barrierMs: t.now() - start, clock: t.clock };
    };
    definition.densityStep = async function(count) {
      await this.densitySettle();
      const t = this.__density;
      Object.assign(t, { calls: 0, bytes: 0, peak: 0, lastCallback: 0, patches: [] });
      const start = t.now();
      this.applyBenchmark({ type: 'dense', count });
      await this.densitySettle();
      return { arm: arm.name, clock: t.clock, calls: t.calls, bytes: t.bytes, pending: t.pending,
        peak: t.peak, callbackMs: t.lastCallback - start, barrierMs: t.now() - start,
        patches: t.patches, projection: this.projectionStats?.() ?? null };
    };
    definition.densitySnapshot = function() {
      return new Promise(resolve => this.createSelectorQuery()
        .select('#density-summary').fields({ dataset: true, size: true })
        .selectAll('.density-row').fields({ dataset: true, size: true })
        .exec(([summary, rows]) => resolve({ model: this.data.listData, summary, rows, pending: this.__density.pending })));
    };
    return originalPage(definition);
  };
  try { register(arm.strategy); } finally { Page = originalPage; }
}
