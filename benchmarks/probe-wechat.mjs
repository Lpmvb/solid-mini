// Independent control: no reactive library, bundler, tracker or Page interception.
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { bounded, current, call } from './wechat-appservice.mjs';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';
import { prepareWeChatProject, sealWeChatProject, verifyWeChatBuild } from './shared/wechat-evidence.mjs';
import { launchOrConnectWeChat } from './shared/wechat-launch.mjs';
const bench = fileURLToPath(new URL('./', import.meta.url));
const root = path.dirname(bench.slice(0, -1));
const run = runPaths(root, 'wechat-probe');
await reserveRun(run);
const inputs = ['benchmarks/probe-wechat.mjs', 'benchmarks/wechat-appservice.mjs', 'benchmarks/shared/evidence.mjs',
  'benchmarks/shared/wechat-evidence.mjs', 'benchmarks/shared/wechat-launch.mjs',
  'benchmarks/wechat/project.config.json', 'package.json', 'package-lock.json'];
const hashes = await hashFiles(root, inputs);
const config = JSON.parse(await readFile(path.join(bench, 'wechat/project.config.json'), 'utf8'));
async function buildProbeProject(project) {
const output = path.join(project, 'miniprogram');
await mkdir(path.join(output, 'pages/index'), { recursive: true });
await writeFile(path.join(project, 'project.config.json'), JSON.stringify({
  appid: config.appid, libVersion: '3.16.2', compileType: 'miniprogram', projectname: 'solid-mini-automation-probe', setting: { es6: true },
  miniprogramRoot: 'miniprogram/',
}));
await writeFile(path.join(output, 'app.json'), '{"pages":["pages/index/index"]}');
await writeFile(path.join(output, 'pages/index/index.js'), 'Page({data:{ok:true},ping(){return "pong"}});');
await writeFile(path.join(output, 'pages/index/index.json'), '{}');
await writeFile(path.join(output, 'pages/index/index.wxml'), '<view id="control" data-ok="{{ok}}">Automation control: {{ok}}</view>');
await sealWeChatProject(root, project, hashes);
}
const projectEvidence = await prepareWeChatProject(root, run, buildProbeProject);
const { project } = projectEvidence;
console.log(`WeChat project: ${project}\nRun: ${path.relative(root, run.results)}`);
let mini; const result = { runId: run.id, hashes, projectEvidence,
  generatedAt: new Date().toISOString(), control: 'Plain native Page with static data and ping; no benchmark driver' };
try {
  const launched = await launchOrConnectWeChat({ project,
    port: Number(process.env.WECHAT_PROBE_PORT ?? 9440) }, { buildId: projectEvidence.buildId });
  mini = launched.mini;
  result.launch = { method: launched.method, port: launched.port, sdkLaunchError: launched.sdkLaunchError ?? null };
  if (!mini) throw new Error('DevTools launch returned no connection');
  await verifyWeChatBuild(mini, projectEvidence.buildId, bounded);
  const page = await current(mini);
  if (!page) throw new Error('Control page missing');
  console.log(`Control page: ${page.route}`);
  assert.equal(page.data.ok, true);
  assert.equal(await call(mini, 'ping'), 'pong');
  const nodes = await bounded(mini.evaluate(() => new Promise(resolve => {
    getCurrentPages().slice(-1)[0].createSelectorQuery().select('#control')
      .fields({ dataset: true, rect: true, size: true }).exec(resolve);
  })), 'Control WXML query');
  assert.equal(nodes[0]?.dataset.ok, true);
  assert(nodes[0].width > 0 && nodes[0].height > 0);
  await bounded(mini.screenshot({ path: path.join(run.results, 'wechat-control.png') }), 'Control screenshot');
  await verifyHashes(root, hashes);
  await verifyHashes(root, projectEvidence.bundleHashes);
  await verifyHashes(project, projectEvidence.projectHashes);
  result.state = 'passed'; result.channel = 'SDK public MiniProgram.evaluate / App.callFunction';
  result.renderedNode = nodes[0]; result.screenshot = 'wechat-control.png';
  result.screenshots = [{ file: result.screenshot, ...await hashFiles(run.results, [result.screenshot]) }];
} catch (error) { result.state = 'failed'; result.error = error.stack ?? String(error); }
finally { mini?.disconnect(); }
await writeFile(path.join(run.results, 'wechat-probe.json'), JSON.stringify(result, null, 2)+'\n', { flag: 'wx' });
if (result.state === 'passed') completeRun(run); else failRun(run,new Error(result.error));
console.log(`Control ${result.state}: ${path.relative(root, run.results)}`);
if (result.error) console.error(result.error);
// SDK launch can reject before exposing its connection; don't retain that socket.
process.exit(result.state === 'passed' ? 0 : 1);
