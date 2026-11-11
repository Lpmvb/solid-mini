import assert from 'node:assert/strict';
import {readFile,writeFile,cp,readdir,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {createRequire} from 'node:module';
const relayPort=Number(process.argv[2]??9564);
const root=process.cwd(), req=createRequire(path.join(root,'package.json')), automator=req('miniprogram-automator');
const {bounded}=await import(path.join(root,'benchmarks/wechat-appservice.mjs'));
const {runWeChatCli}=await import(path.join(root,'benchmarks/shared/wechat-launch.mjs'));
const {requireWeChatCliSuccess,waitForAbsentWeChatTargets}=await import(path.join(root,'benchmarks/shared/wechat-cli-control.mjs'));
const {runPaths,reserveRun,hashFiles,completeRun,failRun}=await import(path.join(root,'benchmarks/shared/evidence.mjs'));
const run=runPaths(root,'wechat-all-authorized-release');await reserveRun(run);
const receipt={state:'running',authorization:'User requested a fresh same-protocol Vue Mini comparison; prior all-project closure authorization remains in scope.',scope:'Only the owned relay fixture opened for this rerun; reject if unrelated project windows are present. Preserve all result files.',projects:[],closures:[]};
const save=()=>writeFile(path.join(run.results,'release.json'),JSON.stringify(receipt,null,2)+'\n');
const exists=pid=>{try{process.kill(pid,0);return true;}catch(e){if(e.code==='ESRCH')return false;throw e;}};
let mini;
try {
 await cp(process.argv[1],path.join(run.results,'release.mjs'));
 mini=await bounded(automator.connect({wsEndpoint:`ws://127.0.0.1:${relayPort}`}),'Connect archive observer');
 const service=async(name,method,...args)=>JSON.parse(await bounded(mini.evaluate(async(name,method,args)=>JSON.stringify({value:await top.__global__.__messager__.invoke('RENDERER_PROJECT','13',name,method,...args)}),name,method,args),method)).value;
 const snapshot=()=>service('IProxyService','getWebContentsSnapshot');
 receipt.before=[];
 for(const t of await snapshot())receipt.before.push({...t,pid:await service('IWebviewManagerServiceMain','getProcessId',t.id)});
 await save();
 for(const t of receipt.before.filter(t=>t.url.startsWith('file:')&&t.url.includes('/electron-project.html?'))){
  const url=new URL(t.url),project=url.searchParams.get('projectpath'),port=Number(url.searchParams.get('autoPort'));
  assert(project&&path.isAbsolute(project));
  const record={target:t.id,project,port,pid:t.pid,files:{}};receipt.projects.push(record);
  const files=[];async function walk(dir,prefix=''){for(const d of await readdir(dir,{withFileTypes:true})){const f=path.join(prefix,d.name);if(d.isDirectory())await walk(path.join(dir,d.name),f);else if(d.isFile())files.push(f);}}
  await walk(project); record.files=await hashFiles(project,files);
  const archive=path.join(run.results,'projects',String(t.id));await mkdir(path.dirname(archive),{recursive:true});
  await cp(project,archive,{recursive:true,errorOnExist:true,force:false});
  assert.deepEqual(await hashFiles(archive,files),record.files);
  try{const live=await service('IWebviewManagerServiceMain','sendDebuggerCommand',t.id,'Runtime.evaluate',{returnByValue:true,expression:'JSON.stringify({href:location.href,title:document.title,ready:document.readyState})'});record.ui=live;}catch(e){record.uiError=e.message;}
  await save();console.log(JSON.stringify({archived:port,target:t.id,files:files.length}));
 }
 assert.equal(receipt.projects.length,1,'Do not close unrelated project windows');assert.equal(receipt.projects[0].project,process.env.SOLID_MINI_OWNED_RELAY,'Only close the owned rerun relay');const relay=receipt.projects.find(p=>p.port===relayPort);assert(relay);
 const ordered=[...receipt.projects.filter(p=>p!==relay),relay];
 for(const project of ordered){
  const record={project:project.project,port:project.port,requestedAt:new Date().toISOString()};receipt.closures.push(record);await save();
  record.output=requireWeChatCliSuccess(await runWeChatCli(['close','--project',project.project],`Close authorized project ${project.port}`));
  if(project!==relay){const after=await waitForAbsentWeChatTargets(snapshot,[project.target]);record.targetAbsent=true;record.remainingProjects=after.filter(t=>t.url.startsWith('file:')&&t.url.includes('/electron-project.html?')).length;receipt.lastSnapshot=after;}
  record.completedAt=new Date().toISOString();await save();console.log(JSON.stringify({closed:project.port,remaining:record.remainingProjects}));
 }
 mini.disconnect();mini=null;
 const deadline=Date.now()+15000;while(receipt.projects.some(p=>exists(p.pid))&&Date.now()<deadline)await new Promise(r=>setTimeout(r,200));
 receipt.finalProjectProcesses=receipt.projects.map(p=>({port:p.port,pid:p.pid,alive:exists(p.pid)}));
 assert(receipt.finalProjectProcesses.every(p=>!p.alive),'Some archived project UI processes remain');
 receipt.finalAutomationPorts=[];
 for(const p of receipt.projects){if(!p.port)continue;let connection;try{connection=await bounded(automator.connect({wsEndpoint:`ws://127.0.0.1:${p.port}`}),`Verify closed ${p.port}`,2000);receipt.finalAutomationPorts.push({port:p.port,connected:true});}catch{receipt.finalAutomationPorts.push({port:p.port,connected:false});}finally{connection?.disconnect();}}
 assert(receipt.finalAutomationPorts.every(p=>!p.connected));
 receipt.capacity={before:receipt.projects.length,after:0,verification:'Per-project CLI acknowledgement; intermediate exact target removal; final all project UI PIDs absent and all automation endpoints closed.'};
 receipt.state='complete';completeRun(run);
}catch(e){receipt.state='failed';receipt.error=e.stack;failRun(run,e);process.exitCode=1;}finally{mini?.disconnect();await save();console.log(JSON.stringify({directory:run.results,state:receipt.state,capacity:receipt.capacity,error:receipt.error}));}
