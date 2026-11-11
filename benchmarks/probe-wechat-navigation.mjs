import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import automator from 'miniprogram-automator';
import { bounded } from './wechat-appservice.mjs';
import { runPaths, reserveRun, completeRun, failRun, hashFiles } from './shared/evidence.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const source = JSON.parse(await readFile(process.argv[2], 'utf8'));
assert.equal(source.state, 'failed'); assert.equal(source.checks.length, 9);
const run = runPaths(root, 'wechat-navigation'); await reserveRun(run);
const evidence = { buildId: source.buildId, source: process.argv[2], samples: [] };
const save = () => writeFile(path.join(run.results, 'probe.json'), JSON.stringify(evidence, null, 2) + '\n');
let mini, instrumented = false;
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function record(label) {
  const state = await bounded(mini.evaluate(() => ({ build: getApp().__benchmarkBuild,
    routes: getCurrentPages().map(page => page.route), trace: getApp().__navProbe })), label);
  assert.equal(state.build, source.buildId);
  evidence.samples.push({ label, at: Date.now(), state }); await save(); return state;
}
try {
  evidence.hashes = await hashFiles(root, ['benchmarks/probe-wechat-navigation.mjs', 'benchmarks/wechat-appservice.mjs']);
  mini = await automator.connect({ wsEndpoint: `ws://127.0.0.1:${source.port}` });
  assert.deepEqual((await record('same sealed app')).routes, ['pages/home/index']);
  await bounded(mini.evaluate(() => {
    const original = wx.navigateBack, descriptor = Object.getOwnPropertyDescriptor(wx, 'navigateBack');
    const app = getApp(); app.__navProbe = [];
    const wrapped = function(...args) {
      app.__navProbe.push({ action: 'navigateBack entered', at: Date.now(), args: args.length });
      const result = original.apply(this, args);
      app.__navProbe.push({ action: 'navigateBack returned', at: Date.now(), promise: !!result?.then });
      result?.then?.(value => app.__navProbe.push({ action: 'resolved', at: Date.now(), value }),
        error => app.__navProbe.push({ action: 'rejected', at: Date.now(), error: String(error) }));
      return result;
    };
    Object.defineProperty(wx, 'navigateBack', { ...descriptor, value: wrapped });
    app.__restoreNavProbe = () => Object.defineProperty(wx, 'navigateBack', descriptor);
  }), 'Observe existing navigation function');
  instrumented = true;
  await bounded(mini.callWxMethod('navigateTo', { url: '/pages/about/index' }), 'Forward navigation');
  await record('forward callback');
  await wait(1200);
  await bounded(mini.evaluate(() => {
    const page = getCurrentPages().slice(-1)[0];
    page.createSelectorQuery().select('#back-page').fields({ dataset: true }).exec(rows => {
      page.__sm_event({ type: 'tap', currentTarget: { dataset: rows[0].dataset }, detail: {} });
    });
  }), 'Dispatch original back handler');
  await wait(1200); await record('back after idle, connection retained');
  for (let i = 0; i < 10; i++) { await wait(100); await record('back while polling'); }
  mini.disconnect(); mini = undefined;
  await wait(100);
  mini = await automator.connect({ wsEndpoint: `ws://127.0.0.1:${source.port}` });
  await record('same app after reconnect');
  await bounded(mini.evaluate(() => { getApp().__restoreNavProbe(); delete getApp().__restoreNavProbe; }), 'Restore navigation descriptor');
  instrumented = false;
  evidence.state = 'complete'; await save(); completeRun(run); console.log(run.results);
} catch (error) { evidence.error = error.stack; await save(); failRun(run, error); throw error; }
finally {
  if (mini && instrumented) {
    try {
      await bounded(mini.evaluate(() => { getApp().__restoreNavProbe?.(); delete getApp().__restoreNavProbe; }), 'Restore failed navigation probe');
    } catch (error) { console.error('Navigation descriptor cleanup failed:', error); }
  }
  mini?.disconnect();
}
