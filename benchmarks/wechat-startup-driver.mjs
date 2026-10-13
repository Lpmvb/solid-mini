import { utf8Bytes } from './experimental/batch-list.mjs';

// Query after both readiness and the callback fence. onReady alone can precede
// the first reactive submission; returning then would validate an empty view.
export function installStartupPage(register, arm, defaultRows) {
  const nativePage = Page;
  Page = definition => {
    const load = definition.onLoad;
    const ready = definition.onReady;
    definition.onLoad = function(query) {
      const app = getApp().__startup;
      const perf = wx.getPerformance?.();
      const now = () => perf?.now ? perf.now() : Date.now();
      const trace = this.__startupTrace = {
        arm, rows: Number(query.rows ?? defaultRows), sessionId: app.sessionId,
        loadIndex: ++app.pageLoads, clock: app.clock, start: now(), calls: 0,
        bytes: 0, pending: 0, peak: 0, patches: [], readyAt: null, lastCallback: null,
      };
      let querying = false;
      const verifyView = () => {
        if (querying || trace.readyAt === null || !trace.calls || trace.pending) return;
        querying = true;
        wx.nextTick(() => {
          const queryStart = now();
          this.createSelectorQuery()
            .select('#density-summary').fields({ dataset: true, size: true })
            .selectAll('.density-row').fields({ dataset: true, size: true })
            .exec(([summary, rows]) => {
              const verifiedAt = now();
              this.__startupResult = {
                arm, rows: trace.rows, clock: trace.clock, sessionId: trace.sessionId,
                loadIndex: trace.loadIndex, calls: trace.calls, bytes: trace.bytes,
                peak: trace.peak, pending: trace.pending, patches: trace.patches,
                installationMs: trace.installationMs,
                installationAndCallbackMs: trace.lastCallback - trace.start,
                readyMs: trace.readyAt - trace.start, verifiedWxmlMs: verifiedAt - trace.start,
                queryMs: verifiedAt - queryStart,
                appJsToReadyMs: trace.readyAt - app.startedAt,
                appJsToVerifiedWxmlMs: verifiedAt - app.startedAt,
                appLaunchMs: app.launchedAt - app.startedAt,
                model: this.data.listData, summary, nodes: rows,
              };
            });
        });
      };
      this.__startupVerify = verifyView;
      const original = this.setData;
      this.setData = function(patch, callback) {
        const json = JSON.stringify(patch);
        trace.calls++; trace.bytes += utf8Bytes(json); trace.patches.push(json);
        trace.pending++; trace.peak = Math.max(trace.peak, trace.pending);
        let completed = false;
        try {
          return original.call(this, patch, (...args) => {
            if (completed) return;
            completed = true; trace.pending--; trace.lastCallback = now();
            callback?.apply(this, args);
            verifyView();
          });
        } catch (error) {
          if (!completed) { completed = true; trace.pending--; }
          throw error;
        }
      };
      load?.call(this, query);
      trace.installationMs = now() - trace.start;
    };
    definition.onReady = function(...args) {
      this.__startupTrace.readyAt = wx.getPerformance?.().now?.() ?? Date.now();
      ready?.apply(this, args);
      this.__renderReady = true;
      this.__startupVerify();
    };
    definition.startupSnapshot = async function() {
      const started = Date.now();
      while (!this.__startupResult) {
        if (Date.now() - started > 45000) throw new Error('Startup WXML verification timed out');
        await new Promise(resolve => setTimeout(resolve, 10));
      }
      return this.__startupResult;
    };
    return nativePage(definition);
  };
  try { register(arm, defaultRows); } finally { Page = nativePage; }
}
