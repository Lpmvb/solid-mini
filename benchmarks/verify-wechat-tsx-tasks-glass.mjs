import assert from 'node:assert/strict';
import { cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { buildPage } from '../compiler/index.mjs';
import { bounded } from './wechat-appservice.mjs';
import { openWeChatProject, runWeChatCli } from './shared/wechat-launch.mjs';
import { requireWeChatCliSuccess } from './shared/wechat-cli-control.mjs';
import { readWeChatComponentEngine } from './shared/wechat-component-engine.mjs';
import { verifyTasks } from './shared/tsx-tasks.mjs';
import { runPaths, reserveRun, hashFiles, verifyHashes, completeRun, failRun } from './shared/evidence.mjs';

const root = process.cwd();
const { values } = parseArgs({ options: { port: { type: 'string', default: '9542' } } });
const port = Number(values.port); assert(Number.isInteger(port) && port > 0 && port < 65536);
const run = runPaths(root, 'wechat-tsx-tasks-glass'); await reserveRun(run);
const evidence = { state: 'running', buildId: 'tsx-tasks-glass-' + run.id, port,
  project: path.join(run.generated, 'project'), checks: [], nativeSnapshots: [], events: [], exceptions: [],
  limits: 'Fresh explicit glass-easel project; synthetic event semantics, actual DOM and dual-end identity. No project reset, relaunch or closure. No physical input, device or performance conclusion.' };
const save = () => writeFile(path.join(run.results, 'verification.json'), JSON.stringify(evidence, null, 2) + '\n');
let mini;
try {
  const source = 'examples/tsx-tasks/src';
  const inputs = ['compiler/index.mjs', 'compiler/app.mjs', 'compiler/runtime-entry.ts',
    'src/renderer.ts', 'src/runtime.ts', 'src/binding.ts', 'src/bridge.ts', 'src/list.ts', 'src/json.ts',
    'package.json', 'package-lock.json', 'benchmarks/verify-wechat-tsx-tasks-glass.mjs',
    'benchmarks/shared/tsx-tasks.mjs', 'benchmarks/shared/wechat-component-engine.mjs',
    'benchmarks/shared/wechat-launch.mjs', 'benchmarks/shared/wechat-cli-control.mjs',
    'benchmarks/shared/evidence.mjs', 'benchmarks/wechat-appservice.mjs', 'benchmarks/wechat/project.config.json',
    ...(await readdir(source)).map(file => source + '/' + file)];
  evidence.inputs = await hashFiles(root, inputs);
  const program = path.join(evidence.project, 'miniprogram'); await mkdir(program, { recursive: true });
  const built = await buildPage({ entry: path.join(root, source, 'index.tsx'),
    outdir: path.join(program, 'pages/index'), config: { glassEaselWebview: true } });
  evidence.runtimeInputs = await hashFiles(root, built.runtimeInputs);
  await writeFile(path.join(program, 'app.js'), `App({__benchmarkBuild:${JSON.stringify(evidence.buildId)}});\n`);
  const app = JSON.parse(await readFile(path.join(source, 'app.json')));
  await writeFile(path.join(program, 'app.json'), JSON.stringify({ ...app,
    componentFramework: 'glass-easel', lazyCodeLoading: 'requiredComponents' }, null, 2));
  await cp(path.join(source, 'app.wxss'), path.join(program, 'app.wxss'));
  await cp(path.join(source, 'index.wxss'), path.join(program, 'pages/index/index.wxss'));
  const config = JSON.parse(await readFile('benchmarks/wechat/project.config.json'));
  await writeFile(path.join(evidence.project, 'project.config.json'), JSON.stringify({ ...config,
    projectname: evidence.buildId, miniprogramRoot: 'miniprogram/' }, null, 2));
  const files = (await readdir(evidence.project, { recursive: true, withFileTypes: true }))
    .filter(item => item.isFile()).map(item => path.relative(evidence.project, path.join(item.parentPath, item.name)));
  evidence.artifacts = await hashFiles(evidence.project, files);
  await cp(evidence.project, path.join(run.results, 'artifacts'), { recursive: true, errorOnExist: true });
  for (const file of Object.keys({ ...evidence.inputs, ...evidence.runtimeInputs })) {
    const target = path.join(run.results, 'sources', file); await mkdir(path.dirname(target), { recursive: true });
    await cp(path.join(root, file), target, { errorOnExist: true, force: false });
  }
  await save();
  evidence.events.push({ action: 'open sealed project once', output: requireWeChatCliSuccess(await runWeChatCli([
    'auto', '--project', evidence.project, '--auto-port', String(port), '--trust-project'], 'Open glass TSX tasks')) });
  mini = await openWeChatProject({ project: evidence.project, port, buildId: evidence.buildId, open: false });
  mini.on('exception', error => evidence.exceptions.push(error));
  evidence.engine = await readWeChatComponentEngine(mini, evidence.project, evidence.buildId);
  const engine = evidence.engine;
  assert.equal(engine.logical.framework, 'glass-easel'); assert.equal(engine.nativeView.framework, 'glass-easel');
  const service = async (method, ...args) => JSON.parse(await bounded(mini.evaluate(async (method, args) =>
    JSON.stringify({ value: await top.__global__.__messager__.invoke('RENDERER_PROJECT', '13',
      'IWebviewManagerServiceMain', method, ...args) }), method, args), method)).value;
  const pids = async () => Object.fromEntries(await Promise.all(['app', 'view', 'ui'].map(async key =>
    [key, await service('getProcessId', engine[key].id)])));
  evidence.pidsBefore = await pids(); assert(Object.values(evidence.pidsBefore).every(pid => pid > 0));
  const evaluate = async (target, expression) => {
    const response = await service('sendDebuggerCommand', engine[target].id, 'Runtime.evaluate', {
      expression, returnByValue: true, ...(target === 'app' ? { contextId: engine.context.id } : {}) });
    assert(!response.exceptionDetails, JSON.stringify(response.exceptionDetails)); return response.result.value;
  };
  const witnessKey = '__solidMiniTsxTasks_' + run.id;
  let previous = new Map();
  await verifyTasks(mini, run, evidence, save, async (label, expected, marker) => {
    assert.equal(await bounded(mini.evaluate(() => getApp().__benchmarkBuild), 'Task build identity'), evidence.buildId);
    const logical = await evaluate('app', `(()=>{
      const key=${JSON.stringify(witnessKey)},build=${JSON.stringify(evidence.buildId)};
      let s=globalThis[key];if(!s)Object.defineProperty(globalThis,key,{configurable:true,value:s={build,ids:new WeakMap(),next:0}});
      if(s.build!==build)throw new Error('Foreign witness');
      const a=__glassEaselAdapter__,p=a.getAppServiceEngine().getCurrentPages().slice(-1)[0],
        page=a.getEnv().pages.get(p.__wxWebviewId__),b=page.renderBackend;
      if(a.getAppServiceEngine().getComponentFramework(p.__wxWebviewId__)!=='glass-easel')throw new Error('Engine changed');
      return{route:p.route,pageId:p.__wxWebviewId__,rows:b._elementIdMap.filter(n=>n?.__wxElement?.dataset?.task&&n.__wxElement._$attached).map(n=>{
        const node=n.__wxElement;if(!s.ids.has(node))s.ids.set(node,++s.next);
        return{dataset:node.dataset,nativeId:page.getNodeId(node),backendId:n._id,instance:s.ids.get(node),
          reverseMatches:b._elementIdMap[n._id]===n&&node.getBackendElement()===n};})};})()`);
    const view = await evaluate('view', `(()=>{
      if(globalThis.__componentFramework__!=='glass-easel')throw new Error('View engine changed');
      const e=__glassEaselAdapter__.getEnv(),all=[...document.querySelectorAll('*')];
      return{rows:all.filter(n=>n.__wxElement?.dataset?.task).map(n=>{const node=n.__wxElement,id=e.getNodeId(node),r=n.getBoundingClientRect();
        return{dataset:node.dataset,nativeId:id,reverseMatches:e.getNodeById(id)===node,width:r.width,height:r.height};}),
        markers:all.filter(n=>['hidden','empty'].includes(n.__wxElement?.id)).map(n=>n.__wxElement.id)};})()`);
    const captured = { label, expected: structuredClone(expected), marker: marker ?? null, logical, view };
    evidence.nativeSnapshots.push(captured); await save();
    assert.equal(logical.route, 'pages/index/index');
    assert.equal(logical.rows.length, expected.length); assert.equal(view.rows.length, expected.length);
    for (const rows of [logical.rows, view.rows]) {
      assert.equal(new Set(rows.map(row => row.nativeId)).size, expected.length);
      assert.equal(new Set(rows.map(row => row.dataset.task)).size, expected.length);
      assert(rows.every(row => row.reverseMatches && Number.isInteger(row.nativeId) && row.nativeId > 0));
    }
    assert.deepEqual(view.rows.map(row => ({ id: row.dataset.task, done: row.dataset.done, local: row.dataset.local,
      index: row.dataset.index, title: row.dataset.title })), expected);
    const current = new Map();
    for (const row of view.rows) {
      const l = logical.rows.find(item => item.dataset.task === row.dataset.task);
      assert.equal(l.nativeId, l.backendId); assert.equal(l.nativeId, row.nativeId);
      assert.deepEqual(l.dataset, row.dataset); assert(row.width > 0 && row.height > 0);
      if (previous.has(row.dataset.task)) assert.deepEqual([l.instance, l.nativeId], previous.get(row.dataset.task),
        'Persistent keyed task changed native identity');
      current.set(row.dataset.task, [l.instance, l.nativeId]);
    }
    if (marker) assert(view.markers.includes(marker));
    if (label === 'Show remount resets local state and preserves task data') {
      const before = evidence.nativeSnapshots.find(item => item.label === 'new row event').logical.rows;
      assert(logical.rows.every(row => !before.some(old => old.instance === row.instance)), 'Show must remount fresh nodes');
    }
    previous = current;
  });
  assert.equal(evidence.checks.length, 14); assert.equal(evidence.nativeSnapshots.length, 14);
  assert.deepEqual(evidence.exceptions, []);
  evidence.pidsAfter = await pids(); assert.deepEqual(evidence.pidsAfter, evidence.pidsBefore);
  evidence.disposal = await evaluate('app', `(()=>{const key=${JSON.stringify(witnessKey)};
    if(globalThis[key]?.build!==${JSON.stringify(evidence.buildId)})throw new Error('Foreign witness');
    delete globalThis[key];return{removed:!Object.hasOwn(globalThis,key)};})()`);
  assert.deepEqual(evidence.disposal, { removed: true });
  await verifyHashes(root, evidence.inputs); await verifyHashes(root, evidence.runtimeInputs);
  await verifyHashes(evidence.project, evidence.artifacts);
  await verifyHashes(path.join(run.results, 'artifacts'), evidence.artifacts);
  await verifyHashes(path.join(run.results, 'sources'), { ...evidence.inputs, ...evidence.runtimeInputs });
  await verifyHashes(run.results, evidence.screenshots);
  evidence.state = 'passed'; await save(); completeRun(run);
} catch (error) {
  evidence.state = 'failed'; evidence.error = error.stack; await save(); failRun(run, error); process.exitCode = 1;
} finally { mini?.disconnect(); }
console.log(JSON.stringify({ directory: run.results, state: evidence.state, checks: evidence.checks.length,
  nativeSnapshots: evidence.nativeSnapshots.length, error: evidence.error }));
