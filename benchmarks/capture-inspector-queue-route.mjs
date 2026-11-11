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
const [source, auditSource] = sources, run = runPaths(root, 'inspector-queue-route'); await reserveRun(run);
const result = { state: 'running', source, auditSource,
  limits: 'Read-only render-method source and descriptor capture on an audited restored empty scene. No wrapper, business operation, inspector reset, profiler, restart or debugging flag change. Method text does not establish timing or call frequency.' };
let mini;
try {
  result.inputs = await hashFiles(root, [...sources, 'benchmarks/capture-inspector-queue-route.mjs',
    'benchmarks/wechat-appservice.mjs', 'benchmarks/shared/wechat-component-engine.mjs',
    'benchmarks/shared/wechat-evidence.mjs', 'benchmarks/shared/evidence.mjs']);
  await cp('benchmarks/capture-inspector-queue-route.mjs', path.join(run.results, 'capture.mjs'), { errorOnExist: true });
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
      page=a.getEnv().pages.get(id),queue=page._messageQueue;
      const describe=(value,names)=>Object.fromEntries(names.map(name=>{let owner=value,d;
        while(owner&&!(d=Object.getOwnPropertyDescriptor(owner,name)))owner=Object.getPrototypeOf(owner);
        return[name,{source:typeof value?.[name]==='function'?String(value[name]):null,
          own:owner===value,descriptor:d?{configurable:d.configurable,writable:d.writable,enumerable:d.enumerable}:null}]}));
      const t=__inspectee__._inspectee.adapters.DOM.tree;
      return{page:describe(page,['_sendMessage','_recvMessage','render','flush','sendMessage']),
        queue:{isArray:Array.isArray(queue),length:queue?.length,keys:Object.getOwnPropertyNames(queue??{}),
          methods:describe(queue,['push','splice'])},
        pageMethods:Object.getOwnPropertyNames(Object.getPrototypeOf(page)).filter(k=>typeof page[k]==='function'),
        state:{dom:__inspectee__._inspectee.adapters.DOM.enabled,exparser:__inspectee__._inspectee.adapters.Exparser.enabled,
          observation:t._enableObservation,mode:t.getMode()}}})()` });
  assert(!response.exceptionDetails, JSON.stringify(response.exceptionDetails)); result.capture = response.result.value;
  for (const key of ['dom', 'exparser', 'observation']) assert.equal(result.capture.state[key], p.restored[key]);
  result.pidsAfter = await pids(); assert.deepEqual(result.pidsAfter, result.pidsBefore);
  await verifyHashes(root, result.inputs); await verifyHashes(p.project.project, p.project.projectHashes);
  result.artifacts = await hashFiles(run.results, ['capture.mjs']); result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
finally {
  mini?.disconnect(); await writeFile(path.join(run.results, 'capture.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ directory: run.results, state: result.state, error: result.error }));
}
