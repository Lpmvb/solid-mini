
const perf = wx.getPerformance?.();
const now = () => perf?.now ? perf.now() : Date.now();
const startup = { startedAt: now(), clock: perf?.now ? 'wx.getPerformance().now' : 'Date.now',
  sessionId: Date.now() + ':' + Math.random(), pageLoads: 0 };
App({ __benchmarkBuild: "c688f937-6f20-4111-b77a-3d758e6784b6", __startup: startup,
  onLaunch() { startup.launchedAt = now(); }, onShow() { startup.shownAt = now(); } });
