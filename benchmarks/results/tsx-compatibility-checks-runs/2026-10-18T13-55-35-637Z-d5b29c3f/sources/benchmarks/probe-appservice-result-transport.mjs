import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { bounded } from './wechat-appservice.mjs';
import { runPaths, reserveRun, hashFiles, verifyHashes, completeRun, failRun } from './shared/evidence.mjs';

const root=process.cwd(),source=process.argv[2],prior=JSON.parse(await readFile(source));
assert.equal(prior.state,'complete'); assert.equal(prior.release.released,794);
const run=runPaths(root,'appservice-result-transport'); await reserveRun(run);
const result={state:'running',source,marker:randomUUID(),
  scope:'Three synthetic flat object returns versus three equivalent primitive JSON string returns through the actual SDK evaluate path. No page operations; release only handles tagged by this probe. No formal timing samples.'};
let relay,mini;
const save=()=>writeFile(path.join(run.results,'probe.json'),JSON.stringify(result,null,2)+'\n');
try {
  result.inputs=await hashFiles(root,[source,'benchmarks/probe-appservice-result-transport.mjs',
    'benchmarks/wechat-appservice.mjs','benchmarks/shared/evidence.mjs']);
  relay=await bounded(automator.connect({wsEndpoint:'ws://127.0.0.1:9518'}),'Connect transport relay');
  const invoke=(method,...args)=>bounded(relay.evaluate((method,args)=>
    top.__global__.__messager__.invoke('RENDERER_PROJECT','13','IWebviewManagerServiceMain',method,...args),method,args),method);
  assert.equal(await invoke('getProcessId',764),7868); await invoke('attachDebugger',764);
  const evaluate=async(expression,contextId)=>{
    const r=await invoke('sendDebuggerCommand',764,'Runtime.evaluate',{
      expression,returnByValue:true,awaitPromise:true,...(contextId===undefined?{}:{contextId})});
    assert(!r.exceptionDetails,JSON.stringify(r.exceptionDetails)); return r.result.value;
  };
  const state=`(() => {const p=getCurrentPages().slice(-1)[0];return {
    build:getApp().__benchmarkBuild,origin:location.origin,route:p.route,data:p.data,model:p.windowModel(),
    components:p.__componentStats(),trace:Object.fromEntries(['clock','pending','calls','bytes','peak','lastCallback'].map(k=>[k,p.__window[k]])),
    jobs:Object.entries(getApp().__benchmarkLongCalls??{}).map(([id,j])=>({id,state:j.state,error:j.error}))};})()`;
  result.before=await evaluate(state); assert.deepEqual(result.before,prior.after);
  const registry=()=>evaluate(`(() => {const m=window.__inspectee__._inspectee.adapters.Runtime._contextManager;
    return {size:m.remoteIdToObjectMap.size,handles:[...m.remoteIdToObjectMap]
      .filter(([,v])=>v?.__solidMiniRetentionProbe===${JSON.stringify(result.marker)})
      .map(([id,v])=>({id,arm:v.arm,index:v.index}))};})()`,17);
  result.baseline=await registry(); assert.equal(result.baseline.handles.length,0);
  mini=await bounded(automator.connect({wsEndpoint:'ws://127.0.0.1:9517'}),'Connect SDK transport target');
  for(let index=0;index<3;index++){
    const value=await bounded(mini.evaluate((marker,index)=>({__solidMiniRetentionProbe:marker,arm:'object',index}),result.marker,index),'Object return');
    assert.deepEqual(value,{__solidMiniRetentionProbe:result.marker,arm:'object',index});
  }
  result.afterObjects=await registry(); await save();
  assert.equal(result.afterObjects.handles.length,3);
  for(let index=0;index<3;index++){
    const value=await bounded(mini.evaluate((marker,index)=>JSON.stringify({__solidMiniRetentionProbe:marker,arm:'string',index}),result.marker,index),'String return');
    assert.equal(typeof value,'string');
    assert.deepEqual(JSON.parse(value),{__solidMiniRetentionProbe:result.marker,arm:'string',index});
  }
  result.afterStrings=await registry(); await save();
  assert.deepEqual(result.afterStrings,result.afterObjects);
  await evaluate(`(async () => {const r=window.__inspectee__._inspectee.adapters.Runtime;
    const ids=[...r._contextManager.remoteIdToObjectMap].filter(([,v])=>v?.__solidMiniRetentionProbe===${JSON.stringify(result.marker)}).map(([id])=>id);
    for(const id of ids) await r.releaseObject({objectId:id});return ids.length;})()`,17);
  result.cleanup=await registry(); assert.equal(result.cleanup.handles.length,0);
  result.after=await evaluate(state); assert.deepEqual(result.after,result.before);
  assert.equal(await invoke('getProcessId',764),7868);
  await verifyHashes(root,result.inputs); result.state='complete';
}catch(error){result.state='failed';result.error=error.stack??String(error);}
finally{
  mini?.disconnect();relay?.disconnect();await save();
  if(result.state==='complete')completeRun(run);else failRun(run,new Error(result.error));
  console.log(JSON.stringify({directory:path.relative(root,run.results),state:result.state,
    baseline:result.baseline,afterObjects:result.afterObjects,afterStrings:result.afterStrings,cleanup:result.cleanup,error:result.error}));
  if(result.state!=='complete')process.exitCode=1;
}
