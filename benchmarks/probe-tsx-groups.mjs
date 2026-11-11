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
const run=runPaths(root,'tsx-dynamic-groups');await reserveRun(run);
const result={state:'running',port:9585,scope:'Native dynamic adjacent groups correctness, not a performance benchmark or physical input. Fresh sealed project, actual text/order/event datasets plus owner cleanup.',engine:glass?'glass-easel':'exparser',checks:[],exceptions:[]};let mini;
const save=()=>writeFile(path.join(run.results,'probe.json'),JSON.stringify(result,null,2)+'\n');
try{
 await cp(process.argv[1],path.join(run.results,'probe.mjs'));await mkdir(path.join(run.results,'checks'));
 result.project=await prepareWeChatProject(root,run,async project=>{
  const base=await buildUpstreamTSX(project);const p=path.join(project,'miniprogram');
  const output=await buildPage({entry:path.join(root,'tests/fixtures/tsx/groups.tsx'),outdir:path.join(p,'pages/groups'),minify:true,config:glass?{glassEaselWebview:true}:{}});
  const app=JSON.parse(await readFile(path.join(p,'app.json')));app.pages.unshift('pages/groups/index');if(glass){app.componentFramework='glass-easel';app.lazyCodeLoading='requiredComponents';}await writeFile(path.join(p,'app.json'),JSON.stringify(app));
  const inputs={...base.inputs,...await hashFiles(root,['tests/fixtures/tsx/groups.tsx','benchmarks/probe-tsx-groups.mjs'])};
  for(const f of [...output.inputs,...output.runtimeInputs]){const rel=path.relative(root,path.resolve(f));if(!rel.startsWith('benchmarks/.generated/'))Object.assign(inputs,await hashFiles(root,[rel]));}
  const source=await readFile(path.join(p,'app.js'),'utf8');await sealWeChatProject(root,project,inputs,id=>source.replace(base.buildId,id));
 });await save();
 result.open=requireWeChatCliSuccess(await runWeChatCli(['auto','--project',result.project.project,'--auto-port',String(result.port),'--trust-project'],'Open dynamic groups fixture'));
 mini=await openWeChatProject({project:result.project.project,port:result.port,buildId:result.project.buildId,open:false});mini.on('exception',e=>result.exceptions.push(String(e.stack??e)));
 for(let i=0;i<100;i++){if(await mini.evaluate(()=>!!getApp().__groups))break;assert(i<99,'Fixture ready');await new Promise(r=>setTimeout(r,100));}
 async function read(){return JSON.parse(await bounded(mini.evaluate(async()=>{
  let quiet=0;
  for(let i=0;i<300&&quiet<2;i++){
   await new Promise(resolve=>wx.nextTick(resolve));
   quiet=getApp().__standard.pending===0?quiet+1:0;
  }
  if(quiet<2)throw Error('Group native callback barrier did not become quiet');
  const call=(n,m,...args)=>top.__global__.__messager__.invoke('RENDERER_PROJECT','13',n,m,...args);
  const all=await call('IProxyService','getWebContentsSnapshot');const targets=all.filter(t=>{try{return new URL(t.url).pathname==='/__pageframe__/pages/groups/index';}catch{return false;}});if(targets.length!==1)throw Error('Exact groups view required');
  const target=targets[0],pid=await call('IWebviewManagerServiceMain','getProcessId',target.id);await call('IWebviewManagerServiceMain','attachDebugger',target.id);
  const r=await call('IWebviewManagerServiceMain','sendDebuggerCommand',target.id,'Runtime.evaluate',{returnByValue:true,expression:`JSON.stringify({url:location.href,framework:globalThis.__componentFramework__,accessors:document.getElementById('accessors')?.textContent,extra:document.getElementById('extra')?.textContent,rows:[...document.querySelectorAll('.row')].map(n=>({text:n.querySelector('wx-text').textContent,width:n.getBoundingClientRect().width,height:n.getBoundingClientRect().height}))})`});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));
  const nodes=await new Promise(resolve=>{const q=wx.createSelectorQuery();q.selectAll('.tap').fields({id:true,dataset:true,rect:true});q.exec(r=>resolve(r[0]));});const p=getApp().__groups;return JSON.stringify({target,pid,nodes,dom:JSON.parse(r.result.value),logical:{pending:getApp().__standard.pending,data:getCurrentPages().at(-1).data,mounts:p.mounts,cleanups:p.cleanups,shows:p.shows}});
 }),'Read actual groups view'));}
 let target,pid;
 async function check(label,accessors,rows,mounts,cleanups,extra=''){
  let r;for(let i=0;i<60;i++){r=await read();if(r.dom.accessors===accessors&&r.dom.extra===extra&&JSON.stringify(r.dom.rows.map(n=>n.text))===JSON.stringify(rows))break;await new Promise(r=>setTimeout(r,50));}
  const file='checks/'+result.checks.length+'-'+label+'.json';await writeFile(path.join(run.results,file),JSON.stringify({label,expected:{accessors,rows,mounts,cleanups,extra},...r})+'\n',{flag:'wx'});result.pendingCheck={file,label};await save();
  if(target===undefined){target=r.target.id;pid=r.pid;}assert.equal(r.target.id,target);assert.equal(r.pid,pid);assert.equal(r.dom.framework,result.engine);assert.equal(r.logical.pending,0);assert.equal(r.dom.accessors,accessors);assert.equal(r.dom.extra,extra);assert.deepEqual(r.dom.rows.map(n=>n.text),rows);assert(r.dom.rows.every(n=>n.width>0&&n.height>0));assert.equal(r.logical.mounts.length,mounts);assert.equal(r.logical.cleanups.length,cleanups);
  result.checks.push({file,...await hashFiles(run.results,[file])});delete result.pendingCheck;await save();return r;
 }
 const initial=await check('initial','A1BC',['a:0','b:0','c:0'],3,0);
 const stale=initial.nodes.find(n=>n.id==='tap-a').dataset;
 await mini.evaluate(d=>getCurrentPages().at(-1).__sm_event({type:'tap',currentTarget:{dataset:d},detail:{}}),stale);
 await check('event','A1BC',['a:1','b:0','c:0'],3,0);
 await mini.evaluate(()=>getApp().__groups.setAmount(9));await check('nested-leaf','A9BC',['a:1','b:0','c:0'],3,0);
 await mini.evaluate(()=>getApp().__groups.setGroups(s=>[s[1],s[0]]));await check('reorder','A9BC',['c:0','a:1','b:0'],3,0);
 await mini.evaluate(()=>getApp().__groups.writes.b(7));await check('moved-leaf','A9BC',['c:0','a:1','b:7'],3,0);
 await mini.evaluate(()=>getApp().__groups.setGroups(s=>[s[0]]));await check('remove-group','A9BC',['c:0'],3,2);
 await mini.evaluate(d=>{getApp().__groups.writes.a(99);getCurrentPages().at(-1).__sm_event({type:'tap',currentTarget:{dataset:d},detail:{}});},stale);await check('stale-event','A9BC',['c:0'],3,2);
 await mini.evaluate(()=>getApp().__groups.setVisible(false));await check('hidden','A9B',[],3,3);
 await mini.evaluate(()=>getApp().__groups.setAmount(4));await check('hidden-sibling','A4B',[],3,3);
 await mini.evaluate(()=>getApp().__groups.setVisible(true));const rebuilt=await check('remount','A4BC',['c:0'],4,3);assert.notDeepEqual(rebuilt.nodes.find(n=>n.id==='tap-c').dataset,initial.nodes.find(n=>n.id==='tap-c').dataset);
 await mini.evaluate(()=>getApp().__groups.setGroups([]));await check('empty','A4BC',[],4,4);
 await mini.evaluate(()=>getApp().__groups.setGroups([{id:'new',rows:['z','y']}]));await check('rebuild','A4BC',['z:0','y:0'],6,4);

 for(const [index,[value,text]] of [[['x',['y']],'xy'],['z','z'],[[],''],[[true,null,[false,0]],'0'],[['back'],'back'],[null,'']].entries()){
  await mini.evaluate(v=>getApp().__groups.setExtra(v),value);await check('extra-'+index,'A4BC',['z:0','y:0'],6,4,text);
 }
 await mini.evaluate(()=>{const page=getCurrentPages().at(-1);getApp().__retiredGroupEvent=page.__sm_event.bind(page);});
 await bounded(mini.callWxMethod('reLaunch',{url:'/pages/blank/index'}),'Unload groups page');
 result.unload=JSON.parse(await mini.evaluate(d=>{const p=getApp().__groups;p.writes.z(99);getApp().__retiredGroupEvent({type:'tap',currentTarget:{dataset:d},detail:{}});return JSON.stringify({route:getCurrentPages().at(-1).route,mounts:p.mounts,cleanups:p.cleanups});},stale));
 assert.equal(result.unload.route,'pages/blank/index');assert.equal(result.unload.mounts.length,6);assert.equal(result.unload.cleanups.length,6);
 await verifyHashes(root,result.project.buildInputs);await verifyHashes(result.project.project,result.project.projectHashes);assert.deepEqual(result.exceptions,[]);result.state='passed';completeRun(run);
}catch(e){result.state='failed';result.error=e.stack;failRun(run,e);process.exitCode=1;}finally{mini?.disconnect();await save();console.log(JSON.stringify({directory:run.results,state:result.state,checks:result.checks.length,error:result.error}));}
