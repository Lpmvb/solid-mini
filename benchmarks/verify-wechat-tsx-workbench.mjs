import assert from 'node:assert/strict';
import { cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildApp } from '../compiler/index.mjs';
import config from '../examples/tsx-workbench/solid-mini.config.mjs';
import { bounded } from './wechat-appservice.mjs';
import { openWeChatProject, runWeChatCli } from './shared/wechat-launch.mjs';
import { requireWeChatCliSuccess } from './shared/wechat-cli-control.mjs';
import { prepareWeChatProject, sealWeChatProject } from './shared/wechat-evidence.mjs';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const glass = process.argv.includes('--glass');
const portArgument = process.argv.find(value => value.startsWith('--port='));
const port = Number(portArgument?.split('=')[1] ?? 9590);
assert(Number.isInteger(port) && port > 0 && port < 65536);
const run = runPaths(root, 'tsx-workbench'); await reserveRun(run);
const result = { state: 'running', engine: glass ? 'glass-easel' : 'exparser', port,
  scope: 'One composed example. Actual native text/order/geometry, slots and selected styles. All tap/input/confirm handlers explicitly dispatched with native datasets in their owning host; native custom events and recursive relay remain unmodified. No physical/device or performance claim.',
  checks: [], events: [], exceptions: [] };
const save = () => writeFile(path.join(run.results, 'verification.json'), JSON.stringify(result, null, 2) + '\n');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
let mini;
async function files(directory) {
  return (await Promise.all((await readdir(directory, { withFileTypes: true })).map(entry =>
    entry.isDirectory() ? files(path.join(directory, entry.name)) : [path.join(directory, entry.name)]))).flat();
}

try {
  await mkdir(path.join(run.results, 'checks'));
  const inputs = await hashFiles(root, [
    ...(await files(path.join(root, 'examples/tsx-workbench/src'))).map(file => path.relative(root, file)),
    ...(await files(path.join(root, 'compiler'))).map(file => path.relative(root, file)),
    ...(await files(path.join(root, 'src'))).map(file => path.relative(root, file)),
    'examples/tsx-workbench/solid-mini.config.mjs', 'examples/tsx-workbench/project.config.json',
    'benchmarks/wechat/project.config.json',
    'benchmarks/verify-wechat-tsx-workbench.mjs', 'benchmarks/shared/wechat-evidence.mjs',
    'benchmarks/shared/wechat-launch.mjs', 'benchmarks/shared/wechat-cli-control.mjs',
    'benchmarks/shared/evidence.mjs', 'benchmarks/wechat-appservice.mjs', 'benchmarks/wechat-ready.mjs',
    'package-lock.json',
  ]);
  for (const file of Object.keys(inputs)) {
    const target = path.join(run.results, 'sources', file);
    await mkdir(path.dirname(target), { recursive: true }); await cp(path.join(root, file), target);
  }
  result.project = await prepareWeChatProject(root, run, async project => {
    const request = { ...config, root: path.join(root, 'examples/tsx-workbench'), outdir: path.join(project, 'miniprogram'), minify: true };
    if (glass) {
      request.app = { ...config.app, componentFramework: 'glass-easel', lazyCodeLoading: 'requiredComponents' };
      request.pages = Object.fromEntries(Object.entries(config.pages).map(([route, page]) => [route,
        { ...page, config: { ...page.config, glassEaselWebview: true } }]));
    }
    await buildApp(request);
    const projectConfig = JSON.parse(await readFile(path.join(root, 'examples/tsx-workbench/project.config.json')));
    const benchmarkConfig = JSON.parse(await readFile(path.join(root, 'benchmarks/wechat/project.config.json')));
    await writeFile(path.join(project, 'project.config.json'), JSON.stringify({ ...projectConfig, appid: benchmarkConfig.appid }));
    const source = await readFile(path.join(project, 'miniprogram/app.js'), 'utf8');
    await sealWeChatProject(root, project, inputs, id => `
const trace = {hosts:[],unloads:0,lateWrites:0}, hosts=[];
function observe(host,kind) {
  const state={kind,id:host.id,is:host.is,active:true,writes:0,pending:0,peak:0};trace.hosts.push(state);hosts.push(host);
  const send=host.setData;
  host.setData=function(patch,done){
    if(!state.active)trace.lateWrites++;
    state.writes++;state.pending++;state.peak=Math.max(state.peak,state.pending);
    let finished=false;
    try{return send.call(this,patch,function(){if(finished)return;finished=true;state.pending--;done?.();});}
    catch(error){state.pending--;throw error;}
  };
  host.__workbenchHost=state;
}
const originalPage=Page;Page=function(def){
  const load=def.onLoad,unload=def.onUnload;
  def.onLoad=function(...args){observe(this,'page');return load?.apply(this,args)};
  def.onUnload=function(...args){this.__workbenchHost.active=false;trace.unloads++;return unload?.apply(this,args)};
  return originalPage(def);
};
const originalComponent=Component;Component=function(def){
  const life=def.lifetimes??={},attached=life.attached,detached=life.detached;
  def.lifetimes={...life,attached:function(...args){observe(this,'component');return attached?.apply(this,args)},
    detached:function(...args){this.__workbenchHost.active=false;return detached?.apply(this,args)}};
  return originalComponent(def);
};
const originalApp=App;App=function(def){def.__benchmarkBuild=${JSON.stringify(id)};def.__workbenchTrace=trace;def.__workbenchHosts=hosts;return originalApp(def)};
${source}
App=originalApp;
`);
  });
  await save();
  result.open = requireWeChatCliSuccess(await runWeChatCli(['auto', '--project', result.project.project,
    '--auto-port', String(port), '--trust-project'], 'Open composed workbench'));
  mini = await openWeChatProject({ project: result.project.project, port, buildId: result.project.buildId, open: false });
  mini.on('exception', error => result.exceptions.push(String(error.stack ?? error)));
  const service = async (name, method, ...args) => JSON.parse(await bounded(mini.evaluate(async (name, method, args) =>
    JSON.stringify({ value: await top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', name, method, ...args) }),
  name, method, args), method)).value;
  const snapshots = () => service('IProxyService', 'getWebContentsSnapshot');
  const view = async expression => {
    const current = JSON.parse(await mini.evaluate(() => JSON.stringify({ route: getCurrentPages().at(-1).route, origin: location.origin })));
    const targets = (await snapshots()).filter(target => target.url === current.origin + '/__pageframe__/' + current.route);
    assert.equal(targets.length, 1); const target = targets[0];
    await service('IWebviewManagerServiceMain', 'attachDebugger', target.id);
    const reply = await service('IWebviewManagerServiceMain', 'sendDebuggerCommand', target.id, 'Runtime.evaluate', {
      returnByValue: true, expression: `(async()=>JSON.stringify(await (${expression})))()`, awaitPromise: true,
    });
    assert(!reply.exceptionDetails, JSON.stringify(reply.exceptionDetails));
    return { target, pid: await service('IWebviewManagerServiceMain', 'getProcessId', target.id), value: JSON.parse(reply.result.value) };
  };
  async function read() {
    const logical = JSON.parse(await mini.evaluate(async () => {
      for (let i = 0, quiet = 0; i < 300; i++) {
        await new Promise(resolve => wx.nextTick(resolve));
        quiet = getApp().__workbenchTrace.hosts.every(host => !host.pending) ? quiet + 1 : 0;
        if (quiet === 2) break;
        if (i === 299) throw Error('Native workbench callbacks did not settle');
      }
      const app = getApp(), w = app.workspace;
      return JSON.stringify({ route: getCurrentPages().at(-1).route, trace: app.__workbenchTrace,
        model: { tasks: w?.tasks.rows(), done: w?.completed(), status: w?.status(), suggestion: w?.suggestion() } });
    }));
    const native = await view(`(()=>{
      const id=n=>n.getAttribute('exparser:info-attr-id')||n.id.split('--').at(-1);
      return {engine:globalThis.__componentFramework__,texts:[...document.querySelectorAll('wx-text')].map(n=>{
        const r=n.getBoundingClientRect();return {id:id(n),rawId:n.id,text:n.textContent,width:r.width,height:r.height,color:getComputedStyle(n).color,fontSize:getComputedStyle(n).fontSize};
      }),titles:[...document.querySelectorAll('.task-title')].map(n=>n.textContent),
      styles:[...document.querySelectorAll('wx-view')].filter(n=>[...n.classList].some(c=>c==='progress-shell'||c.endsWith('--progress-shell'))).map(n=>getComputedStyle(n).backgroundColor)};
    })()`);
    return { logical, native };
  }
  const identity = new Map();
  async function check(label, expected) {
    let record, mismatch;
    for (let attempt = 0; attempt < 50; attempt++) {
      record = await read();
      try {
        assert.equal(record.native.value.engine, result.engine);
        for (const [id, text] of Object.entries(expected.text ?? {})) {
          const nodes = record.native.value.texts.filter(node => node.id === id);
          assert.equal(nodes.length, 1, `Unique native text ${id}`);
          assert.equal(nodes[0].text, text, `Native text ${id}`);
          if (text) assert(nodes[0].width > 0 && nodes[0].height > 0, `Native geometry ${id}`);
        }
        for (const id of expected.absent ?? []) assert(!record.native.value.texts.some(node => node.id === id), `Removed native ${id}`);
        if (expected.titles) assert.deepEqual(record.native.value.titles, expected.titles);
        if (expected.progress) assert.deepEqual(record.native.value.texts.filter(node => node.id === 'progress-value').map(node => node.text), expected.progress);
        assert(record.logical.trace.hosts.every(host => host.pending === 0 && host.peak <= 1));
        assert.equal(record.logical.trace.lateWrites, 0); mismatch = undefined; break;
      } catch (error) { mismatch = error; await wait(60); }
    }
    const file = `checks/${result.checks.length}-${label}.json`;
    await writeFile(path.join(run.results, file), JSON.stringify({ label, expected, ...record }, null, 2) + '\n', { flag: 'wx' });
    result.pendingCheck = file; await save(); if (mismatch) throw mismatch;
    const route = record.logical.route, previous = identity.get(route);
    if (previous) assert.deepEqual({ id: record.native.target.id, pid: record.native.pid }, previous);
    else identity.set(route, { id: record.native.target.id, pid: record.native.pid });
    result.checks.push({ file, hashes: await hashFiles(run.results, [file]) }); delete result.pendingCheck; await save();
    console.log(JSON.stringify({ check: label, count: result.checks.length })); return record;
  }
  async function dispatchNative(id, type, detail = {}, componentId) {
    const receipt = JSON.parse(await mini.evaluate(async (id, type, detail, componentId) => {
      let matches = [];
      for (let attempt = 0; attempt < 100; attempt++) {
        await new Promise(resolve => wx.nextTick(resolve));
        matches = [];
        for (const host of getApp().__workbenchHosts.filter(host => host.__workbenchHost.active)) {
          if (componentId && host.id !== componentId) continue;
          const node = await new Promise(resolve => {
            const q = wx.createSelectorQuery().in(host);
            q.select('#' + id).fields({ id: true, dataset: true }); q.exec(rows => resolve(rows[0]));
          });
          if (node) matches.push({ host, node });
        }
        if (matches.length && getApp().__workbenchTrace.hosts.every(host => !host.pending)) break;
        await new Promise(resolve => setTimeout(resolve, 20));
      }
      if (matches.length !== 1) throw Error('Expected one native event owner for ' + id + ': ' + JSON.stringify(matches.map(({host,node})=>({host:host.__workbenchHost,node}))));
      const {host,node} = matches[0];
      if (!node.dataset['sm' + type[0].toUpperCase() + type.slice(1)]) throw Error('Missing native binding ' + id + ':' + type);
      const owner = { ...host.__workbenchHost };
      await host.__sm_event({ type, detail, currentTarget: { dataset: node.dataset } });
      return JSON.stringify({ id, type, detail, dataset: node.dataset, owner });
    }, id, type, detail, componentId));
    result.events.push({ kind: 'Explicit native dataset event in owning host', ...receipt }); await save();
  }
  const touch = (id, occurrence = 0) => dispatchNative(id, 'tap', {}, id === 'advance' ? occurrence ? 'nested-progress' : 'overview' : undefined);
  const field = (id, value, type = 'input') => dispatchNative(id, type, { value });
  await check('initial', { text: { summary: '1/3 已完成', 'sub-value-a11': '检查交互:待办',
    'overview-heading': '今天的推进', 'overview-slot': '每完成一步，离交付更近一点。',
    'nested-heading': '交互检查', 'nested-slot': '递归子任务的验收记录' },
    titles: ['1. 设计交付', '2. 接口联调', '3. 发布说明'], progress: ['1/3', '0/1'] });
  const initial = await read();
  assert.deepEqual(initial.native.value.styles, ['rgb(235, 243, 225)', 'rgb(235, 243, 225)'], 'Isolated native styles at root and recursive boundary');
  const subStyle = initial.native.value.texts.find(node => node.id === 'sub-value-a11');
  assert.equal(subStyle.fontSize, initial.native.value.texts.find(node => node.id === 'sub-value-a2').fontSize);
  result.initialStyle = initial;
  await mini.screenshot({ path: path.join(run.results, 'initial.png') });
  await field('draft', '   '); await touch('add');
  await check('invalid-add', { text: { summary: '1/3 已完成', notice: '请先填写任务名称' } });
  await field('draft', '  功能验收  '); await field('draft', '  功能验收  ', 'confirm');
  await check('add-confirm', { text: { summary: '1/4 已完成', 'title-new1': '4. 功能验收' } });
  await touch('edit-b'); await field('editor-b', '取消草稿'); await touch('cancel-b');
  await check('cancel-edit', { text: { 'title-b': '2. 接口联调' } });
  await touch('edit-b'); await field('editor-b', ' '); await touch('save-b');
  await check('invalid-edit', { text: { notice: '任务名称不能为空', 'title-b': '2. 接口联调' } });
  await field('editor-b', '接口验收'); await touch('save-b');
  await check('save-edit', { text: { 'title-b': '2. 接口验收' } });
  await touch('toggle-a'); await check('toggle', { text: { summary: '2/4 已完成', 'state-a': '完成 / 操作 1' }, progress: ['2/4', '0/1'] });
  await touch('sub-a11'); await check('recursive-touch', { text: { 'sub-value-a11': '检查交互:完成' }, progress: ['2/4', '1/1'] });
  await touch('reverse'); await check('reorder', { text: { 'state-a': '完成 / 操作 1', 'sub-value-a11': '检查交互:完成' },
    titles: ['1. 功能验收', '2. 发布说明', '3. 接口验收', '4. 设计交付'] });
  await touch('sub-a11'); await check('moved-recursive-event', { text: { 'sub-value-a11': '检查交互:待办' } });
  await touch('advance', 1); await check('recursive-native-custom-event', { text: { 'sub-value-a11': '检查交互:完成' }, progress: ['2/4', '1/1'] });
  await touch('advance'); await check('root-native-custom-event', { text: { summary: '3/4 已完成' }, progress: ['3/4', '1/1'] });
  await touch('done'); await check('filter-done', { titles: ['1. 发布说明', '2. 接口验收', '3. 设计交付'] });
  await field('search', '不存在'); await check('search-empty', { text: { empty: '没有匹配任务' }, titles: [] });
  await field('search', ''); await touch('open'); await check('filter-open', { titles: ['1. 功能验收'] });
  await touch('all'); await check('filter-reset', { text: { 'state-a': '完成 / 操作 0', 'sub-value-a11': '检查交互:待办' } });
  const stale = JSON.parse(await mini.evaluate(async () => {
    const nodes = await new Promise(resolve => { const q = wx.createSelectorQuery(); q.selectAll('#workbench >>> .toggle-task').fields({ id: true, dataset: true }); q.exec(r => resolve(r[0])); });
    return JSON.stringify(nodes.find(node => node.id === 'toggle-a').dataset);
  }));
  await touch('visibility'); await check('hide', { text: { hidden: '任务已收起，数据仍保留。' }, absent: ['title-a', 'sub-value-a11'] });
  await mini.evaluate(dataset => getCurrentPages().at(-1).__sm_event({ type: 'tap', currentTarget: { dataset }, detail: {} }), stale);
  await check('retired-event', { text: { summary: '3/4 已完成' }, titles: [] });
  await touch('visibility'); await check('remount', { text: { 'state-a': '完成 / 操作 0', 'sub-value-a11': '检查交互:待办' } });
  await touch('remove-a'); await check('delete', { text: { summary: '2/3 已完成' }, absent: ['title-a', 'sub-value-a11', 'nested-slot'] });
  await mini.evaluate(() => {
    getApp().__jobs = [];
    getApp().loadSuggestion = () => new Promise((resolve, reject) => getApp().__jobs.push({ resolve, reject }));
  });
  await touch('refresh'); await touch('refresh'); await check('loading', { text: { 'load-status': 'loading' } });
  await mini.evaluate(() => getApp().__jobs[1].resolve('最新建议')); await check('latest-result', { text: { suggestion: '最新建议', 'load-status': 'ready' } });
  await mini.evaluate(() => getApp().__jobs[0].resolve('旧建议')); await check('stale-result', { text: { suggestion: '最新建议' } });
  await touch('refresh'); await mini.evaluate(() => getApp().__jobs[2].reject(Error('offline')));
  await check('load-error', { text: { 'load-status': 'error', 'load-error': '加载失败，可重试' } });
  await touch('refresh'); await mini.evaluate(() => getApp().__jobs[3].resolve('重试成功'));
  await check('load-retry', { text: { 'load-status': 'ready', suggestion: '重试成功' }, absent: ['load-error'] });
  await touch('detail'); await check('navigate-detail', { text: { 'detail-summary': '2/3 已完成' } });
  await touch('back'); await check('navigate-back', { text: { summary: '2/3 已完成', suggestion: '重试成功' } });
  await touch('clear'); await check('clear', { text: { summary: '0/0 已完成', empty: '没有匹配任务' } });
  await field('draft', '重新开始'); await touch('add'); await check('empty-readd', { text: { summary: '0/1 已完成', 'title-new2': '1. 重新开始' } });
  await touch('refresh'); await check('unload-loading', { text: { 'load-status': 'loading' } });
  await mini.evaluate(() => { getApp().__retired = getApp().workspace; getApp().__retiredEvent = getCurrentPages().at(-1).__sm_event.bind(getCurrentPages().at(-1)); });
  await bounded(mini.callWxMethod('reLaunch', { url: '/pages/detail/index' }), 'Unload workbench');
  await mini.evaluate(dataset => {
    getApp().__jobs[4].resolve('卸载后返回');
    getApp().__retiredEvent({ type: 'tap', currentTarget: { dataset }, detail: {} });
  }, stale);
  // ReLaunch creates a new detail view, so its identity is recorded separately.
  identity.delete('pages/detail/index');
  const unloaded = await check('unload', { text: { 'detail-summary': '0/1 已完成' } });
  assert.equal(unloaded.logical.model.suggestion, '重试成功');
  result.unload = unloaded;
  const live = await snapshots();
  result.targets = [];
  for (const target of live) result.targets.push({ ...target, pid: await service('IWebviewManagerServiceMain', 'getProcessId', target.id) });
  await verifyHashes(root, result.project.buildInputs);
  await verifyHashes(result.project.project, result.project.projectHashes);
  await verifyHashes(path.join(run.results, 'artifacts'), result.project.projectHashes);
  result.screenshots = await hashFiles(run.results, ['initial.png']);
  assert.deepEqual(result.exceptions, []);
  result.state = 'passed'; completeRun(run);
} catch (error) {
  result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1;
} finally {
  mini?.disconnect(); await save();
  console.log(JSON.stringify({ directory: run.results, state: result.state, checks: result.checks.length, error: result.error }));
}
