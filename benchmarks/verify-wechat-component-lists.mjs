import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { build } from 'esbuild';
import { bounded, navigate } from './wechat-appservice.mjs';
import { openWeChatProject, runWeChatCli } from './shared/wechat-launch.mjs';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';
import { prepareWeChatProject, sealWeChatProject, wechatBuildInputs } from './shared/wechat-evidence.mjs';
import { reconnectEvidence } from './reconnect-evidence.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const { values } = parseArgs({ options: { port: { type: 'string', default: '9515' },
  'previous-project': { type: 'string' }, 'previous-build': { type: 'string' },
  'resume-run': { type: 'string' } } });
assert(values['previous-project'] && values['previous-build']);
const port = Number(values.port), previous = path.resolve(values['previous-project']);
assert(Number.isInteger(port) && port > 0 && port < 65536);
const run = runPaths(root, 'wechat-component-lists');
await reserveRun(run);
const result = { runId: run.id, state: 'running', port, previous, checks: [], exceptions: [], events: [],
  scope: 'Native component createList + bindList, shared bridge, real WXML, structure and disposal; explicit method dispatch, no physical input or device measurement' };
const save = () => writeFile(path.join(run.results, 'verification.json'), JSON.stringify(result, null, 2) + '\n');
let mini;
async function buildProject(project) {
  const inputs = await hashFiles(root, [...await wechatBuildInputs(root),
    'benchmarks/verify-wechat-component-lists.mjs', 'benchmarks/wechat/component/list-panel.js',
    'benchmarks/wechat/component/list-panel.wxml', 'benchmarks/wechat-appservice.mjs',
    'benchmarks/wechat/project.config.json']);
  const program = path.join(project, 'miniprogram');
  await mkdir(path.join(program, 'pages/index'), { recursive: true });
  await mkdir(path.join(program, 'components/panel'), { recursive: true });
  await build({ entryPoints: [path.join(root, 'benchmarks/wechat/component/list-panel.js')],
    outfile: path.join(program, 'components/panel/index.js'), bundle: true, minify: true,
    platform: 'neutral', format: 'cjs', conditions: ['default'], target: 'es2020',
    define: { 'process.env.NODE_ENV': '"production"' },
    banner: { js: 'var queueMicrotask = fn => Promise.resolve().then(fn);' } });
  const put = (file, text) => writeFile(path.join(program, file), text);
  await put('components/panel/index.json', '{"component":true}');
  await put('components/panel/index.wxml', await readFile(path.join(root, 'benchmarks/wechat/component/list-panel.wxml')));
  await put('components/panel/index.wxss', '.panel-row,.mirror-row{height:24px;white-space:nowrap;overflow:hidden}');
  await put('pages/index/index.js', 'Page({data:{mounted:true},onReady(){this.__renderReady=true;}});');
  await put('pages/index/index.json', '{"usingComponents":{"list-panel":"../../components/panel/index"}}');
  await put('pages/index/index.wxml', '<list-panel wx:if="{{mounted}}" id="panel" />');
  await put('app.json', '{"pages":["pages/index/index"],"window":{"navigationBarTitleText":"Component lists verification"}}');
  const config = JSON.parse(await readFile(path.join(root, 'benchmarks/wechat/project.config.json')));
  await writeFile(path.join(project, 'project.config.json'), JSON.stringify({ appid: config.appid,
    projectname: 'solid-mini-component-lists', miniprogramRoot: 'miniprogram/',
    compileType: 'miniprogram', libVersion: '3.16.2', setting: { es6: true } }));
  await sealWeChatProject(root, project, inputs, buildId =>
    `App({__benchmarkBuild:${JSON.stringify(buildId)},__listLifecycle:{attached:0,detached:0,cleanup:0,writes:0}});`);
}
function replay(data, patches) {
  for (const json of patches) for (const [key, value] of Object.entries(JSON.parse(json))) {
    const parts = key.replace(/\[(\d+)\]/g, '.$1').split('.');
    let target = data;
    for (const part of parts.slice(0, -1)) { assert(part in target, `Missing replay parent ${key}`); target = target[part]; }
    target[parts.at(-1)] = value;
  }
}
try {
  if (values['resume-run']) {
    assert(/^[a-z0-9-]+$/i.test(values['resume-run']));
    const sourceFile = `benchmarks/results/wechat-component-lists-runs/${values['resume-run']}/verification.json`;
    const source = JSON.parse(await readFile(path.join(root, sourceFile)));
    assert.equal(source.previous, previous);
    assert.equal(source.port, port);
    assert.equal(source.before, values['previous-build']);
    result.projectEvidence = await reconnectEvidence(root, run, source.projectEvidence, sourceFile,
      ['benchmarks/verify-wechat-component-lists.mjs']);
    result.before = source.before;
  } else result.projectEvidence = await prepareWeChatProject(root, run, buildProject);
  const evidence = result.projectEvidence;
  if (!values['resume-run']) {
  mini = await openWeChatProject({ project: previous, port, buildId: values['previous-build'], open: false });
  result.before = await bounded(mini.evaluate(() => getApp().__benchmarkBuild), 'Previous build');
  mini.disconnect(); mini = undefined;
  result.events.push(await runWeChatCli(['close', '--project', previous], 'Close previous test project once'));
  result.events.push(await runWeChatCli(['auto', '--project', evidence.project, '--auto-port', String(port), '--trust-project'], 'Open lists project once'));
  }
  mini = await openWeChatProject({ project: evidence.project, port, buildId: evidence.buildId, open: false,
    timeout: 120000 });
  mini.on('exception', event => result.exceptions.push(event));
  result.environment = await bounded(mini.evaluate(() => wx.getSystemInfoSync()), 'Lists environment');
  for (const n of [100, 1000, 5000]) {
    console.log(`Component lists ${run.id}/${n}`);
    await navigate(mini, '/pages/index/index');
    const initial = Array.from({ length: n }, (_, i) => ({ id: i, amount: i % 40, city: `city-${i % 7}` }));
    const model = [];
    let visible = true, mirrored = false, title = 'initial', offset = 0;
    const view = {};
    async function accept(id, operation, expectedKeys) {
      result.pending = { n, id, operation };
      await save();
      const snapshot = await bounded(mini.evaluate(async operation => {
        const panel = getCurrentPages().slice(-1)[0].selectComponent('#panel');
        if (!panel) throw new Error('Native list panel missing');
        if (operation) panel.listOperate(JSON.parse(JSON.stringify(operation)));
        return panel.listWitness();
      }, operation ?? null), `Lists ${n}/${id}`, 120000);
      result.pending.snapshot = snapshot;
      const patches = snapshot.trace.patches.slice(offset);
      offset = snapshot.trace.patches.length;
      assert.equal(snapshot.trace.pending, 0);
      assert.equal(snapshot.trace.peak, 1);
      assert.equal(snapshot.trace.callbacks, snapshot.trace.patches.length);
      const managed = Object.fromEntries(['visible', 'mirrored', 'title', 'items', 'mirror'].map(key => [key, snapshot.data[key]]));
      replay(view, patches);
      assert.deepEqual(view, managed, 'Independent component wire replay');
      assert.deepEqual(snapshot.model, model, 'Independent createList business model');
      assert.deepEqual(managed, { visible, mirrored, title, items: model, mirror: model }, 'Both list channels and data');
      const rendered = visible ? model : [];
      const [rows, mirrors, high, low] = snapshot.nodes;
      for (const [nodes, expected] of [[rows, mirrored ? [] : rendered], [mirrors, mirrored ? rendered : []]]) {
        assert.deepEqual(nodes.map(node => node.dataset), expected, 'Real component WXML rows');
        for (const node of nodes) assert(node.width > 0 && Math.abs(node.height - 24) < .1);
      }
      for (const [nodes, predicate] of [[high, row => row.amount >= 20], [low, row => row.amount < 20]]) {
        assert.deepEqual(nodes.map(node => node.dataset.id), (mirrored ? [] : rendered).filter(predicate).map(row => row.id));
        for (const node of nodes) assert(node.width > 0 && node.height > 0);
      }
      if (expectedKeys) {
        assert.equal(patches.length, 1, 'Shared bridge merges data and lists into one frame');
        assert.deepEqual(Object.keys(JSON.parse(patches[0])).sort(), expectedKeys.sort());
      }
      result.checks.push({ n, id, rows: rendered.length, patches, callback: true, replay: true,
        model: true, wxml: true, branches: true, peak: snapshot.trace.peak });
      delete result.pending;
      await save();
    }
    await accept('empty-initial', null, ['visible', 'mirrored', 'title', 'items', 'mirror']);
    model.push(...initial);
    await accept('install', { type: 'install', rows: model }, ['items', 'mirror']);
    model[0].amount = 31;
    await accept('visible-one', { type: 'update', key: 0, patch: { amount: 31 } }, ['items[0].amount', 'mirror[0].amount']);
    visible = false;
    await accept('hide', { type: 'visible', visible }, ['visible']);
    model[n - 1].amount = 2;
    await accept('hidden-update', { type: 'update', key: n - 1, patch: { amount: 2 } }, [`items[${n - 1}].amount`, `mirror[${n - 1}].amount`]);
    model[1].amount = 33; title = 'mixed';
    await accept('shared-data-and-lists', { type: 'mixed', key: 1, patch: { amount: 33 }, title },
      ['title', 'items[1].amount', 'mirror[1].amount']);
    visible = true;
    await accept('show', { type: 'visible', visible }, ['visible']);
    mirrored = true;
    await accept('mirror-show', { type: 'mirror', mirrored }, ['mirrored']);
    mirrored = false;
    await accept('primary-show', { type: 'mirror', mirrored }, ['mirrored']);
    model.unshift(model.pop());
    await accept('move', { type: 'move', key: n - 1, to: 0 }, ['items', 'mirror']);
    model[0].amount = 41;
    await accept('update-moved', { type: 'update', key: n - 1, patch: { amount: 41 } }, ['items[0].amount', 'mirror[0].amount']);
    const removed = model.splice(1, 1)[0];
    await accept('remove', { type: 'remove', key: removed.id }, ['items', 'mirror']);
    const added = { id: n + 1, amount: 18, city: 'new' }; model.push(added);
    await accept('append', { type: 'append', rows: [added] }, ['items', 'mirror']);
    model.length = 0;
    await accept('clear', { type: 'clear' }, ['items', 'mirror']);
    model.push({ id: 7, amount: 9, city: 'remount' });
    await accept('repopulate', { type: 'install', rows: model }, ['items', 'mirror']);
    const disposal = await bounded(mini.evaluate(async () => {
      const page = getCurrentPages().slice(-1)[0], panel = page.selectComponent('#panel');
      const stale = panel.listOperate.bind(panel);
      const before = { ...getApp().__listLifecycle };
      await new Promise(resolve => page.setData({ mounted: false }, resolve));
      await new Promise(resolve => wx.nextTick(resolve));
      const after = { ...getApp().__listLifecycle };
      stale({ type: 'update', key: 7, patch: { amount: 88 } });
      await new Promise(resolve => setTimeout(resolve, 50));
      return { before, after, final: getApp().__listLifecycle, missing: !page.selectComponent('#panel') };
    }), 'Disposed lists stop submitting');
    assert(disposal.missing);
    assert.equal(disposal.after.detached, disposal.before.detached + 1);
    assert.equal(disposal.after.cleanup, disposal.before.cleanup + 1);
    assert.equal(disposal.final.writes, disposal.after.writes);
    result.checks.push({ n, id: 'unmount-and-stale-update', disposal });
    await save();
  }
  assert.equal(result.checks.length, 48);
  assert.equal(result.exceptions.length, 0);
  await verifyHashes(root, evidence.buildInputs);
  await verifyHashes(root, evidence.bundleHashes);
  await verifyHashes(evidence.project, evidence.projectHashes);
  result.state = 'passed'; await save();
  mini.disconnect(); mini = undefined;
  result.events.push(await runWeChatCli(['close', '--project', evidence.project], 'Close verified lists project'));
  result.events.push(await runWeChatCli(['auto', '--project', previous, '--auto-port', String(port), '--trust-project'], 'Restore original test project'));
  mini = await openWeChatProject({ project: previous, port, buildId: result.before, open: false });
  result.restored = await bounded(mini.evaluate(() => getApp().__benchmarkBuild), 'Restored identity');
  assert.equal(result.restored, result.before);
  await save(); completeRun(run);
  console.log(`Saved ${path.relative(root, run.results)}`);
} catch (error) {
  result.state = 'failed'; result.error = error.stack ?? String(error);
  await save(); failRun(run, error); console.error(result.error); process.exitCode = 1;
} finally { mini?.disconnect(); }
if (process.exitCode) process.exit(process.exitCode);
