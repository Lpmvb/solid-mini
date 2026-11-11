import assert from 'node:assert/strict';
import { cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { build } from 'esbuild';
import { bounded } from './wechat-appservice.mjs';
import { openWeChatProject, runWeChatCli } from './shared/wechat-launch.mjs';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const { values } = parseArgs({ options: { 'source-run': { type: 'string' }, 'previous-project': { type: 'string' },
  'previous-build': { type: 'string' }, port: { type: 'string', default: '9573' } } });
assert(values['source-run'] && values['previous-project'] && values['previous-build']);
assert(/^[a-z0-9-]+$/i.test(values['source-run']));
const port = Number(values.port), previous = path.resolve(values['previous-project']);
assert(Number.isInteger(port) && port > 0 && port < 65536);
const run = runPaths(root, 'wechat-tsx-performance'); await reserveRun(run);
const result = { runId: run.id, buildId: `tsx-performance-${run.id}`, project: path.join(run.generated, 'project'),
  layer: 'WeChat simulator warm page mount and actual WXML; not full app cold launch or device performance',
  port, previous, samples: [], exceptions: [], events: [] };
const save = () => writeFile(path.join(run.results, 'results.json'), JSON.stringify(result, null, 2) + '\n');
let mini;
function replay(patches, initial = {}) {
  const data = JSON.parse(JSON.stringify(initial));
  for (const json of patches) for (const [key, value] of Object.entries(JSON.parse(json))) {
    const parts = key.replace(/\[(\d+)\]/g, '.$1').split('.'); let target = data;
    for (const part of parts.slice(0, -1)) target = target[part] ??= {};
    target[parts.at(-1)] = value;
  }
  return data;
}
function modelValues(mode, data) {
  if (mode !== 'tsx') return data.rows.map(row => row.value);
  let list;
  function find(node) { if (!node || typeof node !== 'object') return;
    if (node.t === 'sm_list') { list = node; return; } for (const child of Object.values(node)) find(child); }
  find(data); return list.items.map(item => item.node.c0.v);
}
try {
  const source = path.join(root, 'benchmarks/results/tsx-runs', values['source-run']);
  const node = JSON.parse(await readFile(path.join(source, 'tsx.json')));
  await verifyHashes(root, { ...node.hashes, ...node.bundleHashes });
  result.hashes = { ...node.hashes, ...node.bundleHashes, ...await hashFiles(root, ['benchmarks/run-wechat-tsx-performance.mjs',
    'benchmarks/shared/tsx-wechat-driver.mjs', 'benchmarks/shared/wechat-launch.mjs', 'benchmarks/wechat-appservice.mjs',
    path.relative(root, path.join(source, 'tsx.json'))]) };
  const program = path.join(result.project, 'miniprogram'); await mkdir(program, { recursive: true });
  await cp(path.join(source, 'artifacts/workloads'), program, { recursive: true });
  for (const mode of ['native', 'bindings', 'tsx']) {
    const directory = path.join(program, mode);
    const body = 'const __bench = getApp().__tsxControls;\n' + await readFile(path.join(directory, 'index.js'), 'utf8');
    await writeFile(path.join(directory, 'body.js'), body);
    await build({ stdin: { contents: `import {install} from './shared/tsx-wechat-driver.mjs';
      const controls = {}; getApp().__tsxControls = controls; install(() => require('./body.js'), controls);`,
      resolveDir: path.join(root, 'benchmarks') }, bundle: true, minify: true, format: 'cjs', platform: 'neutral', target: 'es2020',
      external: ['./body.js'], outfile: path.join(directory, 'index.js') });
    await writeFile(path.join(directory, 'index.json'), '{}');
  }
  await writeFile(path.join(program, 'app.js'), `App({__benchmarkBuild:${JSON.stringify(result.buildId)}});\n`);
  await writeFile(path.join(program, 'app.json'), JSON.stringify({ pages: ['native/index', 'bindings/index', 'tsx/index'],
    window: { navigationBarTitleText: 'TSX performance' } }));
  await writeFile(path.join(program, 'app.wxss'), 'page{padding:8px}.row{display:block;height:24px;font-size:14px}');
  const config = JSON.parse(await readFile(path.join(root, 'benchmarks/wechat/project.config.json')));
  await writeFile(path.join(result.project, 'project.config.json'), JSON.stringify({ appid: config.appid, projectname: result.buildId,
    miniprogramRoot: 'miniprogram/', compileType: 'miniprogram', libVersion: '3.16.2', setting: { es6: true } }));
  const files = (await readdir(result.project, { recursive: true, withFileTypes: true })).filter(item => item.isFile())
    .map(item => path.relative(result.project, path.join(item.parentPath, item.name)));
  result.artifacts = await hashFiles(result.project, files);
  await cp(result.project, path.join(run.results, 'artifacts'), { recursive: true }); await save();
  result.bundleHashes = await hashFiles(root, files.map(file => path.relative(root, path.join(run.results, 'artifacts', file))));
  mini = await openWeChatProject({ project: previous, port, buildId: values['previous-build'], open: false });
  result.before = await bounded(mini.evaluate(() => getApp().__benchmarkBuild), 'Previous identity');
  mini.disconnect(); mini = undefined;
  result.events.push(await runWeChatCli(['close', '--project', previous], 'Close previous once'));
  result.events.push(await runWeChatCli(['auto', '--project', result.project, '--auto-port', String(port), '--trust-project'], 'Open performance once'));
  mini = await openWeChatProject({ project: result.project, port, buildId: result.buildId, open: false });
  mini.on('exception', error => result.exceptions.push(error));
  result.environment = await bounded(mini.evaluate(() => wx.getSystemInfoSync()), 'Simulator environment');
  // Interleave paths rather than running all native samples before all TSX samples.
  for (const rows of [100, 1000]) for (let sample = -1; sample < 3; sample++) for (const mode of ['native', 'bindings', 'tsx']) {
    await bounded(mini.callWxMethod('reLaunch', { url: `/${mode}/index?rows=${rows}` }), 'Mount benchmark page');
    let initial;
    for (let i = 0; i < 100; i++) {
      initial = await bounded(mini.evaluate((mode, rows) => {
        const page = getCurrentPages().slice(-1)[0];
        return page?.route === mode + '/index' && page.__tsxTrace?.rows === rows ? page.__tsxInitial?.() : null;
      }, mode, rows), 'Read verified initial WXML', 60000);
      if (initial?.rows === rows) break;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.equal(initial?.rows, rows); assert.equal(initial.nodes.length, rows); assert.equal(initial.peak, 1);
    const expected = Array.from({ length: rows }, (_, id) => id);
    assert.deepEqual(modelValues(mode, initial.model), expected);
    assert.deepEqual(modelValues(mode, replay(initial.patches)), expected);
    const updates = []; let previousModel = initial.model;
    for (let i = 0; i < 3; i++) {
      const value = 10000 + i;
      const update = await bounded(mini.evaluate(value => getCurrentPages().slice(-1)[0].__tsxUpdate(value), value), 'Update and verify WXML', 60000);
      expected[Math.floor(rows / 2)] = value;
      assert.equal(update.calls, 1);
      const paths = Object.keys(JSON.parse(update.patches[0]));
      assert(paths.length > 0 && paths.length <= (mode === 'tsx' ? 2 : 1));
      if (mode === 'tsx') assert(paths.every(key => /\.node\.(v1|c0\.v)$/.test(key)), 'TSX update must contain only changed leaves');
      assert(Number.isFinite(update.callbackMs));
      assert.deepEqual(modelValues(mode, update.model), expected);
      assert.deepEqual(modelValues(mode, replay(update.patches, previousModel)), expected);
      previousModel = update.model; updates.push(update);
    }
    result.samples.push({ mode, rows, sample, warmup: sample < 0, initial, updates }); await save();
    console.log(`${mode} ${rows} sample ${sample}: ${initial.installationAndCallbackMs}ms / ${initial.bytes}B`);
  }
  assert.deepEqual(result.exceptions, []);
  await bounded(mini.screenshot({ path: path.join(run.results, 'preview.png') }), 'Capture performance view');
  result.screenshots = [{ file: 'preview.png', ...(await hashFiles(run.results, ['preview.png'])) }];
  await verifyHashes(root, result.hashes); await verifyHashes(result.project, result.artifacts);
  await verifyHashes(path.join(run.results, 'artifacts'), result.artifacts);
  const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
  result.summary = [];
  for (const rows of [100, 1000]) for (const mode of ['native', 'bindings', 'tsx']) {
    const samples = result.samples.filter(sample => sample.rows === rows && sample.mode === mode && !sample.warmup);
    result.summary.push({ mode, rows, installationAndCallbackMs: median(samples.map(sample => sample.initial.installationAndCallbackMs)),
      verifiedWxmlMs: median(samples.map(sample => sample.initial.verifiedWxmlMs)),
      initialBytes: median(samples.map(sample => sample.initial.bytes)), initialCalls: median(samples.map(sample => sample.initial.calls)),
      updateCallbackMs: median(samples.flatMap(sample => sample.updates.map(update => update.callbackMs))),
      updateBytes: median(samples.flatMap(sample => sample.updates.map(update => update.bytes))) });
  }
  mini.disconnect(); mini = undefined;
  result.events.push(await runWeChatCli(['close', '--project', result.project], 'Close verified performance project'));
  result.events.push(await runWeChatCli(['auto', '--project', previous, '--auto-port', String(port), '--trust-project'], 'Restore previous once'));
  mini = await openWeChatProject({ project: previous, port, buildId: values['previous-build'], open: false });
  result.after = await bounded(mini.evaluate(() => getApp().__benchmarkBuild), 'Restored identity');
  result.state = 'passed'; await save();
  await writeFile(path.join(run.results, 'README.md'), `# TSX 微信模拟器当前成本\n\n运行 ${run.id}。固定同一工具/基础库，三组交错、一轮预热和三轮正式挂载，每次三次单行更新。${result.samples.length} 次页面挂载和 ${result.samples.length * 3} 次更新均核对全部真实 WXML 节点、尺寸、dataset、业务数据及独立补丁重放。页面安装从 onLoad 计时，查询首屏包含 RPC/查询等待；不含全新应用 JS 加载，不是真机/完整冷启动。时钟见每样本 clock；Date.now 为毫秒粒度。\n\n| 路径 | 行数 | 安装 callback ms | 见证 WXML ms | 初次 B / 调用 | 单行 callback ms / B |\n| --- | ---: | ---: | ---: | ---: | ---: |\n${result.summary.map(row => `| ${row.mode} | ${row.rows} | ${row.installationAndCallbackMs} | ${row.verifiedWxmlMs} | ${row.initialBytes} / ${row.initialCalls} | ${row.updateCallbackMs} / ${row.updateBytes} |`).join('\n')}\n\n均为中位数；查询时延不用于推断纯渲染成本。原始样本、patch、全部节点及输入/产物/截图哈希见 [results.json](results.json)。单次更新均为一次稀疏提交。异常为零，完成后恢复并核对原工程身份。TSX 单行更新只发送变化叶子；初次模板元数据开销仍如实保留，不能继承实验列投影/窗口化数字。\n`);
  completeRun(run); console.log(JSON.stringify({ results: run.results, summary: result.summary }, null, 2));
} catch (error) { result.state = 'failed'; result.error = error.stack ?? String(error); await save(); failRun(run, error); throw error; }
finally { mini?.disconnect(); }
