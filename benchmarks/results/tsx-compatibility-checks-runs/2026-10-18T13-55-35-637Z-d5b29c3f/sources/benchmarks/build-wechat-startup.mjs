import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashFiles } from './shared/evidence.mjs';
import { sealWeChatProject, wechatBuildInputs } from './shared/wechat-evidence.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
export const startupArms = ['native', 'data', 'createList', 'bindList'];
export async function buildStartupProject(project, arm, rows = 1000) {
  if (!startupArms.includes(arm)) throw new TypeError('Invalid startup arm');
  const inputs = await hashFiles(root, [...await wechatBuildInputs(root),
    'benchmarks/build-wechat-startup.mjs', 'benchmarks/wechat-startup-driver.mjs',
    'benchmarks/run-wechat-startup.mjs', 'benchmarks/tests/startup.test.mjs',
    'benchmarks/wechat-appservice.mjs']);
  const output = path.join(project, 'miniprogram');
  const page = path.join(output, 'pages/startup');
  await mkdir(page, { recursive: true });
  const config = JSON.parse(await readFile(path.join(root, 'benchmarks/wechat/project.config.json')));
  await writeFile(path.join(project, 'project.config.json'), JSON.stringify({
    projectname: `solid-mini-startup-${arm}`, appid: config.appid, libVersion: '3.16.2',
    compileType: 'miniprogram', miniprogramRoot: 'miniprogram/',
    setting: { es6: true, minified: false, minifyWXML: true },
  }, null, 2));
  await writeFile(path.join(output, 'app.json'), JSON.stringify({
    pages: ['pages/startup/index'], window: { navigationBarTitleText: `Startup ${arm}` },
  }));
  await writeFile(path.join(output, 'app.wxss'),
    'page{padding:8px;box-sizing:border-box}.density-row{min-height:24px;border-bottom:1px solid #ddd}\n');
  await writeFile(path.join(page, 'index.json'), '{}');
  await writeFile(path.join(page, 'index.wxml'), await readFile(path.join(root, 'benchmarks/templates/density.wxml')));
  await build({ bundle: true, minify: true, platform: 'neutral', conditions: ['default'], target: 'es2020',
    define: { 'process.env.NODE_ENV': '"production"' }, format: 'cjs',
    banner: { js: 'var queueMicrotask = typeof queueMicrotask === "function" ? queueMicrotask : function(fn) { Promise.resolve().then(fn); };' },
    stdin: { contents: `import {registerStartupPage} from './adapters/${arm === 'native' ? 'native' : 'solid'}-startup.mjs'; import {installStartupPage} from './wechat-startup-driver.mjs'; installStartupPage(registerStartupPage,${JSON.stringify(arm)},${rows});`,
      resolveDir: path.join(root, 'benchmarks'), loader: 'js' }, outfile: path.join(page, 'index.js') });
  await sealWeChatProject(root, project, inputs, buildId => `
const perf = wx.getPerformance?.();
const now = () => perf?.now ? perf.now() : Date.now();
const startup = { startedAt: now(), clock: perf?.now ? 'wx.getPerformance().now' : 'Date.now',
  sessionId: Date.now() + ':' + Math.random(), pageLoads: 0 };
App({ __benchmarkBuild: ${JSON.stringify(buildId)}, __startup: startup,
  onLaunch() { startup.launchedAt = now(); }, onShow() { startup.shownAt = now(); } });
`);
}
