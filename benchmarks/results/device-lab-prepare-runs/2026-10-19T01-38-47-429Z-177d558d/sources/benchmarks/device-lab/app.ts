// Diagnostic transport is idle during each measured operation. No production hook.
const endpoint = 'http://127.0.0.1:18767';
const clock = () => wx.getPerformance().now();
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const request = (route: string, data?: unknown) => new Promise<any>((resolve, reject) => wx.request({
  url: endpoint + route, method: data ? 'POST' : 'GET', data,
  success: (r: any) => r.statusCode === 200 ? resolve(r.data) : reject(r), fail: reject,
}));
const hosts = new Set<any>();
let measuring: any;
function observe(host: any, kind: string) {
  const state = { host, kind, pending: 0 }; hosts.add(state);
  const send = host.setData;
  host.setData = function(patch: any, done: any) {
    const measurement = measuring;
    const trace = getApp().trace;
    if (getApp().tracing) trace.push({ type: 'write', at: clock(), kind, patch });
    if (measurement) { measurement.writes++; measurement.bytes += JSON.stringify(patch).length; }
    state.pending++;
    try { return send.call(this, patch, function() {
      state.pending--;
      if (measurement) measurement.callbackAt = clock();
      if (getApp().tracing) trace.push({ type: 'ack', at: clock(), kind });
      done?.();
    }); } catch (error) { state.pending--; throw error; }
  };
  return state;
}
const page = Page;
Page = function(def: any) {
  const load = def.onLoad, unload = def.onUnload;
  def.onLoad = function(...args: any[]) { this.__lab = observe(this, 'page'); return load?.apply(this, args); };
  def.onUnload = function(...args: any[]) { hosts.delete(this.__lab); return unload?.apply(this, args); };
  return page(def);
} as any;
const component = Component;
Component = function(def: any) {
  const life = def.lifetimes ?? {}, attached = life.attached, detached = life.detached;
  def.lifetimes = { ...life,
    attached: function(...args: any[]) { this.__lab = observe(this, 'component'); return attached?.apply(this, args); },
    detached: function(...args: any[]) { hosts.delete(this.__lab); return detached?.apply(this, args); },
  };
  return component(def);
} as any;
App({
  trace: [], tracing: false, api: undefined, probe: undefined, errors: [], last: 0,
  async loadSuggestion() { await delay(250); return 'device test'; },
  event(source: string, e: any) {
    this.trace.push({ type: e.type, source, at: clock(), detail: e.detail, timeStamp: e.timeStamp });
  },
  async idle() {
    for (let i = 0; i < 1000; i++) {
      await delay(5);
      if ([...hosts].every(s => s.pending === 0)) {
        await new Promise<void>(resolve => wx.nextTick(resolve));
        if ([...hosts].every(s => s.pending === 0)) return;
      }
    }
    throw Error('native callback timeout');
  },
  async measure(op: string, n: number) {
    this.tracing = false; await this.idle();
    const sample = { op, n, start: clock(), callbackAt: 0, writes: 0, bytes: 0 };
    measuring = sample;
    try {
      this.api[op](n);
      await this.idle();
      if (!sample.writes || !sample.callbackAt) throw Error('No measured native write');
      return { ...sample, ms: sample.callbackAt - sample.start, verified: await this.api.verify() };
    } finally { measuring = undefined; }
  },
  onError(error: string) { this.errors.push(error); },
  onLaunch() {
    wx.setEnableDebug({ enableDebug: true });
    const poll = async () => {
      try {
        const command = await request('/poll?build=' + this.__benchmarkBuild + '&last=' + this.last);
        if (command && command.seq > this.last) {
          this.last = command.seq;
          let result;
          try {
            if (command.op === 'navigate') {
              await new Promise<void>((resolve, reject) => wx.reLaunch({ url: command.url, success: () => resolve(), fail: reject }));
              await delay(400); result = { route: getCurrentPages().at(-1)?.route };
            } else if (command.op === 'dump') result = { trace: this.trace, errors: this.errors, values: this.probe?.values?.() };
            else if (command.op === 'reset') {
              this.tracing = false; await this.probe?.reset?.(); await this.idle();
              this.trace = []; this.tracing = true; result = { reset: true };
            } else if (command.op === 'measure') result = await this.measure(command.action, command.n);
            else if (command.op === 'workbench') {
              this.api = { [command.action]: () => {
                const w = this.workspace;
                if (command.action === 'reverse') w.reverse();
                else if (command.action === 'hide') w.setVisible(false);
                else if (command.action === 'show') w.setVisible(true);
              }, verify: () => ({ count: this.workspace.tasks.rows().length, visible: this.workspace.visible() }) };
              result = await this.measure(command.action, 3);
            } else throw Error('Unknown command');
            await request('/result', { seq: command.seq, build: this.__benchmarkBuild, result });
          } catch (error) { await request('/result', { seq: command.seq, build: this.__benchmarkBuild, error: String(error) }); }
        }
      } catch (error) { console.warn('device-lab transport', error); }
      setTimeout(poll, 400);
    };
    poll();
  },
});
