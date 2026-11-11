import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { bounded } from './wechat-appservice.mjs';
import { runPaths, reserveRun, hashFiles, verifyHashes, completeRun, failRun } from './shared/evidence.mjs';

const root = process.cwd(), source = process.argv[2];
const prior = JSON.parse(await readFile(source)); assert.equal(prior.state, 'complete');
const target = prior.target; assert.equal(target.id, 764); assert.equal(target.pid, 7868);
const run = runPaths(root, 'appservice-witness-retention'); await reserveRun(run);
const result = { state: 'running', source, target, samples: [],
  scope: 'Release only 794 completed historical benchmark witness job handles through the existing SDK Runtime adapter. Three GC controls and three post-release observations. No live job, page, component, DOM, navigation or SDK allocator changes. Diagnostic causality, not a formal timing sample.' };
const save = () => writeFile(path.join(run.results, 'probe.json'), JSON.stringify(result, null, 2) + '\n');
let mini;
try {
  result.inputs = await hashFiles(root, [source, 'benchmarks/probe-appservice-witness-retention.mjs',
    'benchmarks/wechat-appservice.mjs', 'benchmarks/shared/evidence.mjs']);
  mini = await bounded(automator.connect({ wsEndpoint: 'ws://127.0.0.1:9518' }), 'Connect witness relay');
  const invoke = (method, ...args) => bounded(mini.evaluate((method, args) =>
    top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', 'IWebviewManagerServiceMain', method, ...args), method, args), method);
  const command = (method, params = {}) => invoke('sendDebuggerCommand', target.id, method, params);
  const evaluate = async (expression, contextId) => {
    const reply = await command('Runtime.evaluate', { expression,
      ...(contextId === undefined ? {} : { contextId }), returnByValue: true, awaitPromise: true });
    assert(!reply.exceptionDetails, JSON.stringify(reply.exceptionDetails)); return reply.result.value;
  };
  assert.equal(await invoke('getProcessId', target.id), target.pid);
  result.viewPid = await invoke('getProcessId', 792); assert.equal(result.viewPid, 19119);
  await invoke('attachDebugger', target.id);
  const state = `(() => { const p = getCurrentPages().slice(-1)[0]; return {
    build:getApp().__benchmarkBuild, origin:location.origin, route:p.route,
    data:p.data, model:p.windowModel(), components:p.__componentStats(),
    trace:Object.fromEntries(['clock','pending','calls','bytes','peak','lastCallback'].map(k=>[k,p.__window[k]])),
    jobs:Object.entries(getApp().__benchmarkLongCalls??{}).map(([id,j])=>({id,state:j.state,error:j.error}))
  }; })()`;
  result.before = await evaluate(state); assert.deepEqual(result.before, prior.after);
  assert(result.before.jobs.length > 0 && result.before.jobs.every(j => j.state === 'failed'));
  const candidates = `(() => {
    const r=window.__inspectee__._inspectee.adapters.Runtime, m=r._contextManager;
    return { size:m.remoteIdToObjectMap.size,
      handles:[...m.remoteIdToObjectMap].filter(([,v])=>v?.state==='complete'
        &&Array.isArray(v.value?.rows)&&Array.isArray(v.value?.model)
        &&Array.isArray(v.value?.high)&&Array.isArray(v.value?.low))
        .map(([id,v])=>({id,rows:v.value.rows.length,model:v.value.model.length,fields:Object.keys(v.value).sort()})),
      releaseSource:String(r.releaseObject), managerReleaseSource:String(m.releaseRemoteObject) };
  })()`;
  result.registryBefore = await evaluate(candidates, 17);
  assert.equal(result.registryBefore.handles.length, 794);
  result.retainedRows = result.registryBefore.handles.reduce((n,h) => n + h.rows, 0);
  assert.equal(result.retainedRows, 997240);
  await save();
  const sample = async phase => {
    await command('HeapProfiler.collectGarbage');
    const entry = { phase, heap: await command('Runtime.getHeapUsage'), dom: await command('Memory.getDOMCounters') };
    result.samples.push(entry); await save(); console.log(JSON.stringify(entry));
  };
  for (let i=0;i<3;i++) await sample(`control-${i}`);
  const ids = result.registryBefore.handles.map(h=>h.id);
  result.release = await evaluate(`(async () => {
    const r=window.__inspectee__._inspectee.adapters.Runtime,m=r._contextManager,ids=${JSON.stringify(ids)};
    for(const id of ids){const v=m.remoteIdToObjectMap.get(id);
      if(v?.state!=='complete'||!Array.isArray(v.value?.rows)||!Array.isArray(v.value?.model)
        ||!Array.isArray(v.value?.high)||!Array.isArray(v.value?.low)) throw Error('Historical handle changed');}
    for(const id of ids) await r.releaseObject({objectId:id});
    return {released:ids.filter(id=>!m.remoteIdToObjectMap.has(id)).length,size:m.remoteIdToObjectMap.size};
  })()`, 17);
  assert.equal(result.release.released, ids.length);
  assert.equal(result.release.size, result.registryBefore.size - ids.length); await save();
  for(let i=0;i<3;i++) await sample(`after-release-${i}`);
  result.registryAfter = await evaluate(candidates, 17); assert.equal(result.registryAfter.handles.length, 0);
  result.after = await evaluate(state); assert.deepEqual(result.after, result.before);
  assert.equal(await invoke('getProcessId', target.id), target.pid);
  assert.equal(await invoke('getProcessId', 792), result.viewPid);
  result.releasedBytes = result.samples[2].heap.usedSize - result.samples[5].heap.usedSize;
  result.controlVariationBytes = Math.max(...result.samples.slice(0,3).map(s=>s.heap.usedSize))
    - Math.min(...result.samples.slice(0,3).map(s=>s.heap.usedSize));
  await verifyHashes(root, result.inputs); result.state = 'complete';
} catch(error) { result.state='failed'; result.error=error.stack??String(error); }
finally {
  mini?.disconnect(); await save();
  if(result.state==='complete') completeRun(run); else failRun(run,new Error(result.error));
  console.log(JSON.stringify({directory:path.relative(root,run.results),state:result.state,
    released:result.release?.released,releasedBytes:result.releasedBytes,controlVariationBytes:result.controlVariationBytes,error:result.error}));
  if(result.state!=='complete') process.exitCode=1;
}
