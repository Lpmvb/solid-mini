import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { hashFiles } from './shared/evidence.mjs';
import { sealWeChatProject, wechatBuildInputs } from './shared/wechat-evidence.mjs';
import { columnLayoutArms, layoutTemplate } from './shared/wechat-column-layout.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
export async function buildColumnLayoutProject(project) {
  const inputs = await hashFiles(root, [...await wechatBuildInputs(root),
    'benchmarks/build-wechat-column-layout.mjs', 'benchmarks/run-wechat-column-layout.mjs',
    'benchmarks/wechat-column-layout-driver.mjs', 'benchmarks/wechat-column-cost-driver.mjs',
    'benchmarks/wechat-window-driver.mjs', 'benchmarks/wechat-appservice.mjs',
    'benchmarks/tests/column-layout.test.mjs', 'benchmarks/wechat/project.config.json']);
  const output = path.join(project, 'miniprogram');
  const config = JSON.parse(await readFile(path.join(root, 'benchmarks/wechat/project.config.json')));
  await mkdir(output, { recursive: true });
  await writeFile(path.join(project, 'project.config.json'), JSON.stringify({
    projectname: 'solid-mini-column-layout', appid: config.appid, libVersion: '3.16.2',
    compileType: 'miniprogram', miniprogramRoot: 'miniprogram/', setting: { es6: true },
  }, null, 2));
  await writeFile(path.join(output, 'app.json'), JSON.stringify({
    pages: ['pages/startup/index', ...columnLayoutArms.map(arm => `pages/${arm.name}/index`)],
    window: { navigationBarTitleText: 'Column layout control' },
  }));
  await writeFile(path.join(output, 'app.wxss'),
    'page{box-sizing:border-box}#window-summary{height:24px}.window-row{height:32px;box-sizing:border-box;white-space:nowrap;overflow:hidden;border-bottom:1px solid #ddd}\n');
  const startup = path.join(output, 'pages/startup');
  await mkdir(startup, { recursive: true });
  await writeFile(path.join(startup, 'index.js'), 'Page({data:{ok:true},onReady(){this.__renderReady=true;}});\n');
  await writeFile(path.join(startup, 'index.json'), '{}');
  await writeFile(path.join(startup, 'index.wxml'), '<view>Column layout ready</view>\n');
  const [flat, split] = await Promise.all(['window-full.wxml', 'window-columns.wxml']
    .map(file => readFile(path.join(root, 'benchmarks/templates', file), 'utf8')));
  for (const arm of columnLayoutArms) {
    const dir = path.join(output, 'pages', arm.name);
    await mkdir(dir, { recursive: true });
    await build({ bundle: true, minify: true, platform: 'neutral', conditions: ['default'], target: 'es2020',
      define: { 'process.env.NODE_ENV': '"production"' }, format: 'cjs',
      banner: { js: 'var queueMicrotask = typeof queueMicrotask === "function" ? queueMicrotask : function(fn) { Promise.resolve().then(fn); };' },
      stdin: { contents: `import {installColumnCostPage} from './wechat-column-cost-driver.mjs';
        import {registerColumnLayoutPage} from './wechat-column-layout-driver.mjs';
        installColumnCostPage(()=>registerColumnLayoutPage(${JSON.stringify(arm.shape)}),${JSON.stringify(arm.name)},{clock:'Date.now'});`,
        resolveDir: path.join(root, 'benchmarks'), loader: 'js' }, outfile: path.join(dir, 'index.js') });
    await writeFile(path.join(dir, 'index.wxml'), layoutTemplate(arm, flat, split));
    await writeFile(path.join(dir, 'index.json'), '{}');
  }
  await sealWeChatProject(root, project, inputs);
}
