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
const [source, auditSource] = sources, run = runPaths(root, 'inspector-view-queue'); await reserveRun(run);
const result = { state: 'running', source, auditSource,
  limits: 'Read-only view dispatch/render method sources and descriptors on an audited restored empty scene. No wrappers, listener registration, profiler, business operation, restart or inspector flag change. Function names/text do not establish runtime timing or causality.' };
let mini;
try {
  result.inputs = await hashFiles(root, [...sources, 'benchmarks/capture-inspector-view-queue.mjs',
    'benchmarks/wechat-appservice.mjs', 'benchmarks/shared/wechat-component-engine.mjs',
    'benchmarks/shared/wechat-evidence.mjs', 'benchmarks/shared/evidence.mjs']);
  await cp('benchmarks/capture-inspector-view-queue.mjs', path.join(run.results, 'capture.mjs'), { errorOnExist: true });
  const p = JSON.parse(await readFile(source)), audit = JSON.parse(await readFile(auditSource));
  assert.equal(p.state, 'complete'); assert.equal(p.restored.restored, true); assert.equal(p.checks.at(-1).id, 'clear');
  assert.equal(audit.state, 'complete'); assert.equal(audit.source, source); assert.equal(audit.replay.length, 42);
  await verifyHashes(root, audit.inputs); await verifyHashes(root, p.project.buildInputs);
  await verifyHashes(p.project.project, p.project.projectHashes);
  mini = await bounded(automator.connect({ wsEndpoint: `ws://127.0.0.1:${p.port}` }), 'Connect audited empty scene');
  await verifyWeChatBuild(mini, p.project.buildId, bounded);
  const engine = result.engine = await readWeChatComponentEngine(mini, p.project.project, p.project.buildId);
  assert.equal(engine.nativeView.rows, 0);
  const service = async (method, ...args) => JSON.parse(await bounded(mini.evaluate(async (method, args) =>
    JSON.stringify({ value: await top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', 'IWebviewManagerServiceMain', method, ...args) }),
  method, args), method)).value;
  const pids = async () => {
    const out = {}; for (const key of ['app', 'view', 'ui']) { assert.equal(engine[key].id, p.engine[key].id); out[key] = await service('getProcessId', engine[key].id); }
    return out;
  };
  result.pidsBefore = await pids(); assert.deepEqual(result.pidsBefore, p.pidsAfter);
  const response = await service('sendDebuggerCommand', engine.view.id, 'Runtime.evaluate', {
    returnByValue: true, expression: `(()=>{const describe=(object,name)=>{let owner=object,d;
      while(owner&&!(d=Object.getOwnPropertyDescriptor(owner,name)))owner=Object.getPrototypeOf(owner);
      return{source:typeof object?.[name]==='function'?String(object[name]):null,own:owner===object,
        descriptor:d?{configurable:d.configurable,writable:d.writable,enumerable:d.enumerable}:null}};
      const env=__glassEaselAdapter__.getEnv(),pipeline=globalThis.__webviewEngine__?.pipeline;
      const keys=object=>Object.getOwnPropertyNames(object??{});
      const methods=object=>Object.fromEntries(keys(object).filter(k=>typeof Object.getOwnPropertyDescriptor(object,k)?.value==='function').map(k=>[k,describe(object,k)]));
      return{envKeys:keys(env),envMethods:methods(env),envPrototypeMethods:methods(Object.getPrototypeOf(env)),
        backendKeys:keys(env.domBackend),backendRender:describe(env.domBackend,'render'),
        pipelineKeys:keys(pipeline),pipelineMethods:methods(pipeline),pipelinePrototypeMethods:methods(pipeline&&Object.getPrototypeOf(pipeline)),
        getEnv:describe(__glassEaselAdapter__,'getEnv')}})()` });
  assert(!response.exceptionDetails, JSON.stringify(response.exceptionDetails)); result.capture = response.result.value;
  result.pidsAfter = await pids(); assert.deepEqual(result.pidsAfter, result.pidsBefore);
  await verifyHashes(root, result.inputs); await verifyHashes(p.project.project, p.project.projectHashes);
  result.artifacts = await hashFiles(run.results, ['capture.mjs']); result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
finally {
  mini?.disconnect(); await writeFile(path.join(run.results, 'capture.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ directory: run.results, state: result.state, error: result.error }));
}
