import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { cp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { bounded } from './wechat-appservice.mjs';
import { readWeChatComponentEngine } from './shared/wechat-component-engine.mjs';
import { verifyWeChatBuild } from './shared/wechat-evidence.mjs';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

// This controller runs in the UI renderer, outside the briefly paused view.
async function microprobe(config) {
  const b = '/Applications/wechatwebdevtools.app/Contents/Resources/app.asar/js/';
  const get = require(b + '9eee66f818065fa6881814a83bcfe0cf.js').default;
  const s = get(require(b + '4e21599cebc2825cfb5c6be748ef7f74.js').IWebviewManagerServiceMain);
  const command = (method, params = {}) => s.sendDebuggerCommand(config.viewId, method, params);
  const checked = response => {
    if (response.exceptionDetails) throw new Error(JSON.stringify(response.exceptionDetails));
    return response.result;
  };
  const out = { errors: [], cleanup: {} };
  let owned = false, breakpoint, subscription, handle, callback, paused = false, resolvePause;
  const pausePromise = new Promise(resolve => { resolvePause = resolve; });
  const key = JSON.stringify(config.key), cmd = JSON.stringify(config.cmd);
  const evaluate = expression => command('Runtime.evaluate', { expression, returnByValue: true });
  try {
    const event = await s.onDynamicEvent(config.viewId, 'debuggerMessage');
    subscription = event(async event => {
      if (event.method !== 'Debugger.paused') return;
      paused = true;
      try {
        if (!event.params.hitBreakpoints?.includes(breakpoint)) throw new Error('Unowned debugger pause');
        out.pause = { reason: event.params.reason, location: event.params.callFrames[0].location,
          functionName: event.params.callFrames[0].functionName };
        const frame = event.params.callFrames[0].callFrameId;
        out.initial = checked(await command('Debugger.evaluateOnCallFrame', { callFrameId: frame,
          returnByValue: true, expression: `({cmd:e,exists:this._cmdListeners.has(e),size:this._cmdListeners.size,
            listeners:[...this._cmdListeners].map(([cmd,list])=>({cmd,count:list.length,sources:list.map(f=>String(f).slice(0,1000))}))})` })).value;
        handle = checked(await command('Debugger.evaluateOnCallFrame', { callFrameId: frame,
          expression: 'this', objectGroup: config.group })).objectId;
      } catch (error) { out.errors.push(String(error)); }
      finally {
        try { await command('Debugger.resume'); paused = false; }
        catch (error) { out.errors.push(String(error)); }
        resolvePause();
      }
    });
    await command('Debugger.enable'); owned = true;
    const bp = await command('Debugger.setBreakpoint', { location: config.location,
      condition: `e===${cmd}` });
    breakpoint = bp.breakpointId; out.breakpoint = bp;
    const registration = checked(await evaluate(`(()=>{
      if(Object.hasOwn(globalThis,${key}))throw new Error('Diagnostic key already exists');
      Object.defineProperty(globalThis,${key},{configurable:true,value:function(payload){return payload.items.length}});
      __global__.__messager__.onMessage(${cmd},globalThis[${key}]);return true;})()`));
    if (registration.value !== true) throw new Error('Registration failed');
    // The registration is synchronous, so it must have resumed before it returns.
    if (!out.pause) throw new Error('Expected registration pause was not observed');
    await pausePromise;
    if (out.errors.length || out.initial?.exists !== false || out.initial?.cmd !== config.cmd || !handle)
      throw new Error('Could not acquire a fresh diagnostic callback boundary');
    callback = checked(await command('Runtime.callFunctionOn', { objectId: handle, objectGroup: config.group,
      functionDeclaration: 'function(cmd){const list=this._cmdListeners.get(cmd);if(list?.length!==1)throw new Error("Expected one listener");return list[0]}',
      arguments: [{ value: config.cmd }] })).objectId;
    if (!callback) throw new Error('Callback object handle is missing');
    if (config.recover) {
      out.recovery = checked(await command('Runtime.callFunctionOn', { objectId: handle, returnByValue: true,
        functionDeclaration: `function(cmd){const list=this._cmdListeners.get(cmd);
          if(list?.length!==1||String(list[0])!=='function () { [native code] }')throw new Error('Owned recovery shape changed');
          this._cmdListeners.delete(cmd);return{removed:1,keyAbsent:!this._cmdListeners.has(cmd)}}`,
        arguments: [{ value: config.recover.cmd }] })).value;
    }
    await command('Debugger.removeBreakpoint', { breakpointId: breakpoint }); breakpoint = undefined;
    await command('Debugger.disable'); owned = false; out.cleanup.debuggerRestoredDisabled = true;
    await subscription.dispose(); subscription = undefined; out.cleanup.subscriptionDisposed = true;
    out.callback = checked(await command('Runtime.callFunctionOn', { objectId: callback, returnByValue: true,
      functionDeclaration: 'function(){return {type:typeof this,source:String(this)}}' })).value;
    out.measurement = checked(await command('Runtime.callFunctionOn', { objectId: callback, returnByValue: true,
      functionDeclaration: `function(){
        const bridge=this,local=function(payload){return payload.items.length},samples=[];
        let checks=0;
        for(const size of [0,1,100,1000,5000]){
          const payload={items:Array.from({length:size},(_,i)=>({id:i,value:'row-'+i,attr:{class:'window-row',x:i%7}}))};
          const jsonBytes=new TextEncoder().encode(JSON.stringify(payload)).length;
          for(const fn of [bridge,local])for(let i=0;i<2;i++){if(fn(payload)!==size)throw new Error('Warmup result mismatch');checks++;}
          for(let round=0;round<3;round++)for(const arm of ['bridge','local','local','bridge']){
            const fn=arm==='bridge'?bridge:local,start=performance.now();
            for(let i=0;i<8;i++){if(fn(payload)!==size)throw new Error('Callback result mismatch');checks++;}
            samples.push({size,jsonBytes,round,arm,calls:8,elapsedMs:performance.now()-start});
          }
        }
        return{samples,checks,localSource:String(local),payloadKind:'synthetic nested row objects; not SDK messages'};
      }` })).value;
  } catch (error) { out.errors.push(String(error)); }
  finally {
    if (paused) try { await command('Debugger.resume'); out.cleanup.resumed = true; }
    catch (error) { out.errors.push('resume: ' + String(error)); }
    if (breakpoint) try { await command('Debugger.removeBreakpoint', { breakpointId: breakpoint }); out.cleanup.breakpointRemoved = true; }
    catch (error) { out.errors.push('remove breakpoint: ' + String(error)); }
    if (owned) try { await command('Debugger.disable'); out.cleanup.debuggerRestoredDisabled = true; }
    catch (error) { out.errors.push('disable: ' + String(error)); }
    if (subscription) try { await subscription.dispose(); out.cleanup.subscriptionDisposed = true; }
    catch (error) { out.errors.push('subscription: ' + String(error)); }
    try {
      out.cleanup.mainWorld = checked(await evaluate(`(()=>{const f=globalThis[${key}];
        if(f){__global__.__messager__.offMessage(${cmd},f);delete globalThis[${key}];}
        return{keyAbsent:!Object.hasOwn(globalThis,${key}),rows:document.querySelectorAll('.window-row').length};})()`)).value;
    } catch (error) { out.errors.push('callback cleanup: ' + String(error)); }
    if (handle) try {
      out.cleanup.service = checked(await command('Runtime.callFunctionOn', { objectId: handle, returnByValue: true,
        functionDeclaration: `function(cmd,callback){const list=this._cmdListeners.get(cmd);
          if(!list||list.length>1||list.length===1&&list[0]!==callback)throw new Error('Diagnostic listener identity changed');
          const offMessageRetained=list.length===1;
          if(offMessageRetained)list.splice(list.indexOf(callback),1);
          this._cmdListeners.delete(cmd);
          return{offMessageRetained,keyAbsent:!this._cmdListeners.has(cmd),size:this._cmdListeners.size}}`,
        arguments: [{ value: config.cmd }, callback ? { objectId: callback } : { value: null }] })).value;
    } catch (error) { out.errors.push('service cleanup: ' + String(error)); }
    try { await command('Runtime.releaseObjectGroup', { objectGroup: config.group }); out.cleanup.handlesReleased = true; }
    catch (error) { out.errors.push('handle release: ' + String(error)); }
  }
  return out;
}

const root = process.cwd(), contextSource = path.relative(root, path.resolve(process.argv[2]));
const recoverySource = process.argv[3] ? path.relative(root, path.resolve(process.argv[3])) : null;
const context = JSON.parse(await readFile(contextSource));
const source = context.source, auditSource = context.auditSource, preloadSource = context.preloadSource;
const run = runPaths(root, 'inspector-context-bridge'); await reserveRun(run);
const result = { state: 'running', contextSource, source, auditSource, preloadSource,
  limits: 'Synthetic nested-object callback copy microbenchmark on an independently audited restored empty scene. One owned conditional onMessage breakpoint acquires only the new diagnostic callback. No business dispatch or existing listener modification. Debugger disabled before all measurements. Results do not attribute SDK message or business latency.' };
let mini;
try {
  const script = 'benchmarks/probe-inspector-context-bridge.mjs';
  result.inputs = await hashFiles(root, [contextSource, source, auditSource, preloadSource, ...(recoverySource ? [recoverySource] : []), script,
    'benchmarks/wechat-appservice.mjs', 'benchmarks/shared/wechat-component-engine.mjs',
    'benchmarks/shared/wechat-evidence.mjs', 'benchmarks/shared/evidence.mjs']);
  await cp(script, path.join(run.results, 'probe.mjs'), { errorOnExist: true });
  const p = JSON.parse(await readFile(source)), audit = JSON.parse(await readFile(auditSource));
  const preload = JSON.parse(await readFile(preloadSource));
  for (const record of [context, p, audit, preload]) assert.equal(record.state, 'complete');
  assert.equal(p.restored.restored, true); assert.equal(p.checks.at(-1).id, 'clear');
  assert.equal(audit.source, source); assert.equal(audit.replay.length, 42);
  assert.equal(context.observation.restored, true); assert.equal(preload.source, source);
  let recovery;
  if (recoverySource) {
    recovery = JSON.parse(await readFile(recoverySource));
    assert.equal(recovery.state, 'failed'); assert.equal(recovery.source, source);
    assert.equal(recovery.probe.initial.exists, false);
    assert.equal(recovery.probe.initial.cmd, recovery.config.cmd);
    assert.match(recovery.config.cmd, /^solid-mini-bridge-[0-9a-f-]{36}$/);
    assert.equal(recovery.probe.cleanup.debuggerRestoredDisabled, true);
    assert.equal(recovery.probe.cleanup.mainWorld.keyAbsent, true);
    assert.equal(recovery.probe.cleanup.mainWorld.rows, 0);
    assert.equal(recovery.probe.cleanup.handlesReleased, true);
    assert.equal(recovery.probe.cleanup.service, undefined);
    assert.equal(createHash('sha256').update(await readFile(path.join(path.dirname(recoverySource), 'probe.mjs'))).digest('hex'),
      recovery.inputs[script]);
    result.recoverySource = recoverySource;
  }
  await verifyHashes(root, context.inputs); await verifyHashes(root, audit.inputs);
  await verifyHashes(root, p.project.buildInputs); await verifyHashes(p.project.project, p.project.projectHashes);
  const code = await readFile(preload.runtime.sourceFile, 'utf8');
  assert.equal(createHash('sha256').update(code).digest('hex'), preload.runtime.sha256);
  const needle = 'onMessage(e,t){const n=this._cmdListeners.get(e)||[];';
  const offset = code.indexOf(needle); assert(offset > 0); assert.equal(code.indexOf(needle, offset + 1), -1);
  const lines = code.slice(0, offset + 'onMessage(e,t){'.length).split('\n');
  const location = { scriptId: preload.scriptId, lineNumber: lines.length - 1, columnNumber: lines.at(-1).length };
  mini = await bounded(automator.connect({ wsEndpoint: `ws://127.0.0.1:${p.port}` }), 'Connect audited bridge target');
  await verifyWeChatBuild(mini, p.project.buildId, bounded);
  const engine = result.engine = await readWeChatComponentEngine(mini, p.project.project, p.project.buildId);
  assert.equal(engine.nativeView.rows, 0);
  const service = async (method, ...args) => JSON.parse(await bounded(mini.evaluate(async (method, args) =>
    JSON.stringify({ value: await top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', 'IWebviewManagerServiceMain', method, ...args) }),
  method, args), method)).value;
  const pids = async () => {
    const values = {};
    for (const key of ['app', 'view', 'ui']) {
      assert.equal(engine[key].id, p.engine[key].id); values[key] = await service('getProcessId', engine[key].id);
    }
    return values;
  };
  result.pidsBefore = await pids(); assert.deepEqual(result.pidsBefore, p.pidsAfter);
  let disabledError;
  try { await service('sendDebuggerCommand', engine.view.id, 'Debugger.getScriptSource', { scriptId: preload.scriptId }); }
  catch (error) { disabledError = error.message; }
  assert.match(disabledError ?? '', /Debugger agent is not enabled/); result.initialDebuggerDisabled = true;
  const id = randomUUID(), config = { viewId: engine.view.id, location,
    key: '__solidMiniBridge_' + id, cmd: 'solid-mini-bridge-' + id, group: 'solid-mini-bridge-' + id };
  if (recovery) {
    assert.equal(recovery.config.viewId, engine.view.id); assert.deepEqual(recovery.pidsBefore, result.pidsBefore);
    config.recover = { cmd: recovery.config.cmd };
  }
  result.config = config;
  const response = await service('sendDebuggerCommand', engine.ui.id, 'Runtime.evaluate', {
    returnByValue: true, awaitPromise: true, expression: `(${microprobe})(${JSON.stringify(config)})` });
  assert(!response.exceptionDetails, JSON.stringify(response.exceptionDetails)); result.probe = response.result.value;
  assert.deepEqual(result.probe.errors, []);
  for (const key of ['debuggerRestoredDisabled', 'subscriptionDisposed', 'handlesReleased']) assert.equal(result.probe.cleanup[key], true);
  assert.equal(result.probe.cleanup.mainWorld.keyAbsent, true); assert.equal(result.probe.cleanup.mainWorld.rows, 0);
  assert.equal(result.probe.cleanup.service.keyAbsent, true);
  assert.equal(result.probe.cleanup.service.size, result.probe.initial.size - (recovery ? 1 : 0));
  if (recovery) {
    assert.deepEqual(result.probe.recovery, { removed: 1, keyAbsent: true });
    assert.equal(result.probe.cleanup.service.size, recovery.probe.initial.size);
  }
  assert.equal(result.probe.measurement.checks, 500); assert.equal(result.probe.measurement.samples.length, 60);
  result.summary = [0, 1, 100, 1000, 5000].map(size => {
    const values = result.probe.measurement.samples.filter(s => s.size === size);
    const med = arm => { const sorted = values.filter(s => s.arm === arm).map(s => s.elapsedMs / s.calls).sort((a,b) => a-b);
      return (sorted[2] + sorted[3]) / 2; };
    return { size, jsonBytes: values[0].jsonBytes, bridgeMedianMsPerCall: med('bridge'), localMedianMsPerCall: med('local') };
  });
  result.pidsAfter = await pids(); assert.deepEqual(result.pidsAfter, result.pidsBefore);
  let finalDisabledError;
  try { await service('sendDebuggerCommand', engine.view.id, 'Debugger.getScriptSource', { scriptId: preload.scriptId }); }
  catch (error) { finalDisabledError = error.message; }
  assert.match(finalDisabledError ?? '', /Debugger agent is not enabled/); result.finalDebuggerDisabled = true;
  await verifyHashes(root, result.inputs); await verifyHashes(p.project.project, p.project.projectHashes);
  result.artifacts = await hashFiles(run.results, ['probe.mjs']); result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
finally {
  mini?.disconnect(); await writeFile(path.join(run.results, 'probe.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ directory: run.results, state: result.state, summary: result.summary, probeErrors: result.probe?.errors, error: result.error }));
}
