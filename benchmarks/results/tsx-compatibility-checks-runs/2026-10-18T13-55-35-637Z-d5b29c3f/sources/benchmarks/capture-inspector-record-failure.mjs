import assert from 'node:assert/strict';
import { cp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { bounded } from './wechat-appservice.mjs';
import { verifyWeChatBuild } from './shared/wechat-evidence.mjs';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), source = path.relative(root, path.resolve(process.argv[2]));
const run = runPaths(root, 'inspector-record-failure'); await reserveRun(run);
const result = { state: 'running', source,
  limits: 'Read-only failed recorder fields, function sources, native DOM and PIDs. No event creation or dispatch, recorder command, debugger toggle, hook change, navigation or restoration.' };
let mini;
try {
  const p = JSON.parse(await readFile(source)); assert.equal(p.state, 'failed');
  assert.equal(p.pending, 'record-tap'); assert.equal(p.steps.length, 1);
  result.inputs = await hashFiles(root, [source, 'benchmarks/capture-inspector-record-failure.mjs',
    'benchmarks/wechat-appservice.mjs', 'benchmarks/shared/wechat-evidence.mjs', 'benchmarks/shared/evidence.mjs']);
  await cp('benchmarks/capture-inspector-record-failure.mjs', path.join(run.results, 'capture.mjs'), { errorOnExist: true });
  await verifyHashes(p.project.project, p.project.projectHashes);
  mini = await bounded(automator.connect({ wsEndpoint: `ws://127.0.0.1:${p.port}` }), 'Read failed record fixture');
  await verifyWeChatBuild(mini, p.project.buildId, bounded);
  const service = async (method, ...args) => JSON.parse(await bounded(mini.evaluate(async (method, args) =>
    JSON.stringify({ value: await top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', 'IWebviewManagerServiceMain', method, ...args) }), method, args), method)).value;
  const pids = async () => Object.fromEntries(await Promise.all(['app', 'view', 'ui'].map(async key =>
    [key, await service('getProcessId', p.engine[key].id)])));
  result.pidsBefore = await pids(); assert.deepEqual(result.pidsBefore, p.pidsBefore);
  const read = async expression => {
    const r = await service('sendDebuggerCommand', p.engine.view.id, 'Runtime.evaluate', { expression, returnByValue: true });
    assert(!r.exceptionDetails, JSON.stringify(r.exceptionDetails)); return r.result.value;
  };
  result.recorder = await read(`(()=>{
    const descriptor=(object,key)=>{const d=Object.getOwnPropertyDescriptor(object,key);return d?{
      configurable:d.configurable,writable:d.writable,enumerable:d.enumerable,
      valueType:typeof d.value,valueSource:typeof d.value==='function'?String(d.value).slice(0,6000):null,
      getter:typeof d.get,setter:typeof d.set}:null};
    const keys=Object.keys(globalThis).filter(k=>k.startsWith('__solidMiniRecord_'));
    return{stopped:uiRecorder.isStop,patched:!!uiRecorder.originEventDispatch,assertMode:uiRecorder.assertMode,
      auto:window.__autotest??null,keys,witnesses:keys.map(k=>({key:k,state:globalThis[k].state()})),
      send:descriptor(uiRecorder.messager,'send'),sendSource:String(uiRecorder.messager.send).slice(0,6000),
      sendStable:uiRecorder.messager.send===uiRecorder.messager.send,
      createSource:String(window.exparser.Event.create).slice(0,16000),
      dispatchSource:String(window.exparser.Event.dispatchEvent).slice(0,6000),
      originalSource:String(uiRecorder.originEventDispatch).slice(0,16000),
      recordSource:String(uiRecorder.recordEvent).slice(0,10000)}})()`);
  result.dom = await read(`['record-tap','record-input','record-value'].map(id=>{const e=document.getElementById(id);return{
    id,tag:e?.tagName,text:e?.textContent,value:e?.value??null,connected:e?.isConnected,
    html:e?.outerHTML.slice(0,4000),elementKeys:e?.__wxElement?Object.keys(e.__wxElement).slice(0,80):[],
    nativeId:e?.__wxElement?.__id??null}})`);
  result.business = JSON.parse(await bounded(mini.evaluate(() => JSON.stringify(getCurrentPages().map(page => ({
    data: page.data, jobs: page.__recordJobs ?? [], route: page.route })))), 'Read failed business fields'));
  result.targets = JSON.parse(await bounded(mini.evaluate(async () => JSON.stringify(await top.__global__.__messager__.invoke(
    'RENDERER_PROJECT', '13', 'IProxyService', 'getWebContentsSnapshot'))), 'Read failed target inventory'));
  result.pidsAfter = await pids(); assert.deepEqual(result.pidsAfter, result.pidsBefore);
  await verifyHashes(root, result.inputs);
  result.artifacts = await hashFiles(run.results, ['capture.mjs']);
  result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
finally {
  mini?.disconnect();
  await writeFile(path.join(run.results, 'capture.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ directory: run.results, state: result.state, pids: result.pidsAfter, error: result.error }));
}
