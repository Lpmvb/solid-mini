import assert from 'node:assert/strict';
import {readFile,writeFile,cp} from 'node:fs/promises';import path from 'node:path';
const root=process.cwd();const {runPaths,reserveRun,completeRun,failRun,hashFiles,verifyHashes,hashDrift}=await import(path.join(root,'benchmarks/shared/evidence.mjs'));
const run=runPaths(root,'tsx-static-dom-audit');await reserveRun(run);const result={state:'running',scope:'Independent visible-text and 58 native element geometry comparisons. Raw formatting whitespace intentionally differs; screenshot hashes do not assert pixel equality or static performance.',runs:[]};
const read=async p=>JSON.parse(await readFile(p,'utf8'));
try{
 await cp(process.argv[1],path.join(run.results,'audit.mjs'));
 for(const id of ['2026-10-18T12-30-12-376Z-706cd25d','2026-10-18T12-35-52-932Z-7214e877']){
  const dir=path.join(root,'benchmarks/results/tsx-static-dom-runs',id),r=await read(path.join(dir,'probe.json'));assert.equal(r.state,'passed');assert.equal((await read(path.join(dir,'run.json'))).state,'complete');assert.deepEqual(r.exceptions,[]);
  const data=[];for(const arm of r.arms){await verifyHashes(dir,{[arm.file]:arm[arm.file],[arm.arm+'.png']:arm[arm.arm+'.png']});const dom=await read(path.join(dir,arm.file));assert.equal(dom.elements.length,58);assert.equal(dom.target.id,arm.screenshot.target.id);assert.equal(dom.pid,arm.screenshot.pid);assert.equal(new URL(dom.url).pathname,'/__pageframe__/pages/'+arm.arm+'-static/index');assert(dom.elements.every(e=>e.rect.width>0&&e.rect.height>0));data.push(dom);}
  assert.equal(data[0].innerText,data[1].innerText);assert.deepEqual(data[0].elements.map(e=>e.rect),data[1].elements.map(e=>e.rect));
  const normalized=s=>s.replace(/[ \t\r\n]+/g,' ').trim();const deltas=data[0].elements.flatMap((e,i)=>JSON.stringify(e.rect)===JSON.stringify(data[2].elements[i].rect)?[]:[{index:i,native:e.rect,tsx:data[2].elements[i].rect}]);
  if(id.includes('12-30')){assert.notEqual(data[0].innerText,data[2].innerText);assert.equal(deltas.length,1);assert.equal(deltas[0].index,5);assert.equal(deltas[0].native.x-deltas[0].tsx.x,3.890625);}
  else {assert.equal(data[0].innerText,data[2].innerText);assert.equal(normalized(data[0].text),normalized(data[2].text));assert.deepEqual(deltas,[]);assert.deepEqual(data[0].elements.map(e=>({tag:e.tag,id:e.id,classes:e.classes})),data[2].elements.map(e=>({tag:e.tag,id:e.id,classes:e.classes})));}
  await verifyHashes(path.join(root,path.dirname(r.source),'artifacts'),r.project.projectHashes);
  result.runs.push({directory:path.relative(root,dir),inputs:await hashFiles(dir,['probe.json','probe.mjs','run.json',...r.arms.map(a=>a.file)]),visibleTextEqual:data[0].innerText===data[2].innerText,geometryDeltas:deltas,rawTextLengths:data.map(d=>d.text.length)});
 }
 const formalDir=path.join(root,'benchmarks/results/upstream-tsx-runs/2026-10-18T02-34-10-635Z-dfa5cb57'),formal=await read(path.join(formalDir,'results.json'));
 const currentDir=path.join(root,'benchmarks/results/tsx-blank-override-cost-runs/2026-10-18T12-33-17-092Z-3776ced5'),current=await read(path.join(currentDir,'probe.json'));
 const files=['vendor/solid-mini.js',...['pages/solid-tsx','components/solid-tsx'].flatMap(p=>['js','wxml','wxss','json'].map(e=>p+'/index.'+e))];
 result.dynamicEquivalence=[];
 for(const file of files){const rel='miniprogram/'+file;await verifyHashes(path.join(formalDir,'artifacts'),{[rel]:formal.projectEvidence.projectHashes[rel]});await verifyHashes(path.join(currentDir,'artifacts'),{[rel]:current.project.projectHashes[rel]});assert.equal(await readFile(path.join(formalDir,'artifacts',rel),'utf8'),await readFile(path.join(currentDir,'artifacts',rel),'utf8'));result.dynamicEquivalence.push({file,sha256:current.project.projectHashes[rel]});}
 result.formalInputDrift=hashDrift(formal.projectEvidence.buildInputs,await hashFiles(root,Object.keys(formal.projectEvidence.buildInputs)));assert.deepEqual(result.formalInputDrift.map(d=>d.file),['benchmarks/build-upstream-tsx.mjs']);
 result.sourceInputs=await hashFiles(root,['benchmarks/build-upstream-tsx.mjs','benchmarks/tests/upstream-tsx.test.mjs']);result.state='passed';completeRun(run);
}catch(e){result.state='failed';result.error=e.stack;failRun(run,e);process.exitCode=1;}await writeFile(path.join(run.results,'audit.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify({directory:run.results,state:result.state,error:result.error,dynamicFiles:result.dynamicEquivalence?.length}));
