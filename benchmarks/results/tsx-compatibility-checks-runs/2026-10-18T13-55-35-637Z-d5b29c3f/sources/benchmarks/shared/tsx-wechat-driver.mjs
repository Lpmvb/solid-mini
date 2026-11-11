export function install(register, controls) {
  const nativePage = Page;
  Page = definition => {
    const load = definition.onLoad, ready = definition.onReady;
    definition.onLoad = function(query) {
      controls.count = Number(query.rows ?? 100);
      const performance = wx.getPerformance?.();
      const now = performance?.now ? () => performance.now() : () => Date.now();
      const trace = this.__tsxTrace = { rows: controls.count, clock: performance?.now ? 'wx.getPerformance().now' : 'Date.now',
        start: now(), readyAt: null, calls: 0, bytes: 0, pending: 0, peak: 0, patches: [], lastCallback: null };
      const original = this.setData;
      let step;
      this.setData = function(patch, callback) {
        const json = JSON.stringify(patch);
        // UTF-8 bytes, including non-ASCII values if this fixture later grows them.
        const bytes = encodeURIComponent(json).replace(/%[\dA-F]{2}|./g, 'x').length;
        trace.calls++; trace.bytes += bytes; trace.patches.push(json);
        trace.pending++; trace.peak = Math.max(trace.peak, trace.pending);
        if (step) { step.calls++; step.bytes += bytes; step.patches.push(json); }
        let done = false;
        return original.call(this, patch, (...args) => {
          if (done) return; done = true;
          trace.pending--; trace.lastCallback = now();
          callback?.apply(this, args);
          if (step) step.callbackAt = trace.lastCallback;
        });
      };
      const rows = () => new Promise(resolve => this.createSelectorQuery().selectAll('.row')
        .fields({ dataset: true, rect: true }).exec(result => resolve(result[0])));
      const verify = async expected => {
        const start = Date.now();
        while (Date.now() - start < 45000) {
          if (trace.readyAt !== null && trace.calls && !trace.pending) {
            const nodes = await rows();
            if (nodes.length === controls.count && nodes.every((node, i) =>
              Number(node.dataset.id) === i && Number(node.dataset.value) === (i === Math.floor(controls.count / 2) ? expected : i)
              && node.right > node.left && node.bottom > node.top)) return nodes;
          }
          await new Promise(resolve => setTimeout(resolve, 10));
        }
        throw new Error('TSX performance WXML verification timed out');
      };
      this.__tsxInitial = async () => {
        const nodes = await verify(Math.floor(controls.count / 2));
        return { ...trace, model: this.data, nodes, verifiedWxmlMs: now() - trace.start,
          installationAndCallbackMs: trace.lastCallback - trace.start };
      };
      this.__tsxUpdate = async value => {
        if (step) throw new Error('Overlapping benchmark updates');
        step = { start: now(), calls: 0, bytes: 0, patches: [] };
        try {
          controls.update(value);
          const nodes = await verify(value);
          return { ...step, callbackMs: step.callbackAt - step.start,
            verifiedWxmlMs: now() - step.start, nodes, model: this.data };
        } finally { step = undefined; }
      };
      load?.call(this, query); trace.synchronousInstallMs = now() - trace.start;
    };
    definition.onReady = function(...args) {
      this.__tsxTrace.readyAt = wx.getPerformance?.().now?.() ?? Date.now();
      ready?.apply(this, args);
    };
    return nativePage(definition);
  };
  try { register(); } finally { Page = nativePage; }
}
