// Measurements wrap only page submissions. Queries run after the callback fence.
import { utf8Bytes } from './shared/text-bytes.mjs';

export function installColumnPage(register, arm) {
  const originalPage = Page;
  Page = definition => {
    const load = definition.onLoad;
    const ready = definition.onReady;
    definition.onLoad = function(...args) {
      this.__renderReady = false;
      const perf = wx.getPerformance?.();
      const now = () => perf?.now ? perf.now() : Date.now();
      const original = this.setData;
      const trace = this.__column = { now, clock: perf?.now ? 'wx.getPerformance().now' : 'Date.now',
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
    definition.columnSettle = async function() {
      const t = this.__column;
      const start = t.now();
      let quiet = 0;
      while (quiet < 2) {
        const calls = t.calls;
        await new Promise(resolve => setTimeout(() => wx.nextTick(resolve), 0));
        quiet = !t.pending && calls === t.calls ? quiet + 1 : 0;
        if (t.now() - start > 45000) throw new Error('Column callback barrier timed out');
      }
      if (!t.pending) this.__columnQueries = (this.__columnQueries ?? 0) + 1;
    };
    definition.columnReset = async function(rows) {
      await this.columnSettle();
      const t = this.__column;
      // SDK arguments arrive from another realm, and the model only accepts
      // objects created here; normalize before the timed section so the clone
      // is not reported as installation cost.
      const fixture = JSON.parse(JSON.stringify(rows));
      const start = t.now();
      this.resetBenchmark(fixture);
      const installationMs = t.now() - start;
      await this.columnSettle();
      return { installationMs, installationAndCallbackMs: t.lastCallback - start,
        barrierMs: t.now() - start, clock: t.clock };
    };
    definition.columnStep = async function(operation) {
      await this.columnSettle();
      const t = this.__column;
      // Same realm rule as the reset fixture: an argument object fails the
      // binding's plain-object check, so hand the page its own copy.
      const normalized = JSON.parse(JSON.stringify(operation));
      Object.assign(t, { calls: 0, bytes: 0, peak: 0, lastCallback: 0, patches: [] });
      const start = t.now();
      this.applyBenchmark(normalized);
      await this.columnSettle();
      return { arm: arm.name, clock: t.clock, calls: t.calls, bytes: t.bytes, pending: t.pending,
        peak: t.peak, callbackMs: t.lastCallback - start, barrierMs: t.now() - start,
        patches: t.patches, projection: this.projectionStats?.() ?? null };
    };
    definition.columnSnapshot = function() {
      return new Promise(resolve => this.createSelectorQuery()
        .select('#columns-summary').fields({ dataset: true, size: true })
        .selectAll('.columns-row').fields({ dataset: true, size: true })
        .exec(([summary, rows]) => resolve({ model: this.columnModelRows(), summary, rows,
          pending: this.__column.pending })));
    };
    // Rebuild business rows from the split view; split arms never trust a row object.
    definition.columnModelRows = function() {
      const rows = this.data.listData ?? [];
      if (!arm.split) return rows;
      const amounts = this.data.listDataAmount ?? [];
      return rows.map((row, index) => ({ ...row, amount: amounts[index] }));
    };
    return originalPage(definition);
  };
  try { register(arm.name); } finally { Page = originalPage; }
}
