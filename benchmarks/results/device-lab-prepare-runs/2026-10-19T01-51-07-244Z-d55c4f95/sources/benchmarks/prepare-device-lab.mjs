import { readFile, writeFile, mkdir, readdir, cp } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildApp } from '../compiler/index.mjs';
import base from '../examples/tsx-workbench/solid-mini.config.mjs';
import { runPaths, reserveRun, hashFiles, completeRun, failRun } from './shared/evidence.mjs';
import { prepareWeChatProject, sealWeChatProject } from './shared/wechat-evidence.mjs';
const root = fileURLToPath(new URL('../', import.meta.url));
const keyed = process.argv.includes('--keyed');
const run = runPaths(root, 'device-lab-prepare'); await reserveRun(run);
try {
  const dirs = ['src', 'compiler', 'benchmarks/device-lab', 'examples/tsx-workbench/src'];
  const files = [];
  for (const dir of dirs) for (const name of await readdir(path.join(root, dir), { recursive: true })) {
    if (/\.(tsx?|m?js|wxss)$/.test(name)) files.push(path.join(dir, name));
  }
  files.push('benchmarks/prepare-device-lab.mjs', 'benchmarks/device-lab-server.mjs',
    'benchmarks/device-lab-control.mjs', 'benchmarks/run-device-lab.mjs',
    'benchmarks/analyze-device-lab.mjs', 'package-lock.json');
  const inputs = await hashFiles(root, files);
  for (const file of files) {
    const target = path.join(run.results, 'sources', file); await mkdir(path.dirname(target), { recursive: true }); await cp(path.join(root, file), target);
  }
  const project = await prepareWeChatProject(root, run, async project => {
    const pages = Object.fromEntries(Object.entries(base.pages).map(([route, value]) => [route, { ...value, entry: 'examples/tsx-workbench/' + value.entry }]));
    const components = Object.fromEntries(Object.entries(base.components).map(([route, value]) => [route, { ...value,
      entry: 'examples/tsx-workbench/' + value.entry, style: 'examples/tsx-workbench/' + value.style }]));
    components['components/probe/index'] = { entry: 'benchmarks/device-lab/probe.tsx' };
    await buildApp({ ...base, root, minify: true, outdir: path.join(project, 'miniprogram'),
      appEntry: 'benchmarks/device-lab/app.ts', style: 'examples/tsx-workbench/src/app.wxss',
      pages: {
        'pages/native/index': { entry: 'benchmarks/device-lab/placeholder.tsx' },
        'pages/input/index': { entry: 'benchmarks/device-lab/placeholder.tsx', config: { usingComponents: { 'probe-input': '/components/probe/index' }, disableScroll: true } },
        'pages/tsx/index': { entry: keyed ? 'benchmarks/device-lab/list-keyed.tsx' : 'benchmarks/device-lab/list.tsx' }, ...pages,
      }, components });
    const output = path.join(project, 'miniprogram');
    await cp(path.join(root, 'benchmarks/device-lab/native-input.js'), path.join(output, 'pages/input/index.js'));
    await writeFile(path.join(output, 'pages/input/index.wxml'), '<view style="padding:16px"><text>INPUT LAB / raw</text><input id="raw" class="field" adjust-position="{{false}}" bindinput="input" bindblur="blur" bindconfirm="confirm"/><text>Native value / setData</text><input id="echo" class="field" adjust-position="{{false}}" value="{{echo}}" bindinput="input" bindblur="blur" bindconfirm="confirm"/><text>Native value / return string</text><input id="returned" class="field" adjust-position="{{false}}" value="{{returned}}" bindinput="input" bindblur="blur" bindconfirm="confirm"/><probe-input/></view>');
    await writeFile(path.join(output, 'components/probe/index.wxss'), '.field{border:1px solid #555;height:48px;margin:12px 0;background:white;color:black}');
    await writeFile(path.join(output, 'pages/input/index.wxss'), '.field{border:1px solid #555;height:48px;margin:12px 0;background:white;color:black}');
    await cp(path.join(root, 'benchmarks/device-lab/native-list.js'), path.join(output, 'pages/native/index.js'));
    await writeFile(path.join(output, 'pages/native/index.wxml'), '<view><text>Native task list</text><view class="row" wx:for="{{rows}}" wx:key="id" data-title="{{item.title}}"><text>{{item.title}}</text></view></view>');
    for (const route of ['native', 'tsx']) await writeFile(path.join(output, 'pages', route, 'index.wxss'), '.row{height:32px;border-bottom:1px solid #ddd}');
    const config = JSON.parse(await readFile(path.join(root, 'benchmarks/wechat/project.config.json')));
    await writeFile(path.join(project, 'project.config.json'), JSON.stringify(config, null, 2));
    const source = await readFile(path.join(output, 'app.js'), 'utf8');
    await sealWeChatProject(root, project, inputs, id => {
      if (!source.includes('__LAB_BUILD__')) throw Error('Missing build marker');
      return source.replaceAll('__LAB_BUILD__', id);
    });
  });
  await writeFile(path.join(run.results, 'preparation.json'), JSON.stringify({ state: 'prepared',
    variant: keyed ? 'stable-id' : 'default-object-identity', project }, null, 2));
  await writeFile('/tmp/solid-mini-device-lab.json', JSON.stringify({ run, project }, null, 2));
  completeRun(run); console.log(JSON.stringify({ results: run.results, project: project.project, buildId: project.buildId }));
} catch (error) { failRun(run, error); throw error; }
