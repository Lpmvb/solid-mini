import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';

// Capture the current renderer directly, without consuming wx.saveFile quota.
// Call only after timing and native correctness checks have finished.
export async function captureSimulatorScreenshot(mini, { route, buildId, file }) {
  const identity = () => mini.evaluate(() => ({
    build: getApp().__benchmarkBuild, route: getCurrentPages().slice(-1)[0]?.route,
  }));
  const expected = { build: buildId, route };
  assert.deepEqual(await identity(), expected, 'Screenshot page/build mismatch');
  const raw = await mini.evaluate(async route => {
    const call = (name, method, ...args) => top.__global__.__messager__.invoke(
      'RENDERER_PROJECT', '13', name, method, ...args);
    const targets = (await call('IProxyService', 'getWebContentsSnapshot')).filter(target => {
      try {
        const url = new URL(target.url);
        return url.protocol === 'http:' && url.hostname === '127.0.0.1'
          && url.pathname === '/__pageframe__/' + route;
      } catch { return false; }
    });
    if (targets.length !== 1) throw new Error('Screenshot requires exactly one current page renderer');
    const target = targets[0];
    const pid = await call('IWebviewManagerServiceMain', 'getProcessId', target.id);
    const image = await call('IWebviewManagerServiceMain', 'sendDebuggerCommand', target.id,
      'Page.captureScreenshot', { format: 'png', fromSurface: true });
    return JSON.stringify({ target, pid, data: image.data });
  }, route);
  const { data, ...evidence } = JSON.parse(raw);
  assert.deepEqual(await identity(), expected, 'Screenshot page/build changed');
  assert.equal(typeof data, 'string');
  const png = Buffer.from(data, 'base64');
  assert(png.length >= 33 && png.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')),
    'Screenshot must contain PNG bytes');
  assert.equal(png.toString('ascii', 12, 16), 'IHDR');
  const width = png.readUInt32BE(16), height = png.readUInt32BE(20);
  assert(width > 0 && height > 0);
  assert(Number.isInteger(evidence.pid) && evidence.pid > 0);
  await writeFile(file, png);
  return { ...evidence, route, buildId, width, height, bytes: png.length,
    transport: 'Page.captureScreenshot; no wx.saveFile; outside measured callbacks' };
}
