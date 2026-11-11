// Dedicated renderer project for the public list API. Kept separate from
// build-wechat-render.mjs so the archived nine-framework evidence and its
// recorded hashes stay untouched.
import { build } from 'esbuild';
import { mkdir, readFile, writeFile, copyFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { hashFiles } from './shared/evidence.mjs';
import { sealWeChatProject, wechatBuildInputs } from './shared/wechat-evidence.mjs';
const bench = fileURLToPath(new URL('./', import.meta.url));
export const listFrameworks = ['native', 'solid-list'];
export const listProject = path.join(bench, '.generated/wechat-list');

export async function buildListProject(project = listProject) {
  const root = path.dirname(bench.slice(0, -1));
  const inputs = await hashFiles(root, await wechatBuildInputs(root));
  const output = path.join(project, 'miniprogram');
  const config = JSON.parse(await readFile(path.join(bench, 'wechat/project.config.json')));
  await mkdir(output, { recursive: true });
  await writeFile(path.join(project, 'project.config.json'), JSON.stringify({
    projectname: 'solid-mini-list-validation', appid: config.appid, libVersion: '3.16.2',
    compileType: 'miniprogram', miniprogramRoot: 'miniprogram/', setting: { es6: true, minified: false },
  }, null, 2));
  const privatePath = path.join(project, 'project.private.config.json');
  const privateConfig = await readFile(privatePath, 'utf8').then(JSON.parse).catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return {};
  });
  await writeFile(privatePath, JSON.stringify({ ...privateConfig, libVersion: '3.16.2' }, null, 2));
  await writeFile(path.join(output, 'app.json'), JSON.stringify({ pages: listFrameworks.map(f => `pages/${f}/index`),
    window: { navigationBarTitleText: 'Solid Mini List Validation' } }));
  await writeFile(path.join(output, 'app.js'), 'App({});\n');
  await writeFile(path.join(output, 'app.wxss'), 'page{padding:16px;box-sizing:border-box}.title{font-size:24px;font-weight:bold}\n');
  await copyFile(path.join(bench, 'NOTICE.md'), path.join(output, 'THIRD_PARTY_NOTICE.md'));
  const pageTemplate = await readFile(path.join(bench, 'templates/page.wxml'), 'utf8');
  const couponTemplate = await readFile(path.join(bench, 'templates/coupon.wxml'), 'utf8');
  const production = { bundle: true, minify: true, platform: 'neutral', conditions: ['default'], target: 'es2020',
    define: { 'process.env.NODE_ENV': '"production"' }, format: 'cjs',
    banner: { js: 'var queueMicrotask = typeof queueMicrotask === "function" ? queueMicrotask : function(fn) { Promise.resolve().then(fn); };' } };
  for (const framework of listFrameworks) {
    const adapter = framework === 'native' ? 'native' : 'solid-list-render';
    const componentAdapter = framework === 'native' ? 'native' : 'solid';
    const pageDir = path.join(output, 'pages', framework);
    const componentDir = path.join(output, 'components', `${framework}-coupon`);
    await mkdir(pageDir, { recursive: true }); await mkdir(componentDir, { recursive: true });
    await build({ ...production, stdin: { contents: `import {registerPage} from './adapters/${adapter}.mjs'; import {installRenderPage} from './wechat-render-driver.mjs'; installRenderPage(registerPage,'${framework}');`,
      resolveDir: bench, loader: 'js' }, outfile: path.join(pageDir, 'index.js') });
    await build({ ...production, stdin: { contents: `import {registerComponent} from './adapters/${componentAdapter}.mjs'; import {installRenderComponent} from './wechat-render-driver.mjs'; installRenderComponent(registerComponent);`,
      resolveDir: bench, loader: 'js' }, outfile: path.join(componentDir, 'index.js') });
    const page = pageTemplate.replace('<view wx:if=',
      '<view id="render-summary" data-count="{{show2 ? listData2.length : listData.length}}" data-branch="{{show2 ? \'background\' : \'foreground\'}}">{{show2 ? \'不可用券\' : \'可用券\'}}：{{show2 ? listData2.length : listData.length}}</view>\n<view wx:if=');
    const coupon = couponTemplate.replace('class="coupon ', 'class="coupon render-card ')
      .replace('bindtap="toggleSelect"', 'data-id="{{info.id}}" data-type="{{info.type}}" data-city="{{info.city}}" data-limit="{{info.limit}}" data-date="{{info.date}}" data-valid="{{info.valid}}" data-selected="{{selected}}" bindtap="toggleSelect"')
      .replace('class="num"', 'class="num" data-amount="{{info.amount}}"');
    await writeFile(path.join(pageDir, 'index.wxml'), page);
    await writeFile(path.join(componentDir, 'index.wxml'), coupon);
    await writeFile(path.join(pageDir, 'index.json'), JSON.stringify({ usingComponents: { 'coupon-card': `/components/${framework}-coupon/index` } }));
    await writeFile(path.join(componentDir, 'index.json'), '{"component":true}');
    await copyFile(path.join(bench, 'templates/page.wxss'), path.join(pageDir, 'index.wxss'));
    await copyFile(path.join(bench, 'templates/coupon.wxss'), path.join(componentDir, 'index.wxss'));
  }
  await sealWeChatProject(root, project, inputs);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) { await buildListProject(); console.log('List validation WeChat pages built.'); }
