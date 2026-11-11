import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { hashFiles } from './shared/evidence.mjs';
import { sealWeChatProject, wechatBuildInputs } from './shared/wechat-evidence.mjs';
import { columnArms } from './shared/column-cases.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
export async function buildColumnProject(project, { ui = false } = {}) {
  const inputs = await hashFiles(root, [...await wechatBuildInputs(root),
    'benchmarks/build-wechat-columns.mjs', 'benchmarks/wechat-column-driver.mjs',
    'benchmarks/run-wechat-columns.mjs',
    ...(ui ? ['benchmarks/wechat-column-ui-driver.mjs', 'benchmarks/run-wechat-column-ui.mjs'] : [])]);
  const output = path.join(project, 'miniprogram');
  const config = JSON.parse(await readFile(path.join(root, 'benchmarks/wechat/project.config.json')));
  await mkdir(output, { recursive: true });
  await writeFile(path.join(project, 'project.config.json'), JSON.stringify({
    projectname: 'solid-mini-columns', appid: config.appid, libVersion: '3.16.2',
    compileType: 'miniprogram', miniprogramRoot: 'miniprogram/', setting: { es6: true, minified: false },
  }, null, 2));
  await writeFile(path.join(output, 'app.js'), 'App({});\n');
  await writeFile(path.join(output, 'app.json'), JSON.stringify({
    pages: ['pages/startup/index', ...columnArms.map(arm => `pages/${arm.name}/index`)],
    window: { navigationBarTitleText: 'Column evidence' },
  }));
  await writeFile(path.join(output, 'app.wxss'), 'page{padding:8px;box-sizing:border-box}.columns-row{min-height:24px;overflow-wrap:break-word;border-bottom:1px solid #ddd}\n');
  // A native landing page lets AppService initialize before loading any arm;
  // setup/navigation is outside every column timing interval.
  const startup = path.join(output, 'pages/startup');
  await mkdir(startup, { recursive: true });
  await writeFile(path.join(startup, 'index.js'), 'Page({data:{ok:true},onReady(){this.__renderReady=true;}});\n');
  await writeFile(path.join(startup, 'index.json'), '{}');
  await writeFile(path.join(startup, 'index.wxml'), '<view id="columns-startup" data-ok="{{ok}}">Columns ready</view>\n');
  for (const arm of columnArms) {
    const dir = path.join(output, 'pages', arm.name);
    await mkdir(dir, { recursive: true });
    await build({ bundle: true, minify: true, platform: 'neutral', conditions: ['default'], target: 'es2020',
      define: { 'process.env.NODE_ENV': '"production"' }, format: 'cjs',
      banner: { js: 'var queueMicrotask = typeof queueMicrotask === "function" ? queueMicrotask : function(fn) { Promise.resolve().then(fn); };' },
      stdin: { contents: ui
        ? `import {registerPage} from './adapters/column-comparison.mjs'; import {installColumnUiPage} from './wechat-column-ui-driver.mjs'; installColumnUiPage(registerPage,${JSON.stringify(arm)});`
        : `import {registerPage} from './adapters/column-comparison.mjs'; import {installColumnPage} from './wechat-column-driver.mjs'; installColumnPage(registerPage,${JSON.stringify(arm)});`,
        resolveDir: path.join(root, 'benchmarks'), loader: 'js' }, outfile: path.join(dir, 'index.js') });
    await writeFile(path.join(dir, 'index.wxml'), await readFile(path.join(root, 'benchmarks/templates',
      ui ? arm.template.replace('.wxml', '-ui.wxml') : arm.template)));
    await writeFile(path.join(dir, 'index.json'), '{}');
  }
  await sealWeChatProject(root, project, inputs);
}
