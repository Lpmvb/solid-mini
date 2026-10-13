// Diagnosis only: a native startup page and a selected set of bundled pages.
import assert from 'node:assert/strict';
import { readFile, writeFile, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { buildWindowProject } from './build-wechat-window.mjs';
import { wechatWindowArms } from './shared/wechat-window.mjs';
import { launchOrConnectWeChat } from './shared/wechat-launch.mjs';
import { bounded, current } from './wechat-appservice.mjs';
import { prepareWeChatProject, verifyWeChatBuild, sealWeChatProject } from './shared/wechat-evidence.mjs';
import { reserveRun, runPaths, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const run = runPaths(root, 'wechat-window-startup-probe');
await reserveRun(run);
const arms = process.env.WINDOW_PROBE_ARMS === 'native-only' ? []
  : process.env.WINDOW_PROBE_ARMS ? process.env.WINDOW_PROBE_ARMS.split(',') : wechatWindowArms;
const minimal = process.env.WINDOW_PROBE_MINIMAL === '1';
const settingsOnly = process.env.WINDOW_PROBE_SETTINGS_ONLY === '1';
const result = { runId: run.id, generatedAt: new Date().toISOString(), purpose: 'Startup channel diagnosis only, not a window performance measurement',
  arms, variant: minimal ? 'minimal-config' : settingsOnly ? 'settings-only' : 'window-config', state: 'running', exceptions: [] };
let mini;
try {
  const evidence = await prepareWeChatProject(root, run, async project => {
    await buildWindowProject(project, arms);
    if (minimal || settingsOnly) {
      const config = JSON.parse(await readFile(path.join(project, 'project.config.json')));
      if (minimal) config.projectname = 'solid-mini-window-probe-minimal';
      config.setting = { es6: true };
      await writeFile(path.join(project, 'project.config.json'), JSON.stringify(config));
    }
    if (minimal) {
      await writeFile(path.join(project, 'miniprogram/app.json'), JSON.stringify({
        pages: ['pages/startup/index', ...arms.map(arm => `pages/${arm}/index`)],
      }));
      await rm(path.join(project, 'miniprogram/app.wxss'));
    }
    // Include this diagnostic command in the seal before copying artifacts.
    const manifest = JSON.parse(await readFile(path.join(project, 'benchmark-build.json')));
    await sealWeChatProject(root, project, { ...manifest.inputs,
      ...await hashFiles(root, ['benchmarks/run-wechat-window-startup-probe.mjs']) });
  });
  Object.assign(result, { projectEvidence: evidence, hashes: evidence.buildInputs, bundleHashes: evidence.bundleHashes });
  console.log(`Startup probe ${run.id}: ${arms.join(',') || 'native-only'}`);
  const launched = await launchOrConnectWeChat({ project: evidence.project,
    port: Number(process.env.WECHAT_WINDOW_PROBE_PORT ?? 9501) }, { buildId: evidence.buildId });
  mini = launched.mini;
  result.launch = { method: launched.method, port: launched.port, sdkLaunchError: launched.sdkLaunchError ?? null };
  mini.on('exception', event => result.exceptions.push(event));
  await verifyWeChatBuild(mini, evidence.buildId, bounded);
  const page = await current(mini);
  assert.equal(page?.route, 'pages/startup/index');
  result.page = page;
  result.node = await bounded(mini.evaluate(() => new Promise(resolve => {
    getCurrentPages().slice(-1)[0].createSelectorQuery().select('#window-startup')
      .fields({ dataset: true, size: true }).exec(([node]) => resolve(node));
  })), 'Window startup WXML');
  assert.equal(result.node?.dataset.ok, true);
  assert(result.node.width > 0 && result.node.height > 0);
  await bounded(mini.screenshot({ path: path.join(run.results, 'startup.png') }), 'Window startup screenshot');
  result.screenshots = [{ file: 'startup.png', ...await hashFiles(run.results, ['startup.png']) }];
  await verifyHashes(root, evidence.buildInputs);
  await verifyHashes(root, evidence.bundleHashes);
  await verifyHashes(evidence.project, evidence.projectHashes);
  result.state = 'passed';
} catch (error) { result.state = 'failed'; result.error = error.stack ?? String(error); }
finally { mini?.disconnect(); }
await writeFile(path.join(run.results, 'startup.json'), JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
if (result.state === 'passed') completeRun(run); else failRun(run, new Error(result.error));
console.log(`${result.state}: ${path.relative(root, run.results)}`);
if (result.error) console.error(result.error);
process.exit(result.state === 'passed' ? 0 : 1);
