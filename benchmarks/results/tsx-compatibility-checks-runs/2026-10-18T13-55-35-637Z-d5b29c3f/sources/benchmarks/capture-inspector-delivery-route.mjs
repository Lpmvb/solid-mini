import assert from 'node:assert/strict';
import { cp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { bounded } from './wechat-appservice.mjs';
import { readWeChatComponentEngine } from './shared/wechat-component-engine.mjs';
import { verifyWeChatBuild } from './shared/wechat-evidence.mjs';
import { runPaths, reserveRun, hashFiles, verifyHashes, completeRun, failRun } from './shared/evidence.mjs';

const root = process.cwd(), sources = process.argv.slice(2).map(file => path.relative(root, path.resolve(file)));
assert.equal(sources.length, 2, 'Pass a completed probe and its independent business audit');
const [source, auditSource] = sources, run = runPaths(root, 'inspector-delivery-route'); await reserveRun(run);
const result = { state: 'running', source, auditSource,
  limits: 'Read-only logical receive and inspector delivery source and descriptor capture on an audited restored empty scene. No wrapper, business operation, inspector reset, profiler, restart or debugging flag change. Method text does not establish timing or call frequency.' };
let mini;
try {
  result.inputs = await hashFiles(root, [...sources, 'benchmarks/capture-inspector-delivery-route.mjs',
    'benchmarks/wechat-appservice.mjs', 'benchmarks/shared/wechat-component-engine.mjs',
    'benchmarks/shared/wechat-evidence.mjs', 'benchmarks/shared/evidence.mjs']);
  await cp('benchmarks/capture-inspector-delivery-route.mjs', path.join(run.results, 'capture.mjs'), { errorOnExist: true });
  const p = JSON.parse(await readFile(source)), audit = JSON.parse(await readFile(auditSource));
  assert.equal(p.state, 'complete'); assert.equal(p.restored.restored, true); assert.equal(p.checks.at(-1).id, 'clear');
  assert.equal(audit.state, 'complete'); assert.equal(audit.source, source); assert.equal(audit.replay.length, 42);
  await verifyHashes(root, audit.inputs); await verifyHashes(root, p.project.buildInputs);
  await verifyHashes(p.project.project, p.project.projectHashes);
  mini = await bounded(automator.connect({ wsEndpoint: `ws://127.0.0.1:${p.port}` }), 'Connect audited empty scene');
  await verifyWeChatBuild(mini, p.project.buildId, bounded);
  const engine = result.engine = await readWeChatComponentEngine(mini, p.project.project, p.project.buildId);
  const service = async (method, ...args) => JSON.parse(await bounded(mini.evaluate(async (method, args) =>
    JSON.stringify({ value: await top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', 'IWebviewManagerServiceMain', method, ...args) }),
  method, args), method)).value;
  const pids = async () => Object.fromEntries(await Promise.all(['app', 'view', 'ui'].map(async key => {
    assert.equal(engine[key].id, p.engine[key].id); return [key, await service('getProcessId', engine[key].id)];
  })));
  result.pidsBefore = await pids(); assert.deepEqual(result.pidsBefore, p.pidsAfter); assert.equal(engine.nativeView.rows, 0);
  assert.equal(engine.logical.framework, 'glass-easel'); assert.equal(engine.nativeView.framework, 'glass-easel');
  const response = await service('sendDebuggerCommand', engine.app.id, 'Runtime.evaluate', {
    contextId: engine.context.id, returnByValue: true,
    expression: `(()=>{const a=__glassEaselAdapter__,e=a.getAppServiceEngine(),id=e.getCurrentPages().slice(-1)[0].__wxWebviewId__,
      page=a.getEnv().pages.get(id),ins=__inspectee__._inspectee,t=ins.adapters.DOM.tree;
      const describe=(value,names)=>Object.fromEntries(names.map(name=>{let owner=value,d;
        while(owner&&!(d=Object.getOwnPropertyDescriptor(owner,name)))owner=Object.getPrototypeOf(owner);
        return[name,{source:typeof value?.[name]==='function'?String(value[name]):null,
          own:owner===value,descriptor:d?{configurable:d.configurable,writable:d.writable,enumerable:d.enumerable}:null}]}));
      const keys=value=>{const out=new Set();for(let x=value;x&&x!==Object.prototype;x=Object.getPrototypeOf(x))
        for(const k of Object.getOwnPropertyNames(x))out.add(k);return [...out]};
      return{tree:describe(t,['emitCDPMessage','addEventListener','removeEventListener','deleteNode','removeNode','_reset','resetDocument','getDocument','requestIdForNode']),treeKeys:keys(t),
        viewer:describe(t.treeViewer,['getParent','isShadowRoot']),
        retention:{nodeId:t.nodeId,idNodeMapSize:t.idNodeMap?.size??null,
          idNodeMapType:Object.prototype.toString.call(t.idNodeMap),nodeIdMapType:Object.prototype.toString.call(t.nodeIdMap),nodeIdMapSize:t.nodeIdMap?.size??null,
          sentNodes:t.sentNodeIdSet.size,sentChildren:t.sentChildNodeIdSet.size,roots:t.roots.length},
        listeners:t._listeners.map(f=>String(f)),
        inspectee:describe(ins,['emitEvent','send','emit']),inspecteeKeys:keys(ins),
        dispatch:describe(ins,['triggerEvent','bindAdapter']),
        eventBus:describe(ins.eventBus,['trigger','on','onEvery']),eventBusKeys:keys(ins.eventBus),
        consumerSources:{every:ins.eventBus._allListeners.map(f=>String(f)),
          named:Object.fromEntries(Object.entries(ins.eventBus._eventMap).map(([k,v])=>[k,v.map(f=>String(f))]))},
        adapterBus:describe(ins.adapters.DOM._eventBus,['trigger','on','onEvery']),
        dom:describe(ins.adapters.DOM,['emitEvent','send','emit']),domKeys:keys(ins.adapters.DOM),
        page:describe(page,['_recvMessage']),
        state:{dom:ins.adapters.DOM.enabled,exparser:ins.adapters.Exparser.enabled,
          observation:t._enableObservation,mode:t.getMode()}}})()` });
  assert(!response.exceptionDetails, JSON.stringify(response.exceptionDetails)); result.capture = response.result.value;
  const view = await service('sendDebuggerCommand', engine.view.id, 'Runtime.evaluate', {
    returnByValue: true, expression: `(()=>{const v=globalThis.__inspectee__?._inspectee?.adapters?.DOM?.tree?.treeViewer;
      return {exists:!!v,methods:Object.fromEntries(['getParent','isShadowRoot'].map(k=>[k,typeof v?.[k]==='function'?String(v[k]):null]))}})()` });
  assert(!view.exceptionDetails, JSON.stringify(view.exceptionDetails)); result.viewViewer = view.result.value;
  for (const key of ['dom', 'exparser', 'observation']) assert.equal(result.capture.state[key], p.restored[key]);
  result.pidsAfter = await pids(); assert.deepEqual(result.pidsAfter, result.pidsBefore);
  await verifyHashes(root, result.inputs); await verifyHashes(p.project.project, p.project.projectHashes);
  result.artifacts = await hashFiles(run.results, ['capture.mjs']); result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
finally {
  mini?.disconnect(); await writeFile(path.join(run.results, 'capture.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ directory: run.results, state: result.state, error: result.error }));
}
