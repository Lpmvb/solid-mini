import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir, cp } from 'node:fs/promises';
import path from 'node:path';
const root=process.cwd();
const {runPaths,reserveRun,completeRun,failRun,hashFiles,verifyHashes}=await import(path.join(root,'benchmarks/shared/evidence.mjs'));
const {prepareWeChatProject,sealWeChatProject}=await import(path.join(root,'benchmarks/shared/wechat-evidence.mjs'));
const {buildUpstreamTSX}=await import(path.join(root,'benchmarks/build-upstream-tsx.mjs'));
const {buildPage}=await import(path.join(root,'compiler/index.mjs'));
const {openWeChatProject,runWeChatCli}=await import(path.join(root,'benchmarks/shared/wechat-launch.mjs'));
const {requireWeChatCliSuccess}=await import(path.join(root,'benchmarks/shared/wechat-cli-control.mjs'));
const {bounded}=await import(path.join(root,'benchmarks/wechat-appservice.mjs'));
const glass=process.argv.includes('--glass');
const distinct=process.argv.includes('--distinct');
const scopedLists=process.argv.includes('--scoped-lists');
const relayTrace=process.argv.includes('--relay-trace');
const deep=process.argv.includes('--deep');
const fixture=`tests/fixtures/tsx/boundaries${deep?'-deep':process.argv.includes('--chain')?'-chain':distinct?'-distinct':''}.tsx`;
const run=runPaths(root,'tsx-template-boundaries');await reserveRun(run);
const result={state:'running',port:9589,fixture,scope:deep
 ? 'Concrete Branch/For/Show template boundaries with sixteen and eight chain wrappers. Synthetic view events, not physical input, arbitrary-depth proof or performance.'
 : 'Concrete Branch/For/Show template boundaries, three leaf owners at depths two and three. Programmatic events, not physical input, arbitrary-depth proof or performance.',engine:glass?'glass-easel':'exparser',checks:[],exceptions:[]};let mini;
const save=()=>writeFile(path.join(run.results,'probe.json'),JSON.stringify(result,null,2)+'\n');
result.scopedLists=scopedLists;
result.relayTrace=relayTrace;
try{
 await cp(process.argv[1],path.join(run.results,'probe.mjs'));await mkdir(path.join(run.results,'checks'));
 result.project=await prepareWeChatProject(root,run,async project=>{
  const base=await buildUpstreamTSX(project);const p=path.join(project,'miniprogram');
  const output=await buildPage({entry:path.join(root,fixture),outdir:path.join(p,'pages/boundaries'),minify:true,config:glass?{glassEaselWebview:true}:{}});
  if(relayTrace){
   const helper=path.join(p,'pages/boundaries/index.recursive/index.js');
   await writeFile(helper,(await readFile(helper,'utf8')).replace('__sm_event(event) {',`__sm_event(event) { (getApp().__boundaries.relays ??= []).push({keys:Object.keys(event),type:event.type,detail:event.detail,dataset:event.currentTarget?.dataset});`));
  }
  if(scopedLists){
   const original=await readFile(output.wxml,'utf8');
   const generic=original.match(/<template name="sm_list">[\s\S]*?<\/template>/)[0];
   let serial=0;const lists=[];
   const body=original.replace(generic,'').replace(/<template is="\{\{([\w.]+)\.t\}\}"/g,(_,slot)=>{
    const name=`sm_scoped_list_${serial++}`;lists.push(generic.replace('name="sm_list"',`name="${name}"`));
    return `<template is="{{${slot}.t === 'sm_list' ? '${name}' : ${slot}.t}}"`;
   });
   await writeFile(output.wxml,[generic,...lists,body].join('\n'));
  }
  const app=JSON.parse(await readFile(path.join(p,'app.json')));app.pages.unshift('pages/boundaries/index');if(glass){app.componentFramework='glass-easel';app.lazyCodeLoading='requiredComponents';}await writeFile(path.join(p,'app.json'),JSON.stringify(app));
  const inputs={...base.inputs,...await hashFiles(root,[fixture,'benchmarks/probe-tsx-boundaries.mjs'])};
  for(const f of [...output.inputs,...output.runtimeInputs]){const rel=path.relative(root,path.resolve(f));if(!rel.startsWith('benchmarks/.generated/'))Object.assign(inputs,await hashFiles(root,[rel]));}
  const source=await readFile(path.join(p,'app.js'),'utf8');await sealWeChatProject(root,project,inputs,id=>source.replace(base.buildId,id));
 });await save();
 result.open=requireWeChatCliSuccess(await runWeChatCli(['auto','--project',result.project.project,'--auto-port',String(result.port),'--trust-project'],'Open dynamic groups fixture'));
 mini=await openWeChatProject({project:result.project.project,port:result.port,buildId:result.project.buildId,open:false});mini.on('exception',e=>result.exceptions.push(String(e.stack??e)));
 for(let i=0;i<100;i++){if(await mini.evaluate(()=>!!getApp().__boundaries))break;assert(i<99,'Fixture ready');await new Promise(r=>setTimeout(r,100));}
 async function read(){return JSON.parse(await bounded(mini.evaluate(async()=>{
  let quiet=0;
  for(let i=0;i<300&&quiet<2;i++){
   await new Promise(resolve=>wx.nextTick(resolve));
   quiet=getApp().__standard.pending===0?quiet+1:0;
  }
  if(quiet<2)throw Error('Group native callback barrier did not become quiet');
  const call=(n,m,...args)=>top.__global__.__messager__.invoke('RENDERER_PROJECT','13',n,m,...args);
  const all=await call('IProxyService','getWebContentsSnapshot');const targets=all.filter(t=>{try{return new URL(t.url).pathname==='/__pageframe__/pages/boundaries/index';}catch{return false;}});if(targets.length!==1)throw Error('Exact groups view required');
  const target=targets[0],pid=await call('IWebviewManagerServiceMain','getProcessId',target.id);await call('IWebviewManagerServiceMain','attachDebugger',target.id);
  const r=await call('IWebviewManagerServiceMain','sendDebuggerCommand',target.id,'Runtime.evaluate',{returnByValue:true,expression:`JSON.stringify({url:location.href,framework:globalThis.__componentFramework__,rows:[...document.querySelectorAll('.leaf')].map(n=>({text:n.querySelector('wx-text').textContent,width:n.getBoundingClientRect().width,height:n.getBoundingClientRect().height}))})`});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));
  const nodes=await new Promise(resolve=>{const q=wx.createSelectorQuery();q.selectAll('#boundaries >>> .tap').fields({id:true,dataset:true,rect:true});q.exec(r=>resolve(r[0]));});const p=getApp().__boundaries;return JSON.stringify({target,pid,nodes,dom:JSON.parse(r.result.value),logical:{pending:getApp().__standard.pending,data:getCurrentPages().at(-1).data,mounts:p.mounts,cleanups:p.cleanups,shows:p.shows,relays:p.relays}});
 }),'Read actual groups view'));}
 let target,pid;
 async function check(label,rows,mounts,cleanups){
  let r;for(let i=0;i<40;i++){r=await read();if(JSON.stringify(r.dom.rows.map(n=>n.text))===JSON.stringify(rows))break;await new Promise(r=>setTimeout(r,50));}
  const file='checks/'+result.checks.length+'-'+label+'.json';await writeFile(path.join(run.results,file),JSON.stringify({label,expected:{rows,mounts,cleanups},...r})+'\n',{flag:'wx'});result.pendingCheck={file,label};await save();
  if(target===undefined){target=r.target.id;pid=r.pid;}assert.equal(r.target.id,target);assert.equal(r.pid,pid);assert.equal(r.dom.framework,result.engine);assert.equal(r.logical.pending,0);assert.deepEqual(r.dom.rows.map(n=>n.text),rows);assert(r.dom.rows.every(n=>n.width>0&&n.height>0));assert.equal(r.logical.mounts.length,mounts);assert.equal(r.logical.cleanups.length,cleanups);
  result.checks.push({file,...await hashFiles(run.results,[file])});delete result.pendingCheck;await save();return r;
 }
 const initial=await check('initial',['a:0','b:0','c:0'],3,0);
 const stale=initial.nodes.find(n=>n.id==='tap-b').dataset;
 await mini.evaluate(async(target)=>{
  const call=(m,...args)=>top.__global__.__messager__.invoke('RENDERER_PROJECT','13','IWebviewManagerServiceMain',m,target,...args);
  const value=await call('sendDebuggerCommand','Runtime.evaluate',{returnByValue:true,expression:`JSON.stringify((()=>{const n=[...document.querySelectorAll('.tap')].find(n=>n.getAttribute('exparser:info-attr-id')==='tap-b'||n.id==='tap-b'||n.id.endsWith('--tap-b'));const r=n.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})())`});
  const point=JSON.parse(value.result.value);
  await call('sendDebuggerCommand','Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
  await call('sendDebuggerCommand','Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 },initial.target.id);result.eventDispatch='CDP synthetic touch through native view and generated internal component relay, not physical input';
 await check('event',['a:0','b:1','c:0'],3,0);
 await mini.evaluate(()=>getApp().__boundaries.setNodes(s=>[s[1],s[0]]));await check('reorder',['c:0','a:0','b:1'],3,0);
 await mini.evaluate(()=>getApp().__boundaries.writes.b(7));await check('moved-leaf',['c:0','a:0','b:7'],3,0);
 await mini.evaluate(()=>getApp().__boundaries.setNodes(s=>[s[0]]));await check('remove-branch',['c:0'],3,2);
 await mini.evaluate(d=>{getApp().__boundaries.writes.b(99);getCurrentPages().at(-1).__sm_event({type:'tap',currentTarget:{dataset:d},detail:{}});},stale);await check('stale-event',['c:0'],3,2);
 await mini.evaluate(()=>getApp().__boundaries.setVisible(false));await check('hidden',[],3,3);
 await mini.evaluate(()=>getApp().__boundaries.setVisible(true));await check('remount',['c:0'],4,3);
 await mini.evaluate(()=>{const page=getCurrentPages().at(-1);getApp().__retiredBoundaryEvent=page.__sm_event.bind(page);});
 await bounded(mini.callWxMethod('reLaunch',{url:'/pages/blank/index'}),'Unload boundary page');
 result.unload=JSON.parse(await mini.evaluate(d=>{const p=getApp().__boundaries;p.writes.c(99);getApp().__retiredBoundaryEvent({type:'tap',currentTarget:{dataset:d},detail:{}});return JSON.stringify({route:getCurrentPages().at(-1).route,mounts:p.mounts,cleanups:p.cleanups});},stale));
 assert.equal(result.unload.route,'pages/blank/index');assert.equal(result.unload.mounts.length,4);assert.equal(result.unload.cleanups.length,4);
 await verifyHashes(root,result.project.buildInputs);await verifyHashes(result.project.project,result.project.projectHashes);assert.deepEqual(result.exceptions,[]);result.state='passed';completeRun(run);
}catch(e){result.state='failed';result.error=e.stack;failRun(run,e);process.exitCode=1;}finally{mini?.disconnect();await save();console.log(JSON.stringify({directory:run.results,state:result.state,checks:result.checks.length,error:result.error}));}
