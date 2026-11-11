import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile, readdir, copyFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { hashFiles, verifyHashes } from './shared/evidence.mjs';
import { sealWeChatProject } from './shared/wechat-evidence.mjs';
import { arms } from './upstream-standard/protocol.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const standard = path.join(root, 'benchmarks/upstream-standard');
const vendor = path.join(standard, 'vendor');
const native = path.join(vendor, 'native-benchmark/src');
const settings = { bundle: true, minify: true, format: 'cjs', platform: 'neutral', target: 'es2020',
  conditions: ['default'], define: { 'process.env.NODE_ENV': '"production"' },
  banner: { js: 'var queueMicrotask=typeof queueMicrotask==="function"?queueMicrotask:fn=>Promise.resolve().then(fn);' } };
const styles = source => source.replace(/(-?(?:\d*\.)?\d+)px\b/g, '$1rpx');

export function seededDataSource(source) {
  assert.equal((source.match(/Math.random\(\)/g) ?? []).length, 1);
  return source.replace('Math.random()', '__random()').replace('++id', '++getApp().__standard.dataId')
    + '\nfunction __random(){const c=getApp().__standard; let s=c.randomState; s^=s<<13; s^=s>>>17; s^=s<<5; c.randomState=s; return (s>>>0)/4294967296;}\n';
}

export async function buildUpstreamStandard(project, { componentFramework } = {}) {
  assert(componentFramework === undefined || componentFramework === 'glass-easel', 'Unsupported component framework');
  const files = (await Promise.all(['src', 'benchmarks/shared', 'benchmarks/upstream-standard',
    'node_modules/@solidjs/signals', 'node_modules/@vue-mini/core', 'node_modules/@vue/reactivity',
    'node_modules/@vue/shared', 'node_modules/solid-js'].map(async dir =>
    (await readdir(path.join(root, dir), { recursive: true, withFileTypes: true }))
      .filter(entry => entry.isFile()).map(entry => path.relative(root, path.join(entry.parentPath, entry.name)))))).flat();
  files.push('package.json', 'package-lock.json', 'benchmarks/build-upstream-standard.mjs',
    'benchmarks/run-upstream-standard.mjs', 'benchmarks/wechat-appservice.mjs', 'benchmarks/wechat-ready.mjs',
    'benchmarks/wechat-long-call.mjs', 'benchmarks/wechat/project.config.json');
  const inputs = await hashFiles(root, files);
  const sources = JSON.parse(await readFile(path.join(standard, 'sources.json')));
  for (const [repo, source] of Object.entries(sources)) await verifyHashes(path.join(vendor, repo), source.files);
  const program = path.join(project, 'miniprogram'); await mkdir(program, { recursive: true });
  const plugin = arm => ({ name: 'documented-upstream-adaptations', setup(api) {
    api.onResolve({ filter: /(?:^|\/)proxy$/ }, () => ({ path: path.join(standard, 'proxy-shim.mjs') }));
    api.onLoad({ filter: /vendor\/(?:native|vue-mini)-benchmark\/src\/data\.js$/ }, async args => {
      const source = seededDataSource(await readFile(args.path, 'utf8'));
      return { contents: source, loader: 'js', resolveDir: path.dirname(args.path) };
    });
    api.onLoad({ filter: /vendor\/(?:native|vue-mini)-benchmark\/src\/(?:pages|components)\/.*\.js$/ }, async args => {
      let source = await readFile(args.path, 'utf8');
      source = source.replaceAll("'/pages/index/index'", `'/pages/${arm}/index'`)
        .replaceAll("'/pages/static/index'", `'/pages/${arm}-static/index'`);
      // The upstream post-flush modal is presentation; every arm uses the same callback timer.
      if (arm === 'vue' && args.path.includes('/components/')) {
        const block = source.match(/    watch\([\s\S]*?\n    \);/);
        assert(block, 'Pin the Vue modal watcher before removing it'); source = source.replace(block[0], '');
      }
      return { contents: source, loader: 'js', resolveDir: path.dirname(args.path) };
    });
  } });
  const emit = async (file, contents, plugins = []) => {
    await mkdir(path.dirname(file), { recursive: true });
    await build({ ...settings, stdin: { contents, resolveDir: root, loader: 'js' }, outfile: file, plugins });
  };
  for (const arm of arms) {
    const original = arm === 'vue' ? path.join(vendor, 'vue-mini-benchmark/src') : native;
    for (const type of ['page', 'component', 'static']) {
      const directory = path.join(program, type === 'component' ? `components/${arm}` : `pages/${arm}${type === 'static' ? '-static' : ''}`);
      await mkdir(directory, { recursive: true });
      const folder = type === 'component' ? 'components/coupon-card' : type === 'static' ? 'pages/static' : 'pages/index';
      let contents;
      if (arm !== 'solid') contents = `import ${JSON.stringify(path.join(original, folder, 'index.js'))};`;
      else if (type === 'static') contents = `import {definePage} from './src/index.ts';definePage(()=>({methods:{reLaunch(){wx.reLaunch({url:'/pages/solid-static/index'})},reLaunch2(){wx.reLaunch({url:'/pages/solid/index'})}}}));`;
      else contents = `import {${type === 'page' ? 'registerPage' : 'registerComponent'}} from './benchmarks/upstream-standard/solid.mjs';${type === 'page' ? 'registerPage' : 'registerComponent'}();`;
      await emit(path.join(directory, 'index.js'), contents, [plugin(arm)]);
      // Identical native source, including its literal v-if/v-else attributes, for every arm.
      await writeFile(path.join(directory, 'index.wxml'), await readFile(path.join(native, folder, 'index.html')));
      await writeFile(path.join(directory, 'index.wxss'), styles(await readFile(path.join(native, folder, 'index.css'), 'utf8')));
      await writeFile(path.join(directory, 'index.json'), JSON.stringify(type === 'component' ? { component: true }
        : type === 'static' ? {} : { usingComponents: { 'coupon-card': `/components/${arm}/index` } }));
    }
  }
  await writeFile(path.join(program, 'app.wxss'), styles(await readFile(path.join(native, 'app.css'), 'utf8')));
  await writeFile(path.join(program, 'app.json'), JSON.stringify({ pages: ['pages/blank/index', ...arms.flatMap(arm => [`pages/${arm}/index`, `pages/${arm}-static/index`])],
    window: { navigationBarTitleText: 'Upstream standard benchmark' },
    ...(componentFramework && { componentFramework }) }));
  const blank = path.join(program, 'pages/blank'); await mkdir(blank, { recursive: true });
  await writeFile(path.join(blank, 'index.js'), 'Page({});');
  await writeFile(path.join(blank, 'index.wxml'), '<view>Benchmark controller</view>');
  await writeFile(path.join(blank, 'index.json'), '{}');
  const config = JSON.parse(await readFile(path.join(root, 'benchmarks/wechat/project.config.json')));
  await writeFile(path.join(project, 'project.config.json'), JSON.stringify({ ...config,
    projectname: 'solid-mini-upstream-standard', setting: { es6: true, minified: false, urlCheck: false } }, null, 2));
  await copyFile(path.join(vendor, 'native-benchmark/LICENSE'), path.join(program, 'THIRD_PARTY_NOTICE.md'));
  const app = await build({ ...settings, write: false, stdin: { contents: `import {install,initialControl} from './benchmarks/upstream-standard/instrument.mjs';
    install();App({__benchmarkBuild:'__BUILD_ID__',__standard:initialControl()});`, resolveDir: root } });
  const appSource = app.outputFiles[0].text;
  const manifest = await sealWeChatProject(root, project, inputs, buildId => appSource.replace('__BUILD_ID__', buildId));
  return { ...manifest, sources };
}

export async function helloWorldSizes(output) {
  const sizes = [];
  for (const arm of arms) {
    const directory = path.join(output, arm); await mkdir(directory, { recursive: true });
    const contents = arm === 'native' ? `Page({data:{message:'Hello World'}});`
      : arm === 'vue' ? `import {definePage,ref} from '@vue-mini/core';definePage(()=>({message:ref('Hello World')}));`
        : `import {definePage} from './src/index.ts';definePage(()=>({data:{message:()=> 'Hello World'}}));`;
    const result = await build({ ...settings, write: false, stdin: { contents, resolveDir: root } });
    const files = { 'app.js': 'App({});', 'app.json': '{"pages":["index"]}', 'index.js': result.outputFiles[0].text,
      'index.json': '{}', 'index.wxml': '<view>{{message}}</view>' };
    for (const [name, body] of Object.entries(files)) await writeFile(path.join(directory, name), body);
    sizes.push({ arm, bytes: Object.values(files).reduce((sum, body) => sum + Buffer.byteLength(body), 0),
      jsBytes: Buffer.byteLength(files['index.js']), hashes: await hashFiles(directory, Object.keys(files)) });
  }
  return sizes;
}
