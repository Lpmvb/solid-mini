import { bounded } from './wechat-appservice.mjs';

// A connected SDK socket may precede App registration. Await that same window
// and reject any different identity as soon as it is available.
export async function waitForWeChatBuild(mini, { buildId, timeout = 45000,
  probeTimeout = 10000 }, { wait = ms => new Promise(resolve => setTimeout(resolve, ms)) } = {}) {
  if (!buildId) return;
  const started = Date.now();
  for (;;) {
    const remaining = Math.max(1, timeout - (Date.now() - started));
    const live = await bounded(mini.evaluate(() => {
      const app = typeof getApp === 'function' ? getApp() : null;
      return app?.__benchmarkBuild ?? null;
    }), 'Wait for AppService build', Math.min(probeTimeout, remaining));
    if (live === buildId) return;
    if (live !== null && live !== undefined) {
      const error = new Error(`AppService runs build ${live}, expected ${buildId}`);
      error.code = 'WECHAT_BUILD_MISMATCH';
      throw error;
    }
    if (Date.now() - started >= timeout) throw new Error(`AppService build not ready after ${timeout} ms`);
    await wait(Math.min(1000, Math.max(1, timeout - (Date.now() - started))));
  }
}
