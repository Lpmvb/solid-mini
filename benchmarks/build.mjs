import { build } from 'esbuild';
import { mkdir, writeFile, copyFile, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { hashFiles } from './shared/evidence.mjs';
import { sealWeChatProject, wechatBuildInputs } from './shared/wechat-evidence.mjs';
const root = fileURLToPath(new URL('../', import.meta.url));
const bench = path.join(root, 'benchmarks');
const banner = 'var queueMicrotask = typeof queueMicrotask === "function" ? queueMicrotask : function(fn) { Promise.resolve().then(fn); };';
const production = { bundle: true, minify: true, platform: 'neutral', conditions: ['default'], target: 'es2020',
  define: { 'process.env.NODE_ENV': '"production"' }, banner: { js: banner }, format: 'cjs' };
export async function buildNodeBundles(generated = path.join(bench, '.generated')) {
for (const framework of ['solid', 'vue', 'native']) {
  await build({ ...production, entryPoints: [path.join(bench, 'adapters', `${framework}.mjs`)],
    outfile: path.join(generated, 'node', `${framework}.cjs`) });
}
const footprints = {
  solid: `export {definePage,defineComponent,createSignal,createMemo,createStore,onReady,onCleanup} from './src/index.ts';`,
  vue: `export {definePage,defineComponent,ref,computed,reactive,onReady,onScopeDispose} from '@vue-mini/core';`,
};
for (const [framework, contents] of Object.entries(footprints)) {
  await build({ ...production, stdin: { contents, resolveDir: root, loader: 'js' },
    outfile: path.join(generated, 'size', `${framework}.cjs`) });
}
}

export async function buildLegacyProject(project = path.join(bench, process.env.WECHAT_PROJECT ?? 'wechat')) {
// Build a single project with identical templates for each implementation.
const inputs = await hashFiles(root, await wechatBuildInputs(root));
const output = path.join(project, 'miniprogram');
await mkdir(output, { recursive: true });
await copyFile(path.join(bench, 'NOTICE.md'), path.join(output, 'THIRD_PARTY_NOTICE.md'));
let previousConfig = {};
try { previousConfig = JSON.parse(await readFile(path.join(project, 'project.config.json'), 'utf8')); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
await writeFile(path.join(project, 'project.config.json'), JSON.stringify({
  description: 'Vue Mini / Solid Mini 同场景 benchmark', projectname: 'solid-mini-benchmark',
  appid: process.env.WECHAT_APPID ?? previousConfig.appid ??
    JSON.parse(await readFile(path.join(bench, 'wechat/project.config.json'))).appid,
  compileType: 'miniprogram', miniprogramRoot: 'miniprogram/',
  libVersion: process.env.WECHAT_LIB_VERSION ?? previousConfig.libVersion ?? '3.16.2',
  setting: { es6: true, minified: false, urlCheck: false },
}, null, 2));
await writeFile(path.join(output, 'app.json'), JSON.stringify({ pages: ['pages/native/index','pages/vue/index','pages/solid/index'],
  window: { navigationBarTitleText: 'Solid Mini Benchmark' } }, null, 2));
await writeFile(path.join(output, 'app.js'), 'App({});\n');
await writeFile(path.join(output, 'app.wxss'), 'page{padding:16px;box-sizing:border-box}.title{font-size:24px;font-weight:bold}\n');
for (const framework of ['solid', 'vue', 'native']) {
  const pageDir = path.join(output, 'pages', framework);
  const componentDir = path.join(output, 'components', `${framework}-coupon`);
  await mkdir(pageDir, { recursive: true }); await mkdir(componentDir, { recursive: true });
  await build({ ...production, stdin: { contents: `import {registerPage} from './adapters/${framework}.mjs'; import {installPage} from './wechat-driver.mjs'; installPage(registerPage, '${framework}');`,
    resolveDir: bench, loader: 'js' }, outfile: path.join(pageDir, 'index.js') });
  await build({ ...production, stdin: { contents: `import {registerComponent} from './adapters/${framework}.mjs'; import {installComponent} from './wechat-driver.mjs'; installComponent(registerComponent);`,
    resolveDir: bench, loader: 'js' }, outfile: path.join(componentDir, 'index.js') });
  await writeFile(path.join(pageDir, 'index.json'), JSON.stringify({ usingComponents: { 'coupon-card': `/components/${framework}-coupon/index` } }));
  await writeFile(path.join(componentDir, 'index.json'), '{"component":true}');
  for (const suffix of ['wxml', 'wxss']) {
    await copyFile(path.join(bench, 'templates', `page.${suffix}`), path.join(pageDir, `index.${suffix}`));
    await copyFile(path.join(bench, 'templates', `coupon.${suffix}`), path.join(componentDir, `index.${suffix}`));
  }
}
await sealWeChatProject(root, project, inputs);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await buildNodeBundles();
  await buildLegacyProject();
  console.log('Production benchmark bundles and WeChat project built.');
}
