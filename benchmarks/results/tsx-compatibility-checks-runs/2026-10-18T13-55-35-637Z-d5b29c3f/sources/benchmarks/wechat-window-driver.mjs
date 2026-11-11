import { utf8Bytes } from './shared/text-bytes.mjs';

export const windowRowHeight = 32;

export function installWindowPage(register, arm, options = {}) {
  const settleBudgetMs = options.settleBudgetMs ?? 45000;
  if (!Number.isFinite(settleBudgetMs) || settleBudgetMs <= 0) {
    throw new TypeError('settleBudgetMs must be a positive number of milliseconds');
  }
  const originalPage = Page;
  Page = definition => {
    const load = definition.onLoad, ready = definition.onReady;
    definition.onLoad = function(...args) {
      this.__renderReady = false;
      const perf = options.clock === 'Date.now' ? null : wx.getPerformance?.();
      const now = () => perf?.now ? perf.now() : Date.now();
      const trace = this.__window = { now, clock: perf?.now ? 'wx.getPerformance().now' : 'Date.now',
        calls: 0, bytes: 0, pending: 0, peak: 0, lastCallback: 0, patches: [],
        scrolling: false, scrollEvents: [], lastScrollTop: 0 };
      const original = this.setData;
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
        } catch (error) {
          if (!completed) { completed = true; trace.pending--; }
          throw error;
        }
      };
      load?.apply(this, args);
    };
    definition.onReady = function(...args) { ready?.apply(this, args); this.__renderReady = true; };
    definition.onPageScroll = function(event) {
      const t = this.__window;
      t.lastScrollTop = event.scrollTop;
      // Only the native-scroll cases drive the model from scrolling. Direct
      // range/visibility cases remain deterministic even if spacers shrink.
      if (!t.scrolling) return;
      const start = Math.max(0, Math.floor(event.scrollTop / windowRowHeight));
      t.scrollEvents.push({ scrollTop: event.scrollTop, start, at: t.now() });
      this.windowAct({ type: 'range', start });
    };
    definition.windowSettle = async function() {
      const t = this.__window, started = t.now();
      let quiet = 0;
      while (quiet < 2) {
        const calls = t.calls, events = t.scrollEvents.length;
        await new Promise(resolve => setTimeout(() => wx.nextTick(resolve), 0));
        quiet = !t.pending && calls === t.calls && events === t.scrollEvents.length ? quiet + 1 : 0;
        if (t.now() - started > settleBudgetMs) {
          throw new Error(`Window callback barrier timed out after ${settleBudgetMs} ms`);
        }
      }
    };
    definition.windowMeasure = async function(operation, install = false) {
      await this.windowSettle();
      const normalized = JSON.parse(JSON.stringify(operation));
      const t = this.__window;
      t.scrolling = false;
      Object.assign(t, { calls: 0, bytes: 0, peak: 0, lastCallback: 0, patches: [], scrollEvents: [] });
      const started = t.now();
      if (install) this.windowInstall(normalized);
      else this.windowAct(normalized);
      const synchronousMs = t.now() - started;
      await this.windowSettle();
      return this.windowTrace(started, synchronousMs);
    };
    definition.windowNativeScroll = async function(scrollTop) {
      await this.windowSettle();
      const t = this.__window;
      Object.assign(t, { calls: 0, bytes: 0, peak: 0, lastCallback: 0, patches: [], scrollEvents: [] });
      t.scrolling = true;
      const started = t.now();
      try {
        await new Promise((resolve, reject) => wx.pageScrollTo({ scrollTop, duration: 0,
          success: resolve, fail: reject }));
        while (!t.scrollEvents.length) {
          await new Promise(resolve => setTimeout(resolve, 10));
          if (t.now() - started > 10000) throw new Error('Native page scroll did not emit onPageScroll');
        }
        await this.windowSettle();
        return { ...this.windowTrace(started, null), requestedScrollTop: scrollTop };
      } finally { t.scrolling = false; }
    };
    definition.windowTrace = function(started, synchronousMs) {
      const t = this.__window;
      return { arm, clock: t.clock, synchronousMs, callbackMs: t.calls ? t.lastCallback - started : null,
        barrierMs: t.now() - started, calls: t.calls, bytes: t.bytes, pending: t.pending, peak: t.peak,
        patches: t.patches, scrollEvents: t.scrollEvents, stats: this.windowStats() };
    };
    definition.windowSnapshot = function() {
      return new Promise(resolve => this.createSelectorQuery()
        .select('#window-summary').fields({ dataset: true, size: true })
        .selectAll('.window-row').fields({ dataset: true, size: true })
        .selectAll('.window-high').fields({ dataset: true, size: true })
        .selectAll('.window-low').fields({ dataset: true, size: true })
        .select('#window-before').boundingClientRect()
        .select('#window-after').boundingClientRect()
        .exec(([summary, rows, high, low, before, after]) => resolve({
          model: this.windowModel(), view: this.data, stats: this.windowStats(),
          summary, rows, high, low, before, after, pending: this.__window.pending,
        })));
    };
    return originalPage(definition);
  };
  try { register(arm); } finally { Page = originalPage; }
}
