import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { bounded, callBounded, current } from './wechat-appservice.mjs';
import { callLongRunning } from './wechat-long-call.mjs';
import { runPaths, reserveRun, hashFiles, verifyHashes, completeRun, failRun } from './shared/evidence.mjs';

const root=process.cwd(),source=process.argv[2],prior=JSON.parse(await readFile(source));
assert.equal(prior.state,'complete'); assert.equal(prior.cleanup.handles.length,0);
const run=runPaths(root,'appservice-long-call-transport'); await reserveRun(run);
const result={state:'running',source,calls:[],
  scope:'Three read-only windowModel calls per repaired helper plus current-page reading through the actual SDK. Assert equal 5000-row models, unchanged remote-handle registry and preserved failed scene. Diagnostic result transport only; not formal performance acceptance.'};
let relay,mini;
const save=()=>writeFile(path.join(run.results,'verification.json'),JSON.stringify(result,null,2)+'\n');
try{
  result.inputs=await hashFiles(root,[source,'benchmarks/verify-appservice-long-call-transport.mjs',
    'benchmarks/wechat-long-call.mjs','benchmarks/tests/wechat-long-call.test.mjs',
    'benchmarks/wechat-appservice.mjs','benchmarks/tests/wechat-appservice.test.mjs','benchmarks/shared/evidence.mjs']);
  relay=await bounded(automator.connect({wsEndpoint:'ws://127.0.0.1:9518'}),'Connect verification relay');
  const invoke=(method,...args)=>bounded(relay.evaluate((method,args)=>
    top.__global__.__messager__.invoke('RENDERER_PROJECT','13','IWebviewManagerServiceMain',method,...args),method,args),method);
  assert.equal(await invoke('getProcessId',764),7868); assert.equal(await invoke('getProcessId',792),19119);
  await invoke('attachDebugger',764);
  const evaluate=async(expression,contextId)=>{
    const r=await invoke('sendDebuggerCommand',764,'Runtime.evaluate',{
      expression,returnByValue:true,...(contextId===undefined?{}:{contextId})});
    assert(!r.exceptionDetails,JSON.stringify(r.exceptionDetails));return r.result.value;
  };
  const state=`(() => {const p=getCurrentPages().slice(-1)[0];return {
    build:getApp().__benchmarkBuild,origin:location.origin,route:p.route,data:p.data,model:p.windowModel(),
    components:p.__componentStats(),trace:Object.fromEntries(['clock','pending','calls','bytes','peak','lastCallback'].map(k=>[k,p.__window[k]])),
    jobs:Object.entries(getApp().__benchmarkLongCalls??{}).map(([id,j])=>({id,state:j.state,error:j.error}))};})()`;
  result.before=await evaluate(state);assert.deepEqual(result.before,prior.after);assert.equal(result.before.model.length,5000);
  const registry=()=>evaluate(`(() => {const m=window.__inspectee__._inspectee.adapters.Runtime._contextManager;
    return {size:m.remoteIdToObjectMap.size,ids:[...m.remoteIdToObjectMap.keys()]};})()`,17);
  result.registryBefore=await registry();
  mini=await bounded(automator.connect({wsEndpoint:'ws://127.0.0.1:9517'}),'Connect repaired helper target');
  for(const [helper,call] of [['long',callLongRunning],['bounded',callBounded]]) for(let index=0;index<3;index++){
    const model=await call(mini,'windowModel',20000);
    assert.deepEqual(model,result.before.model);
    const after=await registry();assert.deepEqual(after,result.registryBefore);
    result.calls.push({helper,index,rows:model.length,registrySize:after.size});await save();
  }
  const page=await current(mini);assert.equal(page.route,result.before.route);assert.deepEqual(page.data,result.before.data);
  assert.deepEqual(await registry(),result.registryBefore); result.currentPageVerified=true;
  result.after=await evaluate(state);assert.deepEqual(result.after,result.before);
  assert.equal(await invoke('getProcessId',764),7868);assert.equal(await invoke('getProcessId',792),19119);
  await verifyHashes(root,result.inputs);result.state='complete';
}catch(error){result.state='failed';result.error=error.stack??String(error);}
finally{
  mini?.disconnect();relay?.disconnect();await save();
  if(result.state==='complete')completeRun(run);else failRun(run,new Error(result.error));
  console.log(JSON.stringify({directory:path.relative(root,run.results),state:result.state,calls:result.calls,error:result.error}));
  if(result.state!=='complete')process.exitCode=1;
}
