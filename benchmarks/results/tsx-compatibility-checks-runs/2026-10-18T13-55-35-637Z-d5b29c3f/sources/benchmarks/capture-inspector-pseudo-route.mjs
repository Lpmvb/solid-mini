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
const [source, auditSource] = sources, run = runPaths(root, 'inspector-pseudo-route'); await reserveRun(run);
const result = { state: 'running', source, auditSource,
  limits: 'Read-only targeted runtime method-source capture on an independently audited empty restored scene. No profiler, debugger enable, inspector reset, wrapper, business operation or restart. Method source is static evidence of this runtime, not a measurement of calls or a deployed fix.' };
let mini;
try {
  result.inputs = await hashFiles(root, [...sources, 'benchmarks/capture-inspector-pseudo-route.mjs',
    'benchmarks/wechat-appservice.mjs', 'benchmarks/shared/wechat-component-engine.mjs',
    'benchmarks/shared/wechat-evidence.mjs', 'benchmarks/shared/evidence.mjs']);
  await cp('benchmarks/capture-inspector-pseudo-route.mjs', path.join(run.results, 'capture.mjs'), { errorOnExist: true });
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
  result.pids = {};
  for (const key of ['app', 'view', 'ui']) {
    assert.equal(engine[key].id, p.engine[key].id);
    result.pids[key] = await service('getProcessId', engine[key].id);
  }
  assert.deepEqual(result.pids, p.pidsAfter); assert.equal(engine.nativeView.rows, 0);
  assert.equal(engine.logical.framework, 'glass-easel'); assert.equal(engine.nativeView.framework, 'glass-easel');
  const response = await service('sendDebuggerCommand', engine.app.id, 'Runtime.evaluate', {
    contextId: engine.context.id, returnByValue: true,
    expression: `(()=>{const t=__inspectee__._inspectee.adapters.DOM.tree,v=t.treeViewer,n=t.roots[0],
      c=n?.getBackendContext?.(),e=n?.getBackendElement?.(),p=n?v.findBackendPatcher(n):null,h=e?.getChannel?.()??c?.channel;
      const methods=(value,names)=>Object.fromEntries(names.map(name=>[name,typeof value?.[name]==='function'?String(value[name]):null]));
      const keys=value=>{const out=new Set();for(let x=value;x&&x!==Object.prototype;x=Object.getPrototypeOf(x))
        for(const k of Object.getOwnPropertyNames(x))if(/pseudo|batch|channel|request|call|task|flush|nodeId|backend/i.test(k))out.add(k);return [...out]};
      return{tree:methods(t,['getPseudoElements','_getCDPNode']),
        viewer:methods(v,['getPseudoTypes','findBackendPatcher']),
        context:{keys:keys(c),methods:methods(c,['getPseudoTypes','getPseudoTypesBatch']),mode:c?.mode},
        element:{keys:keys(e),methods:methods(e,['getPseudoTypes'])},
        patcher:{keys:keys(p),methods:methods(p,['getPseudoTypes','getPseudoTypesBatch'])},
        channel:{keys:keys(h),methods:methods(h,keys(h)),ownKeys:Object.getOwnPropertyNames(h??{})},
        state:{dom:__inspectee__._inspectee.adapters.DOM.enabled,exparser:__inspectee__._inspectee.adapters.Exparser.enabled,
          observation:t._enableObservation,mode:t.getMode()}}})()` });
  assert(!response.exceptionDetails, JSON.stringify(response.exceptionDetails)); result.capture = response.result.value;
  const view = await service('sendDebuggerCommand', engine.view.id, 'Runtime.evaluate', {
    returnByValue: true, expression: `(()=>{const t=globalThis.__webViewSDK__?._shadowSyncTunnel;
      return{exists:!!t,keys:Object.getOwnPropertyNames(t??{}),sendSync:typeof t?.sendSync==='function'?String(t.sendSync):null,
        onRecv:typeof t?.onRecv==='function'?String(t.onRecv):null,
        descriptor:Object.getOwnPropertyDescriptor(t??{},'sendSync')?{...Object.fromEntries(['configurable','writable','enumerable'].map(k=>[k,Object.getOwnPropertyDescriptor(t,'sendSync')[k]]))}:null}})()` });
  assert(!view.exceptionDetails, JSON.stringify(view.exceptionDetails)); result.viewTunnel = view.result.value;
  for (const key of ['dom', 'exparser', 'observation']) assert.equal(result.capture.state[key], p.restored[key]);
  result.pidsAfter = {};
  for (const key of ['app', 'view', 'ui']) result.pidsAfter[key] = await service('getProcessId', engine[key].id);
  assert.deepEqual(result.pidsAfter, result.pids);
  await verifyHashes(root, result.inputs); await verifyHashes(p.project.project, p.project.projectHashes);
  result.artifacts = await hashFiles(run.results, ['capture.mjs']); result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
finally {
  mini?.disconnect(); await writeFile(path.join(run.results, 'capture.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ directory: run.results, state: result.state, error: result.error }));
}
