import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { hashFiles } from './shared/evidence.mjs';
import { sealWeChatProject, wechatBuildInputs } from './shared/wechat-evidence.mjs';
import { wechatWindowArms } from './shared/wechat-window.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
export async function buildWindowProject(project, arms = wechatWindowArms) {
  if (!Array.isArray(arms) || arms.some(arm => !wechatWindowArms.includes(arm))) {
    throw new TypeError('Invalid window project arms');
  }
  const inputs = await hashFiles(root, [...await wechatBuildInputs(root),
    'benchmarks/build-wechat-window.mjs', 'benchmarks/wechat-window-driver.mjs',
    'benchmarks/run-wechat-window.mjs', 'benchmarks/wechat-appservice.mjs',
    'benchmarks/tests/wechat-window.test.mjs', 'benchmarks/wechat/project.config.json']);
  const output = path.join(project, 'miniprogram');
  const config = JSON.parse(await readFile(path.join(root, 'benchmarks/wechat/project.config.json')));
  await mkdir(output, { recursive: true });
  await writeFile(path.join(project, 'project.config.json'), JSON.stringify({
    projectname: 'solid-mini-window', appid: config.appid, libVersion: '3.16.2',
    compileType: 'miniprogram', miniprogramRoot: 'miniprogram/', setting: { es6: true },
  }, null, 2));
  await writeFile(path.join(output, 'app.json'), JSON.stringify({
    pages: ['pages/startup/index', ...arms.map(arm => `pages/${arm}/index`)],
    window: { navigationBarTitleText: 'Window evidence' },
  }));
  await writeFile(path.join(output, 'app.wxss'),
    'page{box-sizing:border-box}#window-summary{height:24px}.window-row{height:32px;box-sizing:border-box;white-space:nowrap;overflow:hidden;border-bottom:1px solid #ddd}\n');
  const startup = path.join(output, 'pages/startup');
  await mkdir(startup, { recursive: true });
  await writeFile(path.join(startup, 'index.js'), 'Page({data:{ok:true},onReady(){this.__renderReady=true;}});\n');
  await writeFile(path.join(startup, 'index.json'), '{}');
  await writeFile(path.join(startup, 'index.wxml'), '<view id="window-startup" data-ok="{{ok}}">Window ready</view>\n');
  for (const arm of arms) {
    const dir = path.join(output, 'pages', arm);
    await mkdir(dir, { recursive: true });
    await build({ bundle: true, minify: true, platform: 'neutral', conditions: ['default'], target: 'es2020',
      define: { 'process.env.NODE_ENV': '"production"' }, format: 'cjs',
      banner: { js: 'var queueMicrotask = typeof queueMicrotask === "function" ? queueMicrotask : function(fn) { Promise.resolve().then(fn); };' },
      stdin: { contents: `import {registerWindowPage} from './adapters/wechat-window.mjs';
        import {installWindowPage} from './wechat-window-driver.mjs';
        installWindowPage(registerWindowPage,${JSON.stringify(arm)});`,
        resolveDir: path.join(root, 'benchmarks'), loader: 'js' }, outfile: path.join(dir, 'index.js') });
    const template = arm === 'window-list' ? 'window-visible.wxml'
      : arm === 'column-list' ? 'window-columns.wxml' : 'window-full.wxml';
    await writeFile(path.join(dir, 'index.wxml'), await readFile(path.join(root, 'benchmarks/templates', template)));
    await writeFile(path.join(dir, 'index.json'), '{}');
  }
  await sealWeChatProject(root, project, inputs);
}
