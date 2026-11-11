import assert from 'node:assert/strict';
import { readFile, writeFile, cp } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import path from 'node:path';
const root=process.cwd();
const {runPaths,reserveRun,completeRun,failRun}=await import(path.join(root,'benchmarks/shared/evidence.mjs'));
const run=runPaths(root,'tsx-template-boundary-formal-recovery');await reserveRun(run);
const prior=path.join(root,'benchmarks/results/tsx-template-boundary-formal-runs/2026-10-18T13-28-03-865Z-df8659b9');
const old=JSON.parse(await readFile(path.join(prior,'rerun.json')));
const result={state:'running',original:path.join(prior,'rerun.json'),source:old.source,relay:old.relay,reason:'Original audit hardcoded six TSX tests; the added whitespace regression makes seven. Measurement passed. Validate exact names and complete success totals without altering the failed run.',steps:[]};
const save=()=>writeFile(path.join(run.results,'recovery.json'),JSON.stringify(result,null,2)+'\n');
async function command(label,args,env={}) {
 const child=spawn(process.execPath,args,{env:{...process.env,...env},stdio:['ignore','pipe','pipe']});let out='',err='';child.stdout.on('data',b=>out+=b);child.stderr.on('data',b=>err+=b);
 const code=await new Promise((r,j)=>{child.once('error',j);child.once('close',r);});
 await writeFile(path.join(run.results,label+'.stdout.log'),out);await writeFile(path.join(run.results,label+'.stderr.log'),err);result.steps.push({label,args,code});await save();assert.equal(code,0,err.slice(-1800));return out;
}
try {
 assert.equal(old.state,'failed');assert.equal(JSON.parse(await readFile(path.join(old.source,'results.json'))).state,'passed');await cp(process.argv[1],path.join(run.results,'recover.mjs'));await cp(path.join(prior,'rerun.json'),path.join(run.results,'original-failure.json'));
 const audit=(await command('audit',['benchmarks/audit-upstream-standard.mjs','--run',old.source,'--test-log',path.join(prior,'tests-default.stdout.log'),'--dev-test-log',path.join(prior,'tests-development.stdout.log')])).trim();
 assert.equal(JSON.parse(await readFile(path.join(audit,'audit.json'))).state,'passed');result.audit=audit;
 const release=await command('close-owned-relay',['/tmp/solid-mini-close-benchmark-relay.mjs','9589'],{SOLID_MINI_OWNED_RELAY:old.relay.project});
 result.release=JSON.parse(release.trim().split('\n').at(-1));assert.equal(result.release.state,'complete');assert.equal(result.release.capacity.after,0);result.state='complete';completeRun(run);
} catch(e){result.state='failed';result.error=e.stack;failRun(run,e);process.exitCode=1;}finally{await save();console.log(JSON.stringify({directory:run.results,state:result.state,audit:result.audit,release:result.release,error:result.error}));}
