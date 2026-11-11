import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { build } from 'esbuild';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startupArms } from '../build-wechat-startup.mjs';
import { coupons } from '../shared/workloads.mjs';
import { applyDensityPatch } from '../shared/density-cases.mjs';
import { hashFiles, verifyHashes } from '../shared/evidence.mjs';
import { sealWeChatProject } from '../shared/wechat-evidence.mjs';
import { navigate } from '../wechat-appservice.mjs';

for (const arm of startupArms) {
  for (const readiness of ['before-callback', 'after-callback']) {
    test(`${arm}: first-screen verification waits for ready and the first native callback (${readiness})`, async () => {
      const built = await build({ bundle: true, platform: 'neutral', format: 'cjs', write: false,
        conditions: process.execArgv.includes('--conditions=development') ? ['development'] : ['default'],
        stdin: { contents: `import {registerStartupPage} from './adapters/${arm === 'native' ? 'native' : 'solid'}-startup.mjs'; import {installStartupPage} from './wechat-startup-driver.mjs'; installStartupPage(registerStartupPage,${JSON.stringify(arm)},10);`,
          resolveDir: fileURLToPath(new URL('../', import.meta.url)), loader: 'js' } });
      let definition; let queries = 0;
      const callbacks = [];
      const app = { __startup: { startedAt: performance.now(), launchedAt: performance.now(),
        clock: 'wx.getPerformance().now', sessionId: 'new-session', pageLoads: 0 } };
      vm.runInNewContext(built.outputFiles[0].text, {
        Page(value) { definition = value; }, getApp: () => app,
        console, setTimeout, clearTimeout, queueMicrotask,
        wx: { nextTick: queueMicrotask, getPerformance: () => ({ now: () => performance.now() }) },
      });
      const host = { ...definition, data: {}, setData(patch, callback) {
        this.data.listData = applyDensityPatch(this.data.listData, JSON.parse(JSON.stringify(patch)));
        callbacks.push(callback);
      }, createSelectorQuery() {
        queries++;
        return { select() { return this; }, selectAll() { return this; }, fields() { return this; },
          exec(callback) { callback([{ dataset: { count: host.data.listData.length } },
            host.data.listData.map(row => ({ dataset: row, width: 300, height: 24 }))]); } };
      } };
      host.onLoad({ rows: '3' });
      if (readiness === 'before-callback') host.onReady();
      // Flush the reactive scheduler, without acknowledging the native request.
      await new Promise(resolve => setTimeout(resolve, 5));
      assert.equal(callbacks.length, 1);
      assert.equal(queries, 0, 'Neither ready alone nor submission alone is a rendered view');
      callbacks[0]();
      callbacks[0](); // A duplicate callback must not change the pending count.
      if (readiness === 'after-callback') host.onReady();
      const measured = JSON.parse(JSON.stringify(await host.startupSnapshot()));
      assert.equal(queries, 1);
      assert.equal(measured.calls, 1);
      assert.equal(measured.pending, 0);
      assert.equal(measured.peak, 1);
      assert.equal(measured.rows, 3);
      assert.equal(measured.loadIndex, 1);
      assert.equal(measured.sessionId, 'new-session');
      assert.equal(measured.bytes, Buffer.byteLength(measured.patches[0]));
      assert.deepEqual(measured.model, coupons(3));
      assert.deepEqual(measured.nodes.map(row => row.dataset), coupons(3));
      assert(measured.verifiedWxmlMs >= Math.max(measured.readyMs, measured.installationAndCallbackMs));
      host.onUnload?.();
    });
  }
}

test('startup application instrumentation is preserved in the sealed artifact and covered by its hash', async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'solid-mini-startup-seal-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await mkdir(path.join(directory, 'miniprogram'));
  await writeFile(path.join(directory, 'source.js'), 'instrumentation');
  const manifest = await sealWeChatProject(directory, directory, await hashFiles(directory, ['source.js']),
    buildId => `App({__benchmarkBuild:${JSON.stringify(buildId)},onLaunch(){this.started=true;}});`);
  const source = await readFile(path.join(directory, 'miniprogram/app.js'), 'utf8');
  let app;
  vm.runInNewContext(source, { App(value) { app = value; } });
  assert.equal(app.__benchmarkBuild, manifest.buildId);
  app.onLaunch();
  assert.equal(app.started, true);
  await verifyHashes(directory, manifest.artifacts);
  await writeFile(path.join(directory, 'miniprogram/app.js'), source + '// drift');
  await assert.rejects(verifyHashes(directory, manifest.artifacts), /changed during measurement/);
});

test('navigation to a startup page with a row-count query matches the route, preserving the query', async () => {
  const page = { route: 'before', data: {}, __renderReady: true };
  const context = vm.createContext({ getCurrentPages: () => [page] });
  const mini = { evaluate: async fn => vm.runInContext(`(${fn})()`, context),
  callWxMethod: async (method, options) => {
    assert.equal(method, 'reLaunch');
    assert.equal(options.url, '/pages/startup/index?rows=1000');
    assert.equal(page.__renderReady, false);
    page.route = options.url.replace(/^\//, '').split('?')[0];
    page.__renderReady = true;
  } };
  assert.equal((await navigate(mini, '/pages/startup/index?rows=1000')).route, 'pages/startup/index');
});
