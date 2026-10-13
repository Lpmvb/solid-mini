// Independent control: no reactive library, bundler, tracker or Page interception.
import automator from 'miniprogram-automator';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { bounded, current, call } from './wechat-appservice.mjs';
const bench = fileURLToPath(new URL('./', import.meta.url));
const project = path.join(bench, '.generated/wechat-probe');
const config = JSON.parse(await readFile(path.join(bench, 'wechat/project.config.json'), 'utf8'));
if (process.env.WECHAT_CONNECT !== '1') {
await mkdir(project, { recursive: true });
await mkdir(path.join(project, 'pages/index'), { recursive: true });
await writeFile(path.join(project, 'project.config.json'), JSON.stringify({
  appid: config.appid, libVersion: '3.16.2', compileType: 'miniprogram', projectname: 'solid-mini-automation-probe', setting: { es6: true },
}));
await writeFile(path.join(project, 'app.js'), 'App({});');
await writeFile(path.join(project, 'app.json'), '{"pages":["pages/index/index"]}');
await writeFile(path.join(project, 'pages/index/index.js'), 'Page({data:{ok:true},ping(){return "pong"}});');
await writeFile(path.join(project, 'pages/index/index.json'), '{}');
await writeFile(path.join(project, 'pages/index/index.wxml'), '<view id="control" data-ok="{{ok}}">Automation control: {{ok}}</view>');
}
let mini; const result = { generatedAt: new Date().toISOString(), control: 'Plain native Page with static data and ping; no benchmark driver' };
try {
  mini = process.env.WECHAT_CONNECT === '1'
    ? await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9440' })
    : await automator.launch({ cliPath: '/Applications/wechatwebdevtools.app/Contents/MacOS/cli', projectPath: project, trustProject: true, port: 9440, timeout: 60000 });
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
  await mini.screenshot({ path: path.join(bench, 'results/wechat-control.png') });
  result.state = 'passed'; result.channel = 'SDK public MiniProgram.evaluate / App.callFunction';
  result.renderedNode = nodes[0]; result.screenshot = 'wechat-control.png';
} catch (error) { result.state = 'failed'; result.error = error.stack ?? String(error); }
finally { mini?.disconnect(); }
await writeFile(path.join(bench, 'results/wechat-probe.json'), JSON.stringify(result, null, 2)+'\n');
console.log(JSON.stringify(result, null, 2));
// SDK launch can reject before exposing its connection; don't retain that socket.
process.exit(result.state === 'passed' ? 0 : 1);
