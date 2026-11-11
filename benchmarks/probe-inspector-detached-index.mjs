import assert from 'node:assert/strict';
import { cp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { inspectInspectorIndexes } from './inspector-detached-index.mjs';
import { bounded } from './wechat-appservice.mjs';
import { readWeChatComponentEngine } from './shared/wechat-component-engine.mjs';
import { verifyWeChatBuild } from './shared/wechat-evidence.mjs';
import { runPaths, reserveRun, hashFiles, verifyHashes, completeRun, failRun } from './shared/evidence.mjs';

const root = process.cwd(), release = process.argv.includes('--release');
const sources = process.argv.slice(2).filter(f => f !== '--release').map(f => path.relative(root,path.resolve(f)));
assert.equal(sources.length,3,'Pass completed probe, business audit and delivery-route capture');
const [source,auditSource,routeSource] = sources, run = runPaths(root,'inspector-detached-index'); await reserveRun(run);
const result = { state:'running',source,auditSource,routeSource,release,
  limits:'Explicit empty-scene diagnostic. Validates all forward/reverse/pseudo indexes and actual parent/shadow-host reachability before optional SDK deleteNode disposal. Every live ID and entry identity is checked in the same synchronous operation. Historical detached debugger handles are deliberately discarded only with --release. Does not change business nodes, installed SDK, observation flags, ID allocator or default behavior. Before/after explicit GC and heap observations are diagnostic, not an exact retained-size attribution, normal workload timing or consumer compatibility proof.' };
const save = () => writeFile(path.join(run.results,'probe.json'),JSON.stringify(result,null,2)+'\n');
let mini;
try {
  const scripts = ['benchmarks/probe-inspector-detached-index.mjs','benchmarks/inspector-detached-index.mjs',
    'benchmarks/wechat-appservice.mjs','benchmarks/shared/wechat-component-engine.mjs','benchmarks/shared/wechat-evidence.mjs','benchmarks/shared/evidence.mjs'];
  result.inputs = await hashFiles(root,[...sources,...scripts]);
  for (const f of scripts) await cp(f,path.join(run.results,path.basename(f)),{ errorOnExist:true });
  const p=JSON.parse(await readFile(source)), audit=JSON.parse(await readFile(auditSource)), route=JSON.parse(await readFile(routeSource));
  assert.equal(p.state,'complete'); assert.equal(p.restored.restored,true); assert.equal(p.checks.at(-1).id,'clear');
  assert.equal(audit.state,'complete'); assert.equal(audit.source,source); assert.equal(audit.replay.length,42);
  assert.equal(route.state,'complete'); assert.equal(route.source,source); assert.equal(route.auditSource,auditSource);
  for (const [file,r] of [[auditSource,audit],[routeSource,route]]) { await verifyHashes(root,r.inputs); await verifyHashes(path.dirname(file),r.artifacts); }
  await verifyHashes(path.join(path.dirname(source),'sources'),p.inputs); await verifyHashes(path.dirname(source),p.artifacts);
  await verifyHashes(root,p.project.buildInputs); await verifyHashes(p.project.project,p.project.projectHashes);
  mini=await bounded(automator.connect({ wsEndpoint:`ws://127.0.0.1:${p.port}` }),'Connect audited empty scene');
  await verifyWeChatBuild(mini,p.project.buildId,bounded);
  result.engine=await readWeChatComponentEngine(mini,p.project.project,p.project.buildId);
  assert.deepEqual(result.engine,route.engine); assert.equal(result.engine.nativeView.rows,0);
  const service=async (method,...args) => JSON.parse(await bounded(mini.evaluate(async (method,args) =>
    JSON.stringify({ value:await top.__global__.__messager__.invoke('RENDERER_PROJECT','13','IWebviewManagerServiceMain',method,...args) }),
  method,args),method,60000)).value;
  const pids=async () => Object.fromEntries(await Promise.all(['app','view','ui'].map(async k => [k,await service('getProcessId',result.engine[k].id)])));
  result.pidsBefore=await pids(); assert.deepEqual(result.pidsBefore,p.pidsAfter); assert.deepEqual(result.pidsBefore,route.pidsAfter);
  const command=(method,params={}) => service('sendDebuggerCommand',result.engine.app.id,method,params);
  const evaluate=async expression => {
    const r=await command('Runtime.evaluate',{ contextId:result.engine.context.id,returnByValue:true,expression });
    assert(!r.exceptionDetails,JSON.stringify(r.exceptionDetails)); return r.result.value;
  };
  const guard=`const t=__inspectee__._inspectee.adapters.DOM.tree;
    if(String(t.deleteNode)!==${JSON.stringify(route.capture.tree.deleteNode.source)}||
      String(t.treeViewer.getParent)!==${JSON.stringify(route.capture.viewer.getParent.source)}||
      String(t.treeViewer.isShadowRoot)!==${JSON.stringify(route.capture.viewer.isShadowRoot.source)})throw Error('Runtime source changed');`;
  const state=() => evaluate(`(()=>{${guard}const a=__inspectee__._inspectee.adapters;
    return{dom:a.DOM.enabled,exparser:a.Exparser.enabled,observation:t._enableObservation,mode:t.getMode(),
      nodeCounter:t.nodeId._id,sent:t.sentNodeIdSet.size,children:t.sentChildNodeIdSet.size}})()`);
  result.before=await state();
  for (const k of ['dom','exparser','observation']) assert.equal(result.before[k],p.restored[k]);
  result.phase='baseline-gc'; await save(); await command('HeapProfiler.collectGarbage');
  result.heapBefore=await command('Runtime.getHeapUsage');
  result.phase='census'; await save();
  result.census=await evaluate(`(()=>{${guard}return (${inspectInspectorIndexes.toString()})(t,false)})()`); await save();
  if (release) {
    result.phase='release-detached-indexes'; await save();
    result.disposal=await evaluate(`(()=>{${guard}return (${inspectInspectorIndexes.toString()})(t,true)})()`); await save();
    assert.deepEqual(result.disposal.before,result.census.before); assert.deepEqual(result.disposal.counts,result.census.counts);
    assert.deepEqual(result.disposal.connectedIds,result.census.connectedIds); assert.deepEqual(result.disposal.connectedPseudoIds,result.census.connectedPseudoIds);
  }
  result.afterCensus=await evaluate(`(()=>{${guard}return (${inspectInspectorIndexes.toString()})(t,false)})()`);
  if (release) { assert.equal(result.afterCensus.counts.detached,0); assert.equal(result.afterCensus.counts.detachedPseudo,0); }
  result.phase='after-gc'; await save(); await command('HeapProfiler.collectGarbage');
  result.heapAfter=await command('Runtime.getHeapUsage'); result.after=await state(); assert.deepEqual(result.after,result.before);
  result.engineAfter=await readWeChatComponentEngine(mini,p.project.project,p.project.buildId); assert.deepEqual(result.engineAfter,result.engine);
  result.pidsAfter=await pids(); assert.deepEqual(result.pidsAfter,result.pidsBefore);
  await verifyHashes(root,result.inputs); await verifyHashes(p.project.project,p.project.projectHashes);
  result.artifacts=await hashFiles(run.results,scripts.map(f => path.basename(f))); result.state='complete'; completeRun(run);
} catch (error) { result.state='failed'; result.error=error.stack; failRun(run,error); process.exitCode=1; }
finally { mini?.disconnect(); await save(); console.log(JSON.stringify({ directory:run.results,state:result.state,error:result.error })); }
