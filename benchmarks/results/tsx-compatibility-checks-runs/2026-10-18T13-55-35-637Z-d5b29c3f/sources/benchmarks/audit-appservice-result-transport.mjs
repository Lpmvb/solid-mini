import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { runPaths, reserveRun, hashFiles, verifyHashes, completeRun, failRun } from './shared/evidence.mjs';

const root=process.cwd(),developmentLog=process.argv[2],defaultLog=process.argv[3];
assert(developmentLog&&defaultLog,'Pass both completed benchmark test logs');
const files={
  release:'benchmarks/results/appservice-witness-retention-runs/2026-10-15T05-32-21-248Z-f8e67b88/probe.json',
  control:'benchmarks/results/appservice-result-transport-runs/2026-10-15T05-32-59-484Z-477a9ff3/probe.json',
  verification:'benchmarks/results/appservice-long-call-transport-runs/2026-10-15T05-36-03-248Z-63895320/verification.json',
};
const codeFiles=['benchmarks/audit-appservice-result-transport.mjs','benchmarks/probe-appservice-witness-retention.mjs',
  'benchmarks/probe-appservice-result-transport.mjs','benchmarks/verify-appservice-long-call-transport.mjs',
  'benchmarks/capture-appservice-heap.mjs','benchmarks/shared/heap-file-writer.mjs',
  'benchmarks/analyze-appservice-heap-shapes.mjs','benchmarks/retire-appservice-heap-transport.mjs',
  'benchmarks/wechat-long-call.mjs','benchmarks/wechat-appservice.mjs','benchmarks/run-wechat-column-component.mjs',
  'benchmarks/shared/evidence.mjs','benchmarks/tests/wechat-long-call.test.mjs',
  'benchmarks/tests/wechat-appservice.test.mjs','benchmarks/tests/heap-file-writer.test.mjs',
  'benchmarks/tests/fixtures/automator.mjs','benchmarks/tests/startup.test.mjs'];
const run=runPaths(root,'appservice-result-transport-audit');await reserveRun(run);
const result={state:'running',sources:files,scope:'Independent arithmetic, scene equality, handle identity, actual helper result and test-log audit. Does not accept the full performance matrix, diagnose all remaining memory, or close the historical timeout.'};
try{
  result.inputs=await hashFiles(root,[...Object.values(files),...codeFiles]);
  const [release,control,verification]=await Promise.all(Object.values(files).map(async f=>JSON.parse(await readFile(f))));
  for(const item of [release,control,verification]){assert.equal(item.state,'complete');assert.deepEqual(item.after,item.before);}
  assert.equal(control.source,files.release);assert.equal(verification.source,files.control);
  assert.deepEqual(control.before,release.after);assert.deepEqual(verification.before,control.after);
  const helper='benchmarks/wechat-appservice.mjs';
  const legacy=(await readFile(helper,'utf8')).replace(/export async function current\(mini\) \{[\s\S]*?\n\}\n/,`export async function current(mini) {
  return bounded(mini.evaluate(() => {
    const page = getCurrentPages().slice(-1)[0];
    return page ? { route: page.route, data: page.data, ready: page.__renderReady } : null;
  }), 'AppService current page');
}
`).replace(/export async function callBounded\(mini, method, budgetMs, \.\.\.args\) \{[\s\S]*?\n\}\n/,`export async function callBounded(mini, method, budgetMs, ...args) {
  return bounded(mini.evaluate((method, args) => {
    const page = getCurrentPages().slice(-1)[0];
    if (!page || typeof page[method] !== 'function') throw new Error(\`Page method missing: \${method}\`);
    return page[method](...args);
  }, method, args), \`AppService \${method}\`, budgetMs);
}
`);
  const legacyHash=createHash('sha256').update(legacy).digest('hex');
  for(const item of [release,control]){
    assert.equal(legacyHash,item.inputs[helper],'Reconstructed historical helper must match its original sealed hash');
    await verifyHashes(root,Object.fromEntries(Object.entries(item.inputs).filter(([f])=>f!==helper)));
  }
  result.historicalHelper={file:path.relative(root,path.join(run.results,'wechat-appservice-before-json.mjs')),sha256:legacyHash,
    provenance:'Reconstructed by reversing only the JSON transport patch; exact bytes independently checked against both original probe input hashes.'};
  await writeFile(path.join(root,result.historicalHelper.file),legacy,{flag:'wx'});
  await verifyHashes(root,verification.inputs);
  const ids=release.registryBefore.handles.map(h=>h.id);assert.equal(new Set(ids).size,794);
  assert.equal(release.registryBefore.handles.reduce((n,h)=>n+h.rows,0),997240);
  assert.equal(release.samples.length,6);assert.equal(release.release.released,794);
  assert.equal(release.registryAfter.handles.length,0);
  assert.equal(release.registryBefore.size-release.registryAfter.size,794);
  const releasedBytes=release.samples[2].heap.usedSize-release.samples[5].heap.usedSize;
  assert.equal(releasedBytes,266361912);assert.equal(releasedBytes,release.releasedBytes);
  const variation=Math.max(...release.samples.slice(0,3).map(s=>s.heap.usedSize))
    -Math.min(...release.samples.slice(0,3).map(s=>s.heap.usedSize));
  assert.equal(variation,52);assert.equal(release.controlVariationBytes,variation);
  for(const s of release.samples) assert.deepEqual(s.dom,release.samples[0].dom);
  assert.equal(control.afterObjects.size-control.baseline.size,3);
  assert.equal(control.afterObjects.handles.length,3);assert.deepEqual(control.afterStrings,control.afterObjects);
  assert.deepEqual(control.cleanup,control.baseline);
  assert.equal(verification.calls.length,6);assert.equal(verification.currentPageVerified,true);
  for(const helper of ['long','bounded'])assert.equal(verification.calls.filter(c=>c.helper===helper).length,3);
  assert.equal(verification.before.model.length,5000);
  for(const c of verification.calls){assert.equal(c.rows,5000);assert.equal(c.registrySize,verification.registryBefore.size);}
  assert.equal(verification.registryBefore.size,control.cleanup.size);
  result.testLogs={};
  for(const [name,file]of [['development',developmentLog],['default',defaultLog]]){
    const text=await readFile(file,'utf8');
    assert.match(text,/^ℹ tests 186$/m);assert.match(text,/^ℹ pass 186$/m);assert.match(text,/^ℹ fail 0$/m);
    const target=path.join(run.results,`${name}-tests.log`);await copyFile(file,target);
    result.testLogs[name]={tests:186,pass:186,fail:0,file:path.relative(root,target)};
  }
  for(const file of codeFiles){const target=path.join(run.results,'sources',file);
    await mkdir(path.dirname(target),{recursive:true});await copyFile(path.join(root,file),target);}
  result.snapshotHashes=await hashFiles(root,[...codeFiles.map(f=>path.relative(root,path.join(run.results,'sources',f))),
    ...Object.values(result.testLogs).map(v=>v.file),result.historicalHelper.file]);
  for(const file of codeFiles)assert.equal(result.snapshotHashes[path.relative(root,path.join(run.results,'sources',file))],result.inputs[file]);
  await verifyHashes(root,result.inputs);
  result.releasedBytes=releasedBytes;result.controlVariationBytes=variation;result.state='complete';
}catch(error){result.state='failed';result.error=error.stack??String(error);}
finally{
  await writeFile(path.join(run.results,'audit.json'),JSON.stringify(result,null,2)+'\n');
  if(result.state==='complete')completeRun(run);else failRun(run,new Error(result.error));
  console.log(JSON.stringify({directory:path.relative(root,run.results),state:result.state,releasedBytes:result.releasedBytes,testLogs:result.testLogs,error:result.error}));
  if(result.state!=='complete')process.exitCode=1;
}
