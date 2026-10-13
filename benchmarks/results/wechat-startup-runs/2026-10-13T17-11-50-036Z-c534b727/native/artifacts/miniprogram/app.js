
const perf = wx.getPerformance?.();
const now = () => perf?.now ? perf.now() : Date.now();
const startup = { startedAt: now(), clock: perf?.now ? 'wx.getPerformance().now' : 'Date.now',
  sessionId: Date.now() + ':' + Math.random(), pageLoads: 0 };
App({ __benchmarkBuild: "1e944fa0-2153-4af8-ab62-67c41adddf8b", __startup: startup,
  onLaunch() { startup.launchedAt = now(); }, onShow() { startup.shownAt = now(); } });
