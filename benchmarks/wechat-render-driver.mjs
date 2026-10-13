// Dedicated renderer validation. Dataset witnesses are attached to the exact
// nodes whose text/classes use the same expressions; screenshots cover text.
function tracker() {
  const perf = wx.getPerformance?.();
  const now = () => perf?.now ? perf.now() : Date.now();
  let stats;
  const reset = () => { stats = { calls: 0, bytes: 0, pending: 0, peak: 0, lastCallback: 0 }; };
  reset();
  const bytes = text => {
    let length = 0;
    for (let i = 0; i < text.length; i++) {
      const code = text.charCodeAt(i);
      length += code < 0x80 ? 1 : code < 0x800 ? 2 : code >= 0xd800 && code <= 0xdbff ? (i++, 4) : 3;
    }
    return length;
  };
  return {
    now, clock: perf?.now ? 'wx.getPerformance().now' : 'Date.now', read: () => ({ ...stats }),
    reset() { if (stats.pending) throw new Error('Renderer still has in-flight updates'); reset(); },
    wrap(host) {
      const original = host.setData;
      host.setData = function(patch, callback) {
        const frame = stats;
        frame.calls++; frame.bytes += bytes(JSON.stringify(patch)); frame.pending++;
        frame.peak = Math.max(frame.peak, frame.pending);
        let completed = false;
        try {
          return original.call(this, patch, (...args) => {
            if (completed) return; completed = true;
            frame.pending--; frame.lastCallback = now(); callback?.apply(this, args);
          });
        } catch (error) { if (!completed) { completed = true; frame.pending--; } throw error; }
      };
    },
    async settle() {
      const start = now(); let quiet = 0;
      while (quiet < 2) {
        const calls = stats.calls;
        await new Promise(resolve => setTimeout(() => wx.nextTick(resolve), 0));
        quiet = stats.pending === 0 && calls === stats.calls ? quiet + 1 : 0;
        if (now() - start > 45000) throw new Error('Renderer callback barrier timed out');
      }
    },
  };
}
function getTracker() { return getApp().__renderTracker ??= tracker(); }
const fields = { dataset: true, rect: true, size: true };
function query(component, selector) {
  return new Promise(resolve => component.createSelectorQuery().select(selector).fields(fields).exec(result => resolve(result[0])));
}
async function rendered(page) {
  const components = page.selectAllComponents('.coupon');
  const cards = await Promise.all(components.map(async component => ({
    card: await query(component, '.render-card'), number: await query(component, '.num'),
  })));
  const summary = await query(page, '#render-summary');
  const data = page.data;
  const rows = (meta, amounts) => meta.map((row, i) => ({ ...row, amount: amounts[i] }));
  const model = Object.prototype.hasOwnProperty.call(data, 'listDataMeta')
    ? { listData: rows(data.listDataMeta, data.listDataAmounts), listData2: rows(data.listData2Meta, data.listData2Amounts), show2: data.show2 }
    : { listData: data.listData, listData2: data.listData2, show2: data.show2 };
  return { model, summary, cards, stats: getTracker().read() };
}

export function installRenderPage(register, framework) {
  const original = Page;
  Page = definition => {
    const load = definition.onLoad;
    const ready = definition.onReady;
    definition.onLoad = function(...args) { this.__renderReady = false; getTracker().wrap(this); load?.apply(this, args); };
    definition.onReady = function(...args) { ready?.apply(this, args); this.__renderReady = true; };
    definition.renderReset = async function(fixture) {
      const t = getTracker(); await t.settle();
      // SDK arguments arrive from another realm. Native setData preserves their
      // indexes but loses array.length in WXML; normalize fixtures locally.
      this.resetBenchmark(JSON.parse(JSON.stringify(fixture))); await t.settle();
      return { framework, clock: t.clock };
    };
    definition.renderStep = async function(operation) {
      const t = getTracker(); await t.settle(); t.reset();
      const start = t.now(); this.applyBenchmark(operation); await t.settle();
      const stats = t.read();
      return { framework, clock: t.clock, callbackMilliseconds: stats.calls ? stats.lastCallback - start : 0,
        barrierMilliseconds: t.now() - start, ...stats };
    };
    definition.renderSnapshot = function() { return rendered(this); };
    definition.renderToggle = async function() {
      const t = getTracker(); await t.settle(); t.reset();
      const component = this.selectComponent('.coupon');
      if (!component) throw new Error('Rendered coupon missing');
      component.toggleSelect(); await t.settle();
      return { selected: component.data.selected, stats: t.read() };
    };
    return original(definition);
  };
  try { register(); } finally { Page = original; }
}

export function installRenderComponent(register) {
  const original = Component;
  Component = definition => {
    definition.lifetimes ??= {};
    const created = definition.lifetimes.created ?? definition.created;
    definition.lifetimes.created = function(...args) { getTracker().wrap(this); created?.apply(this, args); };
    return original(definition);
  };
  try { register(); } finally { Component = original; }
}
