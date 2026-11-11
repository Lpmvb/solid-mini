import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { hashFiles } from './shared/evidence.mjs';
import { sealWeChatProject, wechatBuildInputs } from './shared/wechat-evidence.mjs';
import { componentArms, componentTemplate } from './shared/wechat-component.mjs';
import { layoutTemplate } from './shared/wechat-column-layout.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const sources = ['benchmarks/wechat/component/row.js', 'benchmarks/wechat/component/framework-row.js',
  'benchmarks/wechat/component/framework-row.mjs', 'benchmarks/wechat/component/framework-sync-row.js',
  'benchmarks/wechat/component/native-value-row.js',
  'benchmarks/wechat/component/native-deferred-row.js', 'benchmarks/wechat/component/value-row.mjs',
  'benchmarks/wechat/component/deferred-commit.mjs',
  'benchmarks/wechat/component/witness.mjs',
  'benchmarks/wechat/component/vue-row.js', 'benchmarks/wechat/component/public-row.js',
  'benchmarks/wechat/component/public-row.mjs', 'benchmarks/wechat/component/public-list-row.js',
  'benchmarks/wechat/component/public-list.wxml',
  'benchmarks/wechat/component/flat.wxml', 'benchmarks/wechat/component/wire.wxml',
  'benchmarks/wechat/component/framework.wxml',
  'benchmarks/wechat/component/flat.json', 'benchmarks/wechat/component/wire.json'];
const bundle = { bundle: true, minify: true, platform: 'neutral', conditions: ['default'], target: 'es2020',
  define: { 'process.env.NODE_ENV': '"production"' }, format: 'cjs',
  banner: { js: 'var queueMicrotask = typeof queueMicrotask === "function" ? queueMicrotask : function(fn) { Promise.resolve().then(fn); };' } };
// The native row script is shared by the flat and the column template, so each
// registered component owns its own copy and WXML.
const components = [
  { dir: 'row', script: 'row.js', wxml: 'wire.wxml', json: 'wire.json' },
  { dir: 'row-flat', script: 'row.js', wxml: 'flat.wxml', json: 'flat.json' },
  { dir: 'row-framework', script: 'framework-row.js', wxml: 'framework.wxml', json: 'wire.json' },
  { dir: 'row-framework-sync', script: 'framework-sync-row.js', wxml: 'framework.wxml', json: 'wire.json' },
  { dir: 'row-native-value', script: 'native-value-row.js', wxml: 'framework.wxml', json: 'wire.json' },
  { dir: 'row-native-deferred', script: 'native-deferred-row.js', wxml: 'framework.wxml', json: 'wire.json' },
  { dir: 'row-vue', script: 'vue-row.js', wxml: 'framework.wxml', json: 'wire.json' },
  { dir: 'row-public', script: 'public-row.js', wxml: 'framework.wxml', json: 'wire.json' },
  { dir: 'row-public-list', script: 'public-list-row.js', wxml: 'public-list.wxml', json: 'wire.json' },
];
const componentPath = arm => arm.component === 'framework' ? 'row-framework'
  : arm.component === 'framework-sync' ? 'row-framework-sync'
  : arm.component === 'native-value' ? 'row-native-value'
  : arm.component === 'native-deferred' ? 'row-native-deferred'
  : arm.component === 'vue' ? 'row-vue'
  : arm.component === 'public' ? 'row-public'
  : arm.component === 'public-list' ? 'row-public-list'
  : arm.shape === 'flat' ? 'row-flat' : 'row';
// Every page owns one row component pair. Pages that render through a component
// use their own component module so each rendered row is a real instance.
export async function buildColumnComponentProject(project, { componentFramework, glassEaselWebview, lazyCodeLoading, pageGlassEaselWebview } = {}) {
  assert(componentFramework === undefined || componentFramework === 'glass-easel', 'Unsupported component framework');
  assert(glassEaselWebview === undefined || typeof glassEaselWebview === 'boolean', 'WebView enablement must be boolean');
  assert(!glassEaselWebview || componentFramework === 'glass-easel', 'WebView glass-easel requires componentFramework');
  assert(lazyCodeLoading === undefined || lazyCodeLoading === 'requiredComponents', 'Unsupported lazy code loading mode');
  assert(pageGlassEaselWebview === undefined || typeof pageGlassEaselWebview === 'boolean', 'Page WebView enablement must be boolean');
  assert(!pageGlassEaselWebview || componentFramework === 'glass-easel', 'Page WebView glass-easel requires componentFramework');
  const pageFlags = pageGlassEaselWebview === undefined ? {} : { glassEaselWebview: pageGlassEaselWebview };
  // The component barrier budget is baked into the sealed page entry because
  // the AppService VM has no environment of its own: a run that raises it must
  // prove which budget it used from its archived project, not from the shell it
  // ran in. Read at call time so a build is decided by the environment that
  // asked for it.
  const settleBudgetMs = Number(process.env.WECHAT_COLUMN_COMPONENT_SETTLE_MS ?? 45000);
  if (!Number.isFinite(settleBudgetMs) || settleBudgetMs < 45000) {
    throw new TypeError('WECHAT_COLUMN_COMPONENT_SETTLE_MS must be at least the 45000 ms default');
  }
  const inputs = await hashFiles(root, [...await wechatBuildInputs(root), ...sources,
    'benchmarks/build-wechat-column-component.mjs', 'benchmarks/run-wechat-column-component.mjs',
    'benchmarks/wechat-column-component-driver.mjs', 'benchmarks/wechat-appservice.mjs',
    'benchmarks/templates/window-full.wxml', 'benchmarks/templates/window-columns.wxml',
    'benchmarks/tests/column-component.test.mjs', 'benchmarks/wechat/project.config.json']);
  const output = path.join(project, 'miniprogram');
  const config = JSON.parse(await readFile(path.join(root, 'benchmarks/wechat/project.config.json')));
  await mkdir(output, { recursive: true });
  await writeFile(path.join(project, 'project.config.json'), JSON.stringify({
    projectname: 'solid-mini-column-component', appid: config.appid, libVersion: '3.16.2',
    compileType: 'miniprogram', miniprogramRoot: 'miniprogram/', setting: { es6: true },
  }, null, 2));
  await writeFile(path.join(output, 'app.json'), JSON.stringify({
    pages: ['pages/startup/index', ...componentArms.map(arm => `pages/${arm.name}/index`)],
    window: { navigationBarTitleText: 'Column component control',
      ...(glassEaselWebview !== undefined && { glassEaselWebview }) },
    ...(componentFramework && { componentFramework }),
    ...(lazyCodeLoading && { lazyCodeLoading }),
  }));
  await writeFile(path.join(output, 'app.wxss'),
    'page{box-sizing:border-box}#window-summary{height:24px}.window-row{height:32px;box-sizing:border-box;white-space:nowrap;overflow:hidden;border-bottom:1px solid #ddd}\n');
  const startup = path.join(output, 'pages/startup');
  await mkdir(startup, { recursive: true });
  await writeFile(path.join(startup, 'index.js'), 'Page({data:{ok:true},onReady(){this.__renderReady=true;}});\n');
  await writeFile(path.join(startup, 'index.json'), JSON.stringify(pageFlags));
  await writeFile(path.join(startup, 'index.wxml'), '<view>Column component ready</view>\n');
  for (const component of components) {
    const dir = path.join(output, 'components', component.dir);
    await mkdir(dir, { recursive: true });
    await build({ ...bundle, entryPoints: [path.join(root, 'benchmarks/wechat/component', component.script)],
      outfile: path.join(dir, 'index.js') });
    await writeFile(path.join(dir, 'index.wxml'),
      await readFile(path.join(root, 'benchmarks/wechat/component', component.wxml), 'utf8'));
    await writeFile(path.join(dir, 'index.json'),
      await readFile(path.join(root, 'benchmarks/wechat/component', component.json), 'utf8'));
  }
  const [flat, split] = await Promise.all(['window-full.wxml', 'window-columns.wxml']
    .map(file => readFile(path.join(root, 'benchmarks/templates', file), 'utf8')));
  for (const arm of componentArms) {
    const dir = path.join(output, 'pages', arm.name);
    await mkdir(dir, { recursive: true });
    const axis = { shape: arm.shape, props: arm.shape === 'flat' ? 'row' : arm.props, window: !!arm.window };
    const page = arm.component
      ? `import {installComponentPage, registerComponentColumnPage} from './wechat-column-component-driver.mjs';
        installComponentPage(registerComponentColumnPage,${JSON.stringify(axis)},{clock:'Date.now',settleBudgetMs:${settleBudgetMs}});`
      : `import {installColumnCostPage} from './wechat-column-cost-driver.mjs';
        import {registerColumnLayoutPage} from './wechat-column-layout-driver.mjs';
        installColumnCostPage(()=>registerColumnLayoutPage(${JSON.stringify(arm.shape)}),${JSON.stringify(arm.name)},{clock:'Date.now'});`;
    await build({ ...bundle, stdin: { contents: page, resolveDir: path.join(root, 'benchmarks'), loader: 'js' },
      outfile: path.join(dir, 'index.js') });
    await writeFile(path.join(dir, 'index.wxml'), componentTemplate(arm, flat, split));
    await writeFile(path.join(dir, 'index.json'), JSON.stringify({
      ...(arm.component && { usingComponents: { 'row-view': `../../components/${componentPath(arm)}/index` } }),
      ...pageFlags,
    }));
  }
  await sealWeChatProject(root, project, inputs);
}
