
const perf = wx.getPerformance?.();
const now = () => perf?.now ? perf.now() : Date.now();
const startup = { startedAt: now(), clock: perf?.now ? 'wx.getPerformance().now' : 'Date.now',
  sessionId: Date.now() + ':' + Math.random(), pageLoads: 0 };
App({ __benchmarkBuild: "91a4426f-4fdf-4e36-816a-3ad43a79b3c3", __startup: startup,
  onLaunch() { startup.launchedAt = now(); }, onShow() { startup.shownAt = now(); } });
