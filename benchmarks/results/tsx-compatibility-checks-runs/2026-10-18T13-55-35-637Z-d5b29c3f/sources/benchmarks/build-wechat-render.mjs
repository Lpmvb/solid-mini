import { build } from 'esbuild';
import { mkdir, readFile, writeFile, copyFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { hashFiles } from './shared/evidence.mjs';
import { sealWeChatProject, wechatBuildInputs } from './shared/wechat-evidence.mjs';
const bench = fileURLToPath(new URL('./', import.meta.url));
export const renderFrameworks = ['native','vue','solid','solid-projection','solid-partitioned','solid-columns','native-columns','native-path','native-path-batched'];
export const renderProject = path.join(bench, '.generated/wechat-render');
export async function buildRenderProject(project = renderProject) {
  const root = path.dirname(bench.slice(0, -1));
  const inputs = await hashFiles(root, await wechatBuildInputs(root));
  const output = path.join(project, 'miniprogram');
  const config = JSON.parse(await readFile(path.join(bench, 'wechat/project.config.json')));
  await mkdir(output, { recursive: true });
  await writeFile(path.join(project, 'project.config.json'), JSON.stringify({
    projectname: 'solid-mini-render-validation', appid: config.appid, libVersion: '3.16.2',
    compileType: 'miniprogram', miniprogramRoot: 'miniprogram/', setting: { es6: true, minified: false },
  }, null, 2));
  // DevTools can resolve the automation mainframe before the shared setting is
  // loaded. Keep the local override explicit, as in the working benchmark app.
  const privatePath = path.join(project, 'project.private.config.json');
  const privateConfig = await readFile(privatePath, 'utf8').then(JSON.parse).catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return {};
  });
  await writeFile(privatePath, JSON.stringify({ ...privateConfig, libVersion: '3.16.2' }, null, 2));
  await writeFile(path.join(output, 'app.json'), JSON.stringify({ pages: renderFrameworks.map(f => `pages/${f}/index`),
    window: { navigationBarTitleText: 'Solid Mini Render Validation' } }));
  await writeFile(path.join(output, 'app.js'), 'App({});\n');
  await writeFile(path.join(output, 'app.wxss'), 'page{padding:16px;box-sizing:border-box}.title{font-size:24px;font-weight:bold}\n');
  await copyFile(path.join(bench, 'NOTICE.md'), path.join(output, 'THIRD_PARTY_NOTICE.md'));
  const pageTemplate = await readFile(path.join(bench, 'templates/page.wxml'), 'utf8');
  const couponTemplate = await readFile(path.join(bench, 'templates/coupon.wxml'), 'utf8');
  const production = { bundle: true, minify: true, platform: 'neutral', conditions: ['default'], target: 'es2020',
    define: { 'process.env.NODE_ENV': '"production"' }, format: 'cjs',
    banner: { js: 'var queueMicrotask = typeof queueMicrotask === "function" ? queueMicrotask : function(fn) { Promise.resolve().then(fn); };' } };
  for (const framework of renderFrameworks) {
    const columns = framework.endsWith('-columns');
    const componentAdapter = columns ? `${framework}-component` : framework.startsWith('native') ? 'native' : framework === 'vue' ? 'vue' : 'solid';
    const pageDir = path.join(output, 'pages', framework);
    const componentDir = path.join(output, 'components', `${framework}-coupon`);
    await mkdir(pageDir, { recursive: true }); await mkdir(componentDir, { recursive: true });
    await build({ ...production, stdin: { contents: `import {registerPage} from './adapters/${framework}.mjs'; import {installRenderPage} from './wechat-render-driver.mjs'; installRenderPage(registerPage,'${framework}');`,
      resolveDir: bench, loader: 'js' }, outfile: path.join(pageDir, 'index.js') });
    await build({ ...production, stdin: { contents: `import {registerComponent} from './adapters/${componentAdapter}.mjs'; import {installRenderComponent} from './wechat-render-driver.mjs'; installRenderComponent(registerComponent);`,
      resolveDir: bench, loader: 'js' }, outfile: path.join(componentDir, 'index.js') });
    let page = pageTemplate;
    page = page.replace('<view wx:if=', '<view id="render-summary" data-count="{{show2 ? listData2.length : listData.length}}" data-branch="{{show2 ? \'background\' : \'foreground\'}}">{{show2 ? \'不可用券\' : \'可用券\'}}：{{show2 ? listData2.length : listData.length}}</view>\n<view wx:if=');
    if (columns) page = page.replace(/\b(listData2|listData)\b/g, name => `${name}Meta`)
      .replace('info="{{item}}" />', 'info="{{item}}" amount="{{listDataAmounts[index]}}" />')
      .replace('info="{{item}}" />', 'info="{{item}}" amount="{{listData2Amounts[index]}}" />');
    let coupon = couponTemplate.replace('class="coupon ', 'class="coupon render-card ')
      .replace('bindtap="toggleSelect"', 'data-id="{{info.id}}" data-type="{{info.type}}" data-city="{{info.city}}" data-limit="{{info.limit}}" data-date="{{info.date}}" data-valid="{{info.valid}}" data-selected="{{selected}}" bindtap="toggleSelect"')
      .replace('class="num"', 'class="num" data-amount="{{info.amount}}"');
    if (columns) coupon = coupon.replaceAll('info.amount', 'amount');
    await writeFile(path.join(pageDir, 'index.wxml'), page);
    await writeFile(path.join(componentDir, 'index.wxml'), coupon);
    await writeFile(path.join(pageDir, 'index.json'), JSON.stringify({ usingComponents: { 'coupon-card': `/components/${framework}-coupon/index` } }));
    await writeFile(path.join(componentDir, 'index.json'), '{"component":true}');
    await copyFile(path.join(bench, 'templates/page.wxss'), path.join(pageDir, 'index.wxss'));
    await copyFile(path.join(bench, 'templates/coupon.wxss'), path.join(componentDir, 'index.wxss'));
  }
  await sealWeChatProject(root, project, inputs);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) { await buildRenderProject(); console.log('Nine production WeChat renderer pages built.'); }
