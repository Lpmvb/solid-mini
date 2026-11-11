import assert from 'node:assert/strict';
import { readFile, writeFile, readdir, cp } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import path from 'node:path';
import net from 'node:net';
const root=process.cwd();
const {runPaths,reserveRun,completeRun,failRun,verifyHashes,hashFiles,hashDrift}=await import(path.join(root,'benchmarks/shared/evidence.mjs'));
const {runWeChatCli,openWeChatProject}=await import(path.join(root,'benchmarks/shared/wechat-launch.mjs'));
const {requireWeChatCliSuccess}=await import(path.join(root,'benchmarks/shared/wechat-cli-control.mjs'));
const run=runPaths(root,'tsx-template-boundary-formal');await reserveRun(run);
const result={state:'running',request:'Validate native recursion compatibility and article whitespace changes with the unchanged upstream four-arm benchmark.',port:9589,steps:[]};
const save=()=>writeFile(path.join(run.results,'rerun.json'),JSON.stringify(result,null,2)+'\n');
async function command(label,args,env={}) {
 const step={label,args,startedAt:new Date().toISOString()};result.steps.push(step);await save();console.log(JSON.stringify({stage:label,state:'started',directory:run.results}));
 const child=spawn(process.execPath,args,{cwd:root,env:{...process.env,...env},stdio:['ignore','pipe','pipe']});let out='',err='';
 child.stdout.on('data',b=>{out+=b;});child.stderr.on('data',b=>{err+=b;});
 const code=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('close',resolve);});
 step.code=code;step.finishedAt=new Date().toISOString();await writeFile(path.join(run.results,label+'.stdout.log'),out);await writeFile(path.join(run.results,label+'.stderr.log'),err);await save();assert.equal(code,0,label+': '+err.slice(-1800)+' '+out.slice(-1800));console.log(JSON.stringify({stage:label,state:'complete'}));return out;
}
try {
 await cp(process.argv[1],path.join(run.results,'rerun.mjs'));
 await cp(path.join(root,'benchmarks/results/upstream-tsx.md'),path.join(run.results,'previous-upstream-tsx.md')); 
 await cp('/tmp/solid-mini-close-benchmark-relay.mjs',path.join(run.results,'close-relay.mjs'));
 await command('tests-default',['--test','--test-concurrency=1','benchmarks/tests/upstream-standard.test.mjs','benchmarks/tests/upstream-tsx.test.mjs']);
 await command('tests-development',['--conditions=development','--test','--test-concurrency=1','benchmarks/tests/upstream-standard.test.mjs','benchmarks/tests/upstream-tsx.test.mjs']);
 assert(process.argv[2], 'Pass the completed diagnostic receipt; never reconstruct a project path');
 const probeFile=path.resolve(process.argv[2]), probe=JSON.parse(await readFile(probeFile));
 assert.equal(probe.state,'passed');
 const drift=hashDrift(probe.project.buildInputs,await hashFiles(root,Object.keys(probe.project.buildInputs)));
 assert.deepEqual(drift,[]); await verifyHashes(probe.project.project,probe.project.projectHashes);
 result.relay={project:probe.project.project,buildId:probe.project.buildId,purpose:'Identity-checked owned diagnostic relay only; measurements use a fresh four-arm build.',source:probeFile};
 requireWeChatCliSuccess(await runWeChatCli(['auto','--project',result.relay.project,'--auto-port',String(result.port),'--trust-project'],'Open owned formal relay'));
 const relay=await openWeChatProject({project:result.relay.project,port:result.port,buildId:result.relay.buildId,open:false});relay.disconnect();await save();
 const base=path.join(root,'benchmarks/results/upstream-tsx-runs'),before=new Set(await readdir(base));
 console.log(JSON.stringify({stage:'four-arm-benchmark',port:result.port,sourceWillBeUnder:base}));
 await command('four-arm-benchmark',['benchmarks/run-upstream-standard.mjs','--tsx','--port',String(result.port),'--previous-project',result.relay.project,'--previous-build',result.relay.buildId]);
 const newDirs=(await readdir(base)).filter(name=>!before.has(name));assert.equal(newDirs.length,1);result.source=path.join(base,newDirs[0]);await save();
 const audit=(await command('independent-audit',['benchmarks/audit-upstream-standard.mjs','--run',result.source,'--test-log',path.join(run.results,'tests-default.stdout.log'),'--dev-test-log',path.join(run.results,'tests-development.stdout.log')])).trim();
 const report=JSON.parse(await readFile(path.join(audit,'audit.json')));assert.equal(report.state,'passed');result.audit=audit;
 const closeOut=await command('close-owned-relay',['/tmp/solid-mini-close-benchmark-relay.mjs',String(result.port)],{SOLID_MINI_OWNED_RELAY:result.relay.project});
 result.release=JSON.parse(closeOut.trim().split('\n').at(-1));assert.equal(result.release.state,'complete');assert.equal(result.release.capacity.after,0);
 result.state='complete';completeRun(run);
} catch(error) {result.state='failed';result.error=error.stack;failRun(run,error);process.exitCode=1;} finally {await save();console.log(JSON.stringify({directory:run.results,state:result.state,source:result.source,audit:result.audit,error:result.error}));}
