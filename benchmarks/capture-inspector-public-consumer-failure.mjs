import assert from 'node:assert/strict';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { bounded } from './wechat-appservice.mjs';
import { verifyWeChatBuild } from './shared/wechat-evidence.mjs';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), source = path.relative(root, path.resolve(process.argv[2]));
const run = runPaths(root, 'inspector-public-consumer-failure'); await reserveRun(run);
const result = { state: 'running', source, closeRequested: false,
  limits: 'Read-only capture and archival of the failed owned public consumer fixture. No business retry, restore, stop, navigation, close or debugger enable.' };
let mini;
try {
  const p = JSON.parse(await readFile(source));
  assert.equal(p.state, 'failed'); assert.equal(p.publicRuntime, true);
  assert(['inspector-consumers', 'inspector-public-consumer-preparation'].some(name =>
    p.project.project.startsWith(path.join(root, 'benchmarks/.generated', name) + path.sep)));
  await verifyHashes(path.join(path.dirname(source), 'sources'), p.inputs);
  await verifyHashes(path.join(path.dirname(source), 'artifacts'), p.project.projectHashes);
  await verifyHashes(p.project.project, p.project.projectHashes);
  if (p.artifacts) await verifyHashes(path.dirname(source), p.artifacts);
  await cp(path.dirname(source), path.join(run.results, 'failure-archive'), { recursive: true, force: false, errorOnExist: true });
  result.sourceInputs = Object.keys(p.inputs).length; result.projectArtifacts = Object.keys(p.project.projectHashes).length;
  const current = await hashFiles(root, Object.keys(p.inputs));
  result.currentInputDrift = Object.keys(p.inputs).filter(file => current[file] !== p.inputs[file]);
  mini = await bounded(automator.connect({ wsEndpoint: `ws://127.0.0.1:${p.port}` }), 'Connect failed public fixture read-only');
  await verifyWeChatBuild(mini, p.project.buildId, bounded);
  const service = async (name, method, ...args) => JSON.parse(await bounded(mini.evaluate(async (name, method, args) =>
    JSON.stringify({ value: await top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', name, method, ...args) }),
  name, method, args), method)).value;
  const command = (id, method, params = {}) => service('IWebviewManagerServiceMain', 'sendDebuggerCommand', id, method, params);
  result.pids = {};
  for (const key of ['app', 'view', 'ui']) result.pids[key] = await service('IWebviewManagerServiceMain', 'getProcessId', p.engine[key].id);
  assert.deepEqual(result.pids, p.pidsBefore);
  result.business = JSON.parse(await bounded(mini.evaluate(() => JSON.stringify(getCurrentPages().map(page => ({
    route: page.route, data: page.data, ready: page.__renderReady,
    methods: ['consumerApply', 'consumerStatus'].map(key => ({ key, type: typeof page[key] })),
  })))), 'Read failed public page without invoking its methods'));
  const view = await command(p.engine.view.id, 'Runtime.evaluate', { returnByValue: true, expression: `({
    rows:document.querySelectorAll('.window-row').length,text:document.getElementById('consumer-style')?.textContent,
    patched:!!uiRecorder.originEventDispatch,stopped:uiRecorder.isStop,
    ib:{enabled:__interfaceBuilder._enabled,extend:__interfaceBuilder._allExtend},
    owners:Reflect.ownKeys(globalThis).filter(k=>typeof k==='string'&&k.startsWith('__solidMiniConsumers_'))})` });
  assert(!view.exceptionDetails); result.view = view.result.value;
  const listeners = await command(p.engine.view.id, 'Runtime.callFunctionOn', { objectId: p.acquisition.handle,
    returnByValue: true, functionDeclaration: `function(){return{
      commandCount:this._cmdListeners.size,listeners:this._cmdListeners.get('51').map(f=>f.name)}}` });
  assert(!listeners.exceptionDetails); result.listeners = listeners.result.value;
  let disabled;
  try { await command(p.engine.view.id, 'Debugger.getScriptSource', { scriptId: p.runtime.sdk.scriptId }); }
  catch (error) { disabled = String(error); }
  assert.match(disabled ?? '', /Debugger agent is not enabled/); result.debuggerDisabled = true;
  result.targets = await service('IProxyService', 'getWebContentsSnapshot');
  result.projectWindows = result.targets.filter(t => t.url.startsWith('file:') && t.url.includes('/electron-project.html?')).length;
  result.inputs = await hashFiles(root, [source, 'benchmarks/capture-inspector-public-consumer-failure.mjs',
    'benchmarks/wechat-appservice.mjs', 'benchmarks/shared/wechat-evidence.mjs', 'benchmarks/shared/evidence.mjs']);
  for (const file of Object.keys(result.inputs)) {
    const target = path.join(run.results, 'sources', file); await mkdir(path.dirname(target), { recursive: true });
    await cp(file, target, { force: false, errorOnExist: true });
  }
  await verifyHashes(root, result.inputs); await verifyHashes(path.join(run.results, 'sources'), result.inputs);
  await verifyHashes(path.join(run.results, 'failure-archive/sources'), p.inputs);
  await verifyHashes(path.join(run.results, 'failure-archive/artifacts'), p.project.projectHashes);
  result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
finally { mini?.disconnect(); await writeFile(path.join(run.results, 'capture.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ directory: run.results, state: result.state, sourceInputs: result.sourceInputs,
    projectArtifacts: result.projectArtifacts, pids: result.pids, projectWindows: result.projectWindows, error: result.error })); }
