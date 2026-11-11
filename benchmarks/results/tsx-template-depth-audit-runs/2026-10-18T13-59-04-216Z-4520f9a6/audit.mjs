import assert from 'node:assert/strict';
import { readFile, writeFile, cp } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
const root=process.cwd();
const {runPaths,reserveRun,completeRun,failRun,verifyHashes,hashFiles}=await import(path.join(root,'benchmarks/shared/evidence.mjs'));
const run=runPaths(root,'tsx-template-depth-audit');await reserveRun(run);
const inputs=process.argv.slice(2);const result={state:'running',scope:'Two concrete deeper Branch/For/Show fixtures, sixteen extra wrappers for b and eight for c. Not arbitrary depth, slot/style equivalence, physical input or performance.',runs:[]};
const save=()=>writeFile(path.join(run.results,'audit.json'),JSON.stringify(result,null,2)+'\n');
try {
 assert.equal(inputs.length,2);await cp(process.argv[1],path.join(run.results,'audit.mjs'));
 const basic=spawnSync(process.execPath,['benchmarks/audit-tsx-boundaries.mjs',...inputs],{encoding:'utf8'});
 await writeFile(path.join(run.results,'base-audit.stdout.log'),basic.stdout);await writeFile(path.join(run.results,'base-audit.stderr.log'),basic.stderr);assert.equal(basic.status,0,basic.stderr);result.baseAudit=JSON.parse(basic.stdout.trim().split('\n').at(-1));assert.equal(result.baseAudit.state,'passed');
 for(const input of inputs){
  const dir=path.resolve(input),r=JSON.parse(await readFile(path.join(dir,'probe.json')));assert.equal(r.fixture,'tests/fixtures/tsx/boundaries-deep.tsx');
  await verifyHashes(root,{[r.fixture]:r.project.buildInputs[r.fixture]});await cp(path.join(root,r.fixture),path.join(run.results,r.engine+'-fixture.tsx'));
  const record={directory:dir,engine:r.engine,depths:[],inputs:await hashFiles(dir,['probe.mjs','probe.json','run.json'])};
  for(let i=0;i<r.checks.length;i++){
   const c=JSON.parse(await readFile(path.join(dir,r.checks[i].file))), depths={};
   const visit=(o,depth=0)=>{if(!o||typeof o!=='object')return;depth+=o.t==='sm_recursive';if(o.v==='b'||o.v==='c')depths[o.v]=depth;for(const v of Object.values(o))visit(v,depth);};visit(c.logical.data);
   if(i<4)assert.equal(depths.b,17);else assert.equal(depths.b,undefined);
   if(i!==6)assert.equal(depths.c,9);else assert.equal(depths.c,undefined);
   record.depths.push({step:i,...depths});
  }
  result.runs.push(record);
 }
 assert.deepEqual(result.runs.map(r=>r.engine).sort(),['exparser','glass-easel']);result.state='passed';completeRun(run);
}catch(e){result.state='failed';result.error=e.stack;failRun(run,e);process.exitCode=1;}finally{await save();console.log(JSON.stringify({directory:run.results,state:result.state,error:result.error}));}
