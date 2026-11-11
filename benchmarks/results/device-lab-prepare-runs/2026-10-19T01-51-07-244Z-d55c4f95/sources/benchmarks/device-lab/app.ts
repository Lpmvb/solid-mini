// Diagnostic transport is idle during each measured operation. No production hook.
const endpoint = 'http://127.0.0.1:18767';
const clock = () => wx.getPerformance().now();
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const request = (route: string, data?: unknown) => new Promise<any>((resolve, reject) => wx.request({
  url: endpoint + route, method: data ? 'POST' : 'GET', data,
  success: (r: any) => r.statusCode === 200 ? resolve(r.data) : reject(r), fail: reject,
}));
let measuring: any;
function observe(host: any) {
  const state = { pending: 0, restore: () => { host.setData = send; } };
  const send = host.setData;
  host.setData = function(patch: any, done: any) {
    const measurement = measuring;
    if (measurement) { measurement.writes++; measurement.patches.push(patch); }
    state.pending++;
    try { return send.call(this, patch, function() {
      state.pending--;
      if (measurement) measurement.callbackAt = clock();
      done?.();
    }); } catch (error) { state.pending--; throw error; }
  };
  return state;
}
App({
  __benchmarkBuild: '__LAB_BUILD__',
  trace: [], tracing: false, api: undefined, probe: undefined, errors: [], last: 0,
  async loadSuggestion() { await delay(250); return 'device test'; },
  event(source: string, e: any) {
    this.trace.push({ type: e.type, source, at: clock(), detail: e.detail, timeStamp: e.timeStamp });
  },
  async idle(state?: any) {
    for (let i = 0; i < 1000; i++) {
      await delay(5);
      if (!state || state.pending === 0) {
        await new Promise<void>(resolve => wx.nextTick(resolve));
        if (!state || state.pending === 0) return;
      }
    }
    throw Error('native callback timeout');
  },
  async measure(op: string, n: number) {
    this.tracing = false; await this.idle();
    const host = getCurrentPages().at(-1);
    const state = observe(host);
    const sample = { op, n, start: clock(), callbackAt: 0, writes: 0, patches: [] };
    measuring = sample;
    try {
      this.api[op](n);
      await this.idle(state);
      if (!sample.writes || !sample.callbackAt) throw Error('No measured native write');
      const { patches, ...timing } = sample;
      return { ...timing, ms: sample.callbackAt - sample.start,
        bytes: patches.reduce((n: number, p: any) => n + JSON.stringify(p).length, 0), verified: await this.api.verify() };
    } finally { measuring = undefined; state.restore(); }
  },
  onError(error: string) { this.errors.push(error); },
  onLaunch() {
    wx.setEnableDebug({ enableDebug: true });
    const poll = async () => {
      try {
        const device = wx.getDeviceInfo();
        const command = await request('/poll?build=' + this.__benchmarkBuild + '&last=' + this.last + '&platform=' + device.platform + '&model=' + encodeURIComponent(device.model));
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
            await request('/result', { seq: command.seq, build: this.__benchmarkBuild, device, result });
          } catch (error) { await request('/result', { seq: command.seq, build: this.__benchmarkBuild, device, error: String(error) }); }
        }
      } catch (error) { console.warn('device-lab transport', error); }
      setTimeout(poll, 400);
    };
    poll();
  },
});
