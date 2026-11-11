import assert from 'node:assert/strict';
import { cp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { bounded } from './wechat-appservice.mjs';
import { verifyWeChatBuild } from './shared/wechat-evidence.mjs';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), source = path.relative(root, path.resolve(process.argv[2]));
const script = 'benchmarks/capture-inspector-input-replay-failure.mjs';
const run = runPaths(root, 'inspector-input-replay-failure'); await reserveRun(run);
const result = { state: 'running', source,
  limits: 'Read-only preserved failed input replay, original preload witness, input shapes and source. No event, command, hook change, debugger toggle, navigation or restoration.' };
let mini;
try {
  const p = JSON.parse(await readFile(source)); assert.equal(p.state, 'failed');
  assert.equal(p.pending, 'replay-input'); assert.equal(p.steps.length, 4);
  await verifyHashes(path.join(path.dirname(source), 'sources'), p.inputs);
  await verifyHashes(path.join(path.dirname(source), 'artifacts'), p.project.projectHashes);
  await verifyHashes(p.project.project, p.project.projectHashes);
  result.inputs = await hashFiles(root, [source, script, 'benchmarks/wechat-appservice.mjs',
    'benchmarks/shared/wechat-evidence.mjs', 'benchmarks/shared/evidence.mjs']);
  await cp(script, path.join(run.results, 'capture.mjs'), { errorOnExist: true, force: false });
  mini = await bounded(automator.connect({ wsEndpoint: `ws://127.0.0.1:${p.port}` }), 'Read failed input replay');
  await verifyWeChatBuild(mini, p.project.buildId, bounded);
  const service = async (method, ...args) => JSON.parse(await bounded(mini.evaluate(async (method, args) =>
    JSON.stringify({ value: await top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', 'IWebviewManagerServiceMain', method, ...args) }), method, args), method)).value;
  const pids = async () => Object.fromEntries(await Promise.all(['app', 'view', 'ui'].map(async key =>
    [key, await service('getProcessId', p.engine[key].id)])));
  result.pidsBefore = await pids(); assert.deepEqual(result.pidsBefore, p.pidsBefore);
  const read = async expression => {
    const r = await service('sendDebuggerCommand', p.engine.view.id, 'Runtime.evaluate', { expression, returnByValue: true });
    assert(!r.exceptionDetails); return r.result.value;
  };
  result.input = await read(`(()=>{
    const host=document.getElementById('record-input'),element=host.__wxElement;
    const shape=o=>o?{tag:o.tagName??null,value:o.value??null,ownValue:Object.hasOwn(o,'value'),
      keys:Object.keys(o).slice(0,80),constructor:o.constructor?.name??null}:null;
    return{host:shape(host),element:shape(element),caller:shape(element.__methodCaller),
      inner:shape(element.$?.input),innerDom:shape(element.$?.input?.$$),
      valueText:document.getElementById('record-value')?.textContent,
      inputHtml:host.outerHTML.slice(0,5000),createSource:String(exparser.Event.create),
      inputMethods:Object.fromEntries(['__updateInput','__inputKey','triggerEvent'].map(key=>[key,String(element[key])])),
      dispatchSource:String(exparser.Event.dispatchEvent),formatInputSource:String(uiRecorder.formatInput),
      lifecycle:{stopped:uiRecorder.isStop,patched:!!uiRecorder.originEventDispatch},
      witnesses:Object.keys(globalThis).filter(k=>k.startsWith('__solidMiniRecord_')).map(key=>({key,state:globalThis[key].state()}))}})()`);
  const key = result.input.witnesses[0]?.key; assert(key);
  const raw = await service('sendDebuggerCommand', p.engine.view.id, 'Runtime.callFunctionOn', {
    objectId: p.acquisition.handle, returnByValue: true,
    functionDeclaration: 'function(key){return this[key].state()}', arguments: [{ value: key }],
  });
  assert(!raw.exceptionDetails); result.messages = raw.result.value;
  result.business = JSON.parse(await bounded(mini.evaluate(() => JSON.stringify(getCurrentPages().map(page => ({
    data: page.data, jobs: page.__recordJobs ?? [], route: page.route })))), 'Read preserved input jobs'));
  result.targets = JSON.parse(await bounded(mini.evaluate(async () => JSON.stringify(await top.__global__.__messager__.invoke(
    'RENDERER_PROJECT', '13', 'IProxyService', 'getWebContentsSnapshot'))), 'Read input failure inventory'));
  result.pidsAfter = await pids(); assert.deepEqual(result.pidsAfter, result.pidsBefore);
  await verifyHashes(root, result.inputs); result.artifacts = await hashFiles(run.results, ['capture.mjs']);
  result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
finally { mini?.disconnect(); await writeFile(path.join(run.results, 'capture.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ directory: run.results, state: result.state, pids: result.pidsAfter, error: result.error })); }
