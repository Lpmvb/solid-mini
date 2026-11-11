import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { bounded } from './wechat-appservice.mjs';
import { readWeChatComponentEngine } from './shared/wechat-component-engine.mjs';
import { verifyWeChatBuild } from './shared/wechat-evidence.mjs';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const includeViewSources = process.argv.includes('--view-sources');
const root = process.cwd(), sources = process.argv.slice(2).filter(f => f !== '--view-sources').map(f => path.relative(root, path.resolve(f)));
assert.equal(sources.length, 3, 'Pass completed probe, business audit and successful runtime preload capture');
const [source, auditSource, preloadSource] = sources, run = runPaths(root, 'inspector-dispatch-context');
await reserveRun(run);
const result = { state: 'running', source, auditSource, preloadSource, includeViewSources,
  limits: 'Execution-context and descriptor reads on an audited restored empty scene. Temporary Debugger enable only after a current request proves it disabled; finally disable and dispose own event subscription. No breakpoints, profiler, business operation or navigation. Context separation alone does not attribute CPU cost.' };
let mini;
try {
  const script = 'benchmarks/capture-inspector-dispatch-context.mjs';
  result.inputs = await hashFiles(root, [...sources, script, 'benchmarks/wechat-appservice.mjs',
    'benchmarks/shared/wechat-component-engine.mjs', 'benchmarks/shared/wechat-evidence.mjs', 'benchmarks/shared/evidence.mjs']);
  await cp(script, path.join(run.results, 'capture.mjs'), { errorOnExist: true });
  const p = JSON.parse(await readFile(source)), audit = JSON.parse(await readFile(auditSource));
  const preload = JSON.parse(await readFile(preloadSource));
  assert.equal(p.state, 'complete'); assert.equal(p.restored.restored, true); assert.equal(p.checks.at(-1).id, 'clear');
  assert.equal(audit.state, 'complete'); assert.equal(audit.source, source); assert.equal(audit.replay.length, 42);
  assert.equal(preload.state, 'complete'); assert.equal(preload.source, source);
  assert.equal(preload.runtime.exactMemberEmbedded, true); assert.equal(preload.debuggerRestoredDisabled, true);
  await verifyHashes(root, audit.inputs); await verifyHashes(root, preload.inputs);
  await verifyHashes(root, p.project.buildInputs); await verifyHashes(p.project.project, p.project.projectHashes);
  const sourceScripts = [];
  if (includeViewSources) {
    await verifyHashes(path.dirname(source), p.profileArtifacts);
    const profile = JSON.parse(await readFile(path.join(path.dirname(source), 'cpu-5000-install-view.cpuprofile')));
    for (const suffix of ['/__dev__/documentstart.js', '/__dev__/jsdebug.js', '/__dev__/WAWebview.js?t=wechat&v=3.16.2']) {
      const matches = [...new Map(profile.nodes.filter(n => n.callFrame.url.endsWith(suffix))
        .map(n => [n.callFrame.scriptId, { scriptId: n.callFrame.scriptId, url: n.callFrame.url }])).values()];
      assert.equal(matches.length, 1); sourceScripts.push(matches[0]);
    }
  }
  mini = await bounded(automator.connect({ wsEndpoint: `ws://127.0.0.1:${p.port}` }), 'Connect audited empty context target');
  await verifyWeChatBuild(mini, p.project.buildId, bounded);
  const engine = result.engine = await readWeChatComponentEngine(mini, p.project.project, p.project.buildId);
  assert.equal(engine.nativeView.rows, 0);
  const service = async (method, ...args) => JSON.parse(await bounded(mini.evaluate(async (method, args) =>
    JSON.stringify({ value: await top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', 'IWebviewManagerServiceMain', method, ...args) }),
  method, args), method)).value;
  const pids = async () => {
    const values = {};
    for (const key of ['app', 'view', 'ui']) {
      assert.equal(engine[key].id, p.engine[key].id);
      values[key] = await service('getProcessId', engine[key].id);
    }
    return values;
  };
  const command = (method, params = {}) => service('sendDebuggerCommand', engine.view.id, method, params);
  result.pidsBefore = await pids(); assert.deepEqual(result.pidsBefore, p.pidsAfter);
  let disabledError;
  try { await command('Debugger.getScriptSource', { scriptId: preload.scriptId }); }
  catch (error) { disabledError = error.message; }
  assert.match(disabledError ?? '', /Debugger agent is not enabled/, 'Do not take ownership of a pre-enabled debugger');
  result.initialDebuggerDisabled = true;
  const observation = await service('sendDebuggerCommand', engine.ui.id, 'Runtime.evaluate', {
    awaitPromise: true, returnByValue: true, expression: `(async()=>{
      const b='/Applications/wechatwebdevtools.app/Contents/Resources/app.asar/js/';
      const get=require(b+'9eee66f818065fa6881814a83bcfe0cf.js').default;
      const s=get(require(b+'4e21599cebc2825cfb5c6be748ef7f74.js').IWebviewManagerServiceMain);
      const scripts=[],sources=[],errors=[],event=await s.onDynamicEvent(${engine.view.id},'debuggerMessage');
      const subscription=event(e=>{if(e.method==='Debugger.scriptParsed'&&
        (e.params.scriptId===${JSON.stringify(preload.scriptId)}||e.params.url==='ide:///extensions/inject/preload/electron/index.js')){
          if(scripts.length<8)scripts.push(e.params);else errors.push('matching script limit exceeded');}});
      let owned=false,restored=false,disposed=false;
      try{await s.sendDebuggerCommand(${engine.view.id},'Debugger.enable',{});owned=true;
        await new Promise(resolve=>setTimeout(resolve,100));
        for(const script of ${JSON.stringify(sourceScripts)})sources.push({...script,
          ...await s.sendDebuggerCommand(${engine.view.id},'Debugger.getScriptSource',{scriptId:script.scriptId})});}
      finally{try{if(owned){await s.sendDebuggerCommand(${engine.view.id},'Debugger.disable',{});restored=true;}}
        finally{await subscription.dispose();disposed=true;}}
      return{scripts,sources,errors,owned,restored,disposed};})()` });
  assert(!observation.exceptionDetails, JSON.stringify(observation.exceptionDetails));
  result.observation = observation.result.value;
  result.runtimeSources = [];
  for (const entry of result.observation.sources) {
    assert.equal(typeof entry.scriptSource, 'string');
    const bytes = Buffer.from(entry.scriptSource), file = path.join(run.generated, `script-${entry.scriptId}.js`);
    await writeFile(file, bytes, { flag: 'wx' });
    result.runtimeSources.push({ scriptId: entry.scriptId, url: entry.url, bytes: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex'), file: path.relative(root, file) });
  }
  delete result.observation.sources;
  assert.equal(result.observation.owned, true); assert.equal(result.observation.restored, true);
  assert.equal(result.observation.disposed, true); assert.deepEqual(result.observation.errors, []);
  assert.equal(result.observation.scripts.length, 1);
  const capturedScript = result.observation.scripts[0]; assert.equal(capturedScript.scriptId, preload.scriptId);
  const expression = `(()=>{
    const g=globalThis.__global__,m=g?.__messager__;
    const descriptor=(o,k)=>{const d=o&&Object.getOwnPropertyDescriptor(o,k);return d?{
      kind:'value'in d?typeof d.value:'accessor',configurable:d.configurable,enumerable:d.enumerable,
      writable:d.writable,source:typeof d.value==='function'?String(d.value):null}:null};
    return{processType:typeof process,contextIsolated:typeof process!=='undefined'?process.contextIsolated??null:null,
      globalDescriptor:descriptor(globalThis,'__global__'),messagerType:typeof m,
      messagerKeys:m?Object.keys(m):[],methods:Object.fromEntries(['setup','send','onMessage','setLogicReady'].map(k=>[k,descriptor(m,k)])),
      location:typeof location!=='undefined'?location.href:null,
      rows:typeof document!=='undefined'?document.querySelectorAll('.window-row').length:null};})()`;
  const evaluate = async extra => {
    const response = await command('Runtime.evaluate', { expression, returnByValue: true, ...extra });
    assert(!response.exceptionDetails, JSON.stringify(response.exceptionDetails)); return response.result.value;
  };
  result.defaultWorld = await evaluate({});
  result.preloadWorld = await evaluate({ contextId: capturedScript.executionContextId });
  assert.equal(result.defaultWorld.rows, 0); assert.equal(result.preloadWorld.rows, 0);
  result.pidsAfter = await pids(); assert.deepEqual(result.pidsAfter, result.pidsBefore);
  await verifyHashes(root, result.inputs); await verifyHashes(p.project.project, p.project.projectHashes);
  result.artifacts = await hashFiles(run.results, ['capture.mjs']); result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
finally {
  mini?.disconnect(); await writeFile(path.join(run.results, 'capture.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ directory: run.results, state: result.state,
    observation: result.observation, defaultWorld: result.defaultWorld, preloadWorld: result.preloadWorld, error: result.error }));
}
