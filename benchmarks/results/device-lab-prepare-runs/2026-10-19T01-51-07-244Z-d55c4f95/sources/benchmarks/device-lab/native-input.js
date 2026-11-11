Page({
  data: { echo: '', returned: '' },
  onLoad() {
    const app = getApp(); this.values = {};
    app.probe = {
      reset: () => { this.values = {}; this.setData({ echo: '', returned: '' }); app.probeTSX.reset(); },
      values: () => ({ ...this.values, tsxSignal: app.probeTSX.value(), tsxVoidSignal: app.probeTSX.voidValue() }),
    };
  },
  input(e) {
    const name = e.currentTarget.id; const app = getApp();
    app.event(name, e); this.values[name] = e.detail.value;
    if (name === 'echo') this.setData({ echo: e.detail.value });
    if (name === 'returned') { this.setData({ returned: e.detail.value }); return e.detail.value; }
  },
  blur(e) { getApp().event(e.currentTarget.id, e); },
  confirm(e) { getApp().event(e.currentTarget.id, e); },
});
