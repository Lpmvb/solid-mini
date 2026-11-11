import assert from 'node:assert/strict';
import { cp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { bounded } from './wechat-appservice.mjs';
import { runPaths, reserveRun, hashFiles, verifyHashes, completeRun, failRun } from './shared/evidence.mjs';

const root=process.cwd(),source=process.argv[2]&&path.relative(root,path.resolve(process.argv[2])),port=Number(process.argv[3]);
assert(source&&Number.isInteger(port)&&port>0&&port<65536,'Pass failed probe and existing UI relay port');
const run=runPaths(root,'inspector-failure-capture');await reserveRun(run);
const result={state:'running',source,port,observations:[],
  limits:'Read-only capture through an existing relay. Process liveness is checked separately from bounded target evaluations. No attach/reset, job resubmission, navigation, GC, disposal, wrapper restoration or restart. Capture completion does not complete the failed matrix; timed-out reads remain unknown.'};
const save=()=>writeFile(path.join(run.results,'capture.json'),JSON.stringify(result,null,2)+'\n');
let relay;
try{
  const scripts=['benchmarks/capture-inspector-failure.mjs','benchmarks/wechat-appservice.mjs','benchmarks/shared/evidence.mjs'];
  result.inputs=await hashFiles(root,[source,...scripts]);
  for(const f of scripts)await cp(f,path.join(run.results,path.basename(f)),{errorOnExist:true});
  const p=JSON.parse(await readFile(source)),dir=path.dirname(source);assert.equal(p.state,'failed');
  result.relay={port,sameProject:port===p.port};
  await verifyHashes(path.join(dir,'sources'),p.inputs);await verifyHashes(dir,p.jobArtifacts);await verifyHashes(dir,p.profileArtifacts);
  await verifyHashes(p.project.project,p.project.projectHashes);
  result.original={phase:p.phase,pending:p.pending,checks:p.checks.length,jobs:p.jobs.length,pids:p.pidsBefore,
    lastJobs:p.jobs.slice(-3).map(j=>({method:j.method,check:j.check,status:j.status,file:j.file}))};
  result.phase='connect-relay';await save();
  relay=await bounded(automator.connect({wsEndpoint:`ws://127.0.0.1:${port}`}),'Connect existing failure relay',15000);
  const invoke=async(service,method,...args)=>JSON.parse(await bounded(relay.evaluate(async(service,method,args)=>
    JSON.stringify({value:await top.__global__.__messager__.invoke('RENDERER_PROJECT','13',service,method,...args)}),
  service,method,args),method,15000)).value;
  const liveness=async()=>{
    const all=await invoke('IProxyService','getWebContentsSnapshot'),rows=[];
    for(const key of ['app','view','ui']){
      const id=p.engine[key].id,entry=all.find(x=>x.id===id);
      rows.push({key,id,present:!!entry,urlMatches:entry?.url===p.engine[key].url,
        pid:await invoke('IWebviewManagerServiceMain','getProcessId',id)});
    }
    return{at:new Date().toISOString(),rows};
  };
  result.phase='liveness-before';await save();result.before=await liveness();await save();
  result.phase='ui-transport-source';await save();
  result.uiTransport=JSON.parse(await bounded(relay.evaluate(()=>{
    const root=top.__global__.__messager__,queue=[{value:root,path:'messager',depth:0}],seen=new Set(),methods=[],shapes=[];
    let inspected=0;
    while(queue.length&&inspected<200){
      const item=queue.shift(),v=item.value;
      if(!v||(typeof v!=='object'&&typeof v!=='function')||seen.has(v))continue;seen.add(v);inspected++;
      if(item.depth<2)shapes.push({path:item.path,keys:Object.getOwnPropertyNames(v).slice(0,100)});
      if(v instanceof Map&&item.depth<3){let i=0;for(const value of v.values()){
        if(i>=100)break;queue.push({value,path:item.path+'.mapValue['+(i++)+']',depth:item.depth+1});}}
      let owner=v;
      for(let level=0;owner&&level<3;level++,owner=Object.getPrototypeOf(owner)){
        for(const name of Object.getOwnPropertyNames(owner).slice(0,200)){
          const d=Object.getOwnPropertyDescriptor(owner,name);if(!d||!('value'in d))continue;
          if(/^_(?:dispatchMessage|onMessage|onTransfer)$/.test(name)&&typeof d.value==='function')
            methods.push({path:item.path+'.'+name,source:String(d.value)});
          if(level===0&&item.depth<3&&d.value&&typeof d.value==='object')
            queue.push({value:d.value,path:item.path+'.'+name,depth:item.depth+1});
        }
      }
    }
    return JSON.stringify({inspected,truncated:queue.length>0,shapes,methods});
  }),'Read existing UI transport sources',15000));await save();
  const expressions={app:`(()=>{const a=__glassEaselAdapter__,p=a.getAppServiceEngine().getCurrentPages().slice(-1)[0],
    t=__inspectee__._inspectee.adapters.DOM.tree,keys=Object.keys(globalThis).filter(k=>k.startsWith('__solidMiniChildList_'));
    return{build:typeof getApp==='function'?getApp().__benchmarkBuild:null,route:p.route,modelRows:p.windowModel().length,
      pagePending:p.__window?.pending,componentStats:p.__componentStats(),
      indexes:{nodes:t.nodeIdMap.size,reverse:t.idNodeMap.size},
      owners:keys.map(key=>{const s=globalThis[key];return{key,queries:s.queries?.state(),renders:s.renders?.state(),queue:s.queueTiming?.state(),
        attributes:s.attributes?.state(),prime:s.prime}})}})()`,
  view:`(()=>{const keys=Object.keys(globalThis).filter(k=>k.startsWith('__solidMiniChildList_'));
    const transportRoots=Object.getOwnPropertyNames(globalThis).filter(k=>/^__.*(?:global|message|transport|sdk).*__$/i.test(k)),
      queue=[],seen=new Set(),methods=[];
    for(const key of transportRoots){const d=Object.getOwnPropertyDescriptor(globalThis,key);
      if(d&&'value'in d)queue.push({value:d.value,path:key,depth:0});}
    let inspected=0;
    while(queue.length&&inspected<200){const item=queue.shift(),v=item.value;
      if(!v||(typeof v!=='object'&&typeof v!=='function')||seen.has(v))continue;seen.add(v);inspected++;
      let owner=v;
      for(let level=0;owner&&level<3;level++,owner=Object.getPrototypeOf(owner)){
        for(const name of Object.getOwnPropertyNames(owner).slice(0,200)){
          const d=Object.getOwnPropertyDescriptor(owner,name);if(!d||!('value'in d))continue;
          if(/^_(?:dispatchMessage|onMessage|onTransfer)$/.test(name)&&typeof d.value==='function')
            methods.push({path:item.path+'.'+name,source:String(d.value)});
          if(level===0&&item.depth<3&&d.value&&typeof d.value==='object'&&!Array.isArray(d.value))
            queue.push({value:d.value,path:item.path+'.'+name,depth:item.depth+1});
        }
      }
    }
    return{rows:document.querySelectorAll('wx-row-view').length,
      transport:{roots:transportRoots,inspected,truncated:queue.length>0,methods},
      owners:keys.map(key=>{const s=globalThis[key];return{key,replies:s.probe?.state(),renders:s.renders?.state(),backend:s.backendRenders?.state()}})}})()`};
  for(const key of ['app','view']){
    const live=result.before.rows.find(r=>r.key===key);if(!(live.pid>0&&live.urlMatches))continue;
    const entry={key,id:live.id,state:'reading'};result.observations.push(entry);result.phase='read-'+key;await save();
    try{
      const r=await invoke('IWebviewManagerServiceMain','sendDebuggerCommand',live.id,'Runtime.evaluate',{
        ...(key==='app'?{contextId:p.engine.context.id}:{}),returnByValue:true,expression:expressions[key]});
      assert(r&&!r.exceptionDetails,JSON.stringify(r?.exceptionDetails));entry.value=r.result.value;entry.state='returned';
    }catch(error){entry.state='unknown';entry.error=error.stack;}
    await save();
  }
  result.phase='liveness-after';await save();result.after=await liveness();
  await verifyHashes(root,result.inputs);await verifyHashes(p.project.project,p.project.projectHashes);
  result.artifacts=await hashFiles(run.results,scripts.map(f=>path.basename(f)));result.state='complete';completeRun(run);
}catch(error){result.state='failed';result.error=error.stack;failRun(run,error);process.exitCode=1;}
finally{relay?.disconnect();await save();console.log(JSON.stringify({directory:run.results,state:result.state,before:result.before,after:result.after,
  reads:result.observations.map(r=>({key:r.key,state:r.state,error:r.error})),error:result.error}));}
