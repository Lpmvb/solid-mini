import assert from 'node:assert/strict';
import { readFile, writeFile, cp } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
const root=process.cwd();
const {runPaths,reserveRun,completeRun,failRun,verifyHashes,hashFiles}=await import(path.join(root,'benchmarks/shared/evidence.mjs'));
const {prepareWeChatProject}=await import(path.join(root,'benchmarks/shared/wechat-evidence.mjs'));
const {buildUpstreamTSX}=await import(path.join(root,'benchmarks/build-upstream-tsx.mjs'));
const {runWeChatCli}=await import(path.join(root,'benchmarks/shared/wechat-launch.mjs'));
const {requireWeChatCliSuccess}=await import(path.join(root,'benchmarks/shared/wechat-cli-control.mjs'));
const run=runPaths(root,'tsx-current-static-acceptance');await reserveRun(run);
const result={state:'running',port:9589,scope:'Fresh current compiler/renderer static article. Exact innerText and 58 element tag/id/class/geometry comparisons, normalized raw text. No pixel equality or performance claim.'};
const save=()=>writeFile(path.join(run.results,'acceptance.json'),JSON.stringify(result,null,2)+'\n');
function child(label,args,env={}){const r=spawnSync(process.execPath,args,{encoding:'utf8',env:{...process.env,...env},maxBuffer:8*1024*1024});return Promise.all([writeFile(path.join(run.results,label+'.stdout.log'),r.stdout),writeFile(path.join(run.results,label+'.stderr.log'),r.stderr)]).then(()=>{assert.equal(r.status,0,r.stderr);return r.stdout;});}
try{
 await cp(process.argv[1],path.join(run.results,'acceptance.mjs'));
 result.project=await prepareWeChatProject(root,run,buildUpstreamTSX);await save();
 requireWeChatCliSuccess(await runWeChatCli(['auto','--project',result.project.project,'--auto-port','9589','--trust-project'],'Open fresh current static fixture'));
 const out=await child('probe',['benchmarks/results/tsx-static-dom-runs/2026-10-18T12-35-52-932Z-7214e877/probe.mjs',path.join(run.results,'acceptance.json')]);
 result.probe=JSON.parse(out.trim().split('\n').at(-1));assert.equal(result.probe.state,'passed');
 const dir=result.probe.directory,r=JSON.parse(await readFile(path.join(dir,'probe.json'))),data=[];assert.deepEqual(r.exceptions,[]);
 for(const arm of r.arms){await verifyHashes(dir,{[arm.file]:arm[arm.file],[arm.arm+'.png']:arm[arm.arm+'.png']});const d=JSON.parse(await readFile(path.join(dir,arm.file)));assert.equal(d.target.id,arm.screenshot.target.id);assert.equal(d.pid,arm.screenshot.pid);assert.equal(d.elements.length,58);assert(d.elements.every(e=>e.rect.width>0&&e.rect.height>0));data.push(d);}
 assert.deepEqual(r.arms.map(a=>a.arm),['native','solid','solid-tsx']);
 for(const d of data.slice(1)){
  assert.equal(d.innerText,data[0].innerText);assert.equal(d.text.replace(/[ \t\r\n]+/g,' ').trim(),data[0].text.replace(/[ \t\r\n]+/g,' ').trim());
  assert.deepEqual(d.elements.map(e=>({tag:e.tag,id:e.id,classes:e.classes,rect:e.rect})),data[0].elements.map(e=>({tag:e.tag,id:e.id,classes:e.classes,rect:e.rect})));
 }
 await verifyHashes(root,result.project.buildInputs);await verifyHashes(path.join(run.results,'artifacts'),result.project.projectHashes);
 result.evidence=await hashFiles(dir,['probe.json','probe.mjs','run.json',...r.arms.map(a=>a.file)]);result.rawTextLengths=data.map(d=>d.text.length);result.elements=58;result.visibleTextEqual=true;
 const release=await child('close',['/tmp/solid-mini-close-benchmark-relay.mjs','9589'],{SOLID_MINI_OWNED_RELAY:result.project.project});result.release=JSON.parse(release.trim().split('\n').at(-1));assert.equal(result.release.state,'complete');assert.equal(result.release.capacity.after,0);
 result.state='passed';completeRun(run);
}catch(e){result.state='failed';result.error=e.stack;failRun(run,e);process.exitCode=1;}finally{await save();console.log(JSON.stringify({directory:run.results,state:result.state,release:result.release,error:result.error}));}
