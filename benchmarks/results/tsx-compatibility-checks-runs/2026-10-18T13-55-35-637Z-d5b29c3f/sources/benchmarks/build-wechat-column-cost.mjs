import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { hashFiles } from './shared/evidence.mjs';
import { sealWeChatProject, wechatBuildInputs } from './shared/wechat-evidence.mjs';
import { columnCostArms } from './shared/wechat-column-cost.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
export async function buildColumnCostProject(project) {
  const inputs = await hashFiles(root, [...await wechatBuildInputs(root),
    'benchmarks/build-wechat-column-cost.mjs', 'benchmarks/run-wechat-column-cost.mjs',
    'benchmarks/wechat-column-cost-driver.mjs', 'benchmarks/wechat-window-driver.mjs',
    'benchmarks/wechat-appservice.mjs', 'benchmarks/tests/column-cost.test.mjs',
    'benchmarks/wechat/project.config.json']);
  const output = path.join(project, 'miniprogram');
  const config = JSON.parse(await readFile(path.join(root, 'benchmarks/wechat/project.config.json')));
  await mkdir(output, { recursive: true });
  await writeFile(path.join(project, 'project.config.json'), JSON.stringify({
    projectname: 'solid-mini-column-cost', appid: config.appid, libVersion: '3.16.2',
    compileType: 'miniprogram', miniprogramRoot: 'miniprogram/', setting: { es6: true },
  }, null, 2));
  await writeFile(path.join(output, 'app.json'), JSON.stringify({
    pages: ['pages/startup/index', ...columnCostArms.map(arm => `pages/${arm.name}/index`)],
    window: { navigationBarTitleText: 'Column cost control' },
  }));
  await writeFile(path.join(output, 'app.wxss'),
    'page{box-sizing:border-box}#window-summary{height:24px}.window-row{height:32px;box-sizing:border-box;white-space:nowrap;overflow:hidden;border-bottom:1px solid #ddd}\n');
  const startup = path.join(output, 'pages/startup');
  await mkdir(startup, { recursive: true });
  await writeFile(path.join(startup, 'index.js'), 'Page({data:{ok:true},onReady(){this.__renderReady=true;}});\n');
  await writeFile(path.join(startup, 'index.json'), '{}');
  await writeFile(path.join(startup, 'index.wxml'), '<view>Column cost ready</view>\n');
  for (const arm of columnCostArms) {
    const dir = path.join(output, 'pages', arm.name);
    await mkdir(dir, { recursive: true });
    await build({ bundle: true, minify: true, platform: 'neutral', conditions: ['default'], target: 'es2020',
      define: { 'process.env.NODE_ENV': '"production"' }, format: 'cjs',
      banner: { js: 'var queueMicrotask = typeof queueMicrotask === "function" ? queueMicrotask : function(fn) { Promise.resolve().then(fn); };' },
      stdin: { contents: `import {installColumnCostPage,registerNativeCostPage} from './wechat-column-cost-driver.mjs';
        ${arm.framework ? "import {registerWindowPage} from './adapters/wechat-window.mjs';" : ''}
        installColumnCostPage(${arm.framework ? `()=>registerWindowPage(${JSON.stringify(arm.framework)})`
          : `()=>registerNativeCostPage(${arm.split})`},${JSON.stringify(arm.name)});`,
        resolveDir: path.join(root, 'benchmarks'), loader: 'js' }, outfile: path.join(dir, 'index.js') });
    let template = await readFile(path.join(root, 'benchmarks/templates',
      arm.split ? 'window-columns.wxml' : 'window-full.wxml'), 'utf8');
    if (!arm.branches) {
      template = template.replace(/    <text wx:if[^]*?<\/text>\n    <text wx:else[^]*?<\/text>\n/, '');
      if (template.includes('window-high') || template.includes('window-low')) {
        throw new Error('Plain template still has conditional branches');
      }
    }
    await writeFile(path.join(dir, 'index.wxml'), template);
    await writeFile(path.join(dir, 'index.json'), '{}');
  }
  await sealWeChatProject(root, project, inputs);
}
