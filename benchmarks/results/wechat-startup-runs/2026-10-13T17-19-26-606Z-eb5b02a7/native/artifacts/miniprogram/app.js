
const perf = wx.getPerformance?.();
const now = () => perf?.now ? perf.now() : Date.now();
const startup = { startedAt: now(), clock: perf?.now ? 'wx.getPerformance().now' : 'Date.now',
  sessionId: Date.now() + ':' + Math.random(), pageLoads: 0 };
App({ __benchmarkBuild: "f1b3bcd7-58c2-4f57-8c4a-57d7365ec9cd", __startup: startup,
  onLaunch() { startup.launchedAt = now(); }, onShow() { startup.shownAt = now(); } });
