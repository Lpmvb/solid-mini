import assert from 'node:assert/strict';
import { cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript-compiler';
import { buildApp, buildPage } from '../compiler/index.mjs';
import { buildUpstreamStandard, seededDataSource } from './build-upstream-standard.mjs';
import { hashFiles } from './shared/evidence.mjs';
import { sealWeChatProject } from './shared/wechat-evidence.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const original = path.join(root, 'benchmarks/upstream-standard/vendor/native-benchmark/src');

export function staticArticleJSX(wxml) {
  const prefix = 'const article = (';
  const file = ts.createSourceFile('article.tsx', prefix + wxml + ');', ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  assert.equal(file.parseDiagnostics.length, 0, 'Static article must be valid JSX');
  const edits = [];
  const visit = node => {
    // WXML displays these newlines as spaces; JSX otherwise trims inline boundaries.
    if (ts.isJsxText(node)) edits.push({ start: node.pos - prefix.length, end: node.end - prefix.length,
      text: node.text.replace(/[ \t\r\n]+/g, ' ') });
    ts.forEachChild(node, visit);
  };
  visit(file);
  for (const edit of edits.reverse()) wxml = wxml.slice(0, edit.start) + edit.text + wxml.slice(edit.end);
  return wxml;
}

export async function buildUpstreamTSX(project, options = {}) {
  const baseline = await buildUpstreamStandard(project, options);
  const source = path.join(project, 'tsx-sources');
  await mkdir(source);
  for (const name of ['page.tsx', 'coupon.tsx']) await cp(path.join(root, 'benchmarks/upstream-standard/tsx', name), path.join(source, name));
  await writeFile(path.join(source, 'data.mjs'), seededDataSource(await readFile(path.join(original, 'data.js'), 'utf8')));
  let staticWxml = await readFile(path.join(original, 'pages/static/index.html'), 'utf8');
  for (const method of ['reLaunch', 'reLaunch2']) {
    assert(staticWxml.includes(`bind:tap="${method}"`));
    staticWxml = staticWxml.replace(`bind:tap="${method}"`, `onTap={${method}}`);
  }
  staticWxml = staticArticleJSX(staticWxml);
  await writeFile(path.join(source, 'static.tsx'), `export default function Static(){
    const reLaunch=()=>wx.reLaunch({url:'/pages/solid-tsx-static/index'});
    const reLaunch2=()=>wx.reLaunch({url:'/pages/solid-tsx/index'});
    return (${staticWxml});\n}\n`);
  const program = path.join(project, 'miniprogram');
  const output = await buildApp({ root, outdir: path.join(project, 'tsx-build'), minify: options.minify ?? true,
    pages: {
      'pages/solid-tsx/index': { entry: path.join(source, 'page.tsx'), config: { usingComponents: { 'coupon-card': '/components/solid-tsx/index' } } },
      'pages/solid-tsx-static/index': { entry: path.join(source, 'static.tsx') },
    },
    components: { 'components/solid-tsx/index': { entry: path.join(source, 'coupon.tsx'), properties: { info: Object } } },
  });
  for (const folder of ['pages', 'components', 'vendor']) await cp(path.join(output.outdir, folder), path.join(program, folder), { recursive: true, force: false });
  for (const [route, from] of [['pages/solid-tsx', 'pages/solid'], ['pages/solid-tsx-static', 'pages/solid-static'], ['components/solid-tsx', 'components/solid']]) {
    await cp(path.join(program, from, 'index.wxss'), path.join(program, route, 'index.wxss'));
  }
  const app = JSON.parse(await readFile(path.join(program, 'app.json')));
  app.pages.push('pages/solid-tsx/index', 'pages/solid-tsx-static/index');
  await writeFile(path.join(program, 'app.json'), JSON.stringify(app));
  const compiler = (await readdir(path.join(root, 'compiler'))).filter(file => /\.(?:mjs|ts)$/.test(file)).map(file => 'compiler/' + file);
  const inputs = { ...baseline.inputs, ...await hashFiles(root, [...compiler,
    'benchmarks/build-upstream-tsx.mjs', 'node_modules/typescript-compiler/package.json',
    path.relative(root, fileURLToPath(import.meta.resolve('typescript-compiler')))]) };
  const appSource = await readFile(path.join(program, 'app.js'), 'utf8');
  const manifest = await sealWeChatProject(root, project, inputs, buildId => appSource.replace(baseline.buildId, buildId));
  const generated = (await readdir(source)).map(file => 'tsx-sources/' + file);
  Object.assign(manifest.artifacts, await hashFiles(project, generated));
  await writeFile(path.join(project, 'benchmark-build.json'), JSON.stringify(manifest, null, 2) + '\n');
  return { ...manifest, sources: baseline.sources };
}

export async function helloWorldTSX(output) {
  const directory = path.join(output, 'solid-tsx'); await mkdir(directory, { recursive: true });
  await buildPage({ entry: path.join(root, 'benchmarks/upstream-standard/tsx/hello.tsx'), outdir: directory, minify: true });
  await writeFile(path.join(directory, 'app.js'), 'App({});');
  await writeFile(path.join(directory, 'app.json'), '{"pages":["index"]}');
  const files = ['app.js', 'app.json', 'index.js', 'index.json', 'index.wxml', 'vendor/solid-mini.js',
    'index.recursive/index.js', 'index.recursive/index.json', 'index.recursive/index.wxml'];
  const bytes = (await Promise.all(files.map(file => readFile(path.join(directory, file))))).reduce((sum, data) => sum + data.length, 0);
  return { arm: 'solid-tsx', bytes, hashes: await hashFiles(directory, files),
    convention: 'All nine required application files, including shared minified vendor and generated recursion helper. Source maps are build diagnostics and excluded, as for the other arms.' };
}
