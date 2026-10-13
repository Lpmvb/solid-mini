
const perf = wx.getPerformance?.();
const now = () => perf?.now ? perf.now() : Date.now();
const startup = { startedAt: now(), clock: perf?.now ? 'wx.getPerformance().now' : 'Date.now',
  sessionId: Date.now() + ':' + Math.random(), pageLoads: 0 };
App({ __benchmarkBuild: "c04bdae2-0cab-42c7-a6b3-cef2e7a43b76", __startup: startup,
  onLaunch() { startup.launchedAt = now(); }, onShow() { startup.shownAt = now(); } });
