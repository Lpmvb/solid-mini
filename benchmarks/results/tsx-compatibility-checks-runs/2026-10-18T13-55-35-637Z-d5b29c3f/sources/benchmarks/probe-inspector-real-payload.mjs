import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { cp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { acquireInspectorViewService } from './inspector-view-listeners.mjs';
import { bounded } from './wechat-appservice.mjs';
import { readWeChatComponentEngine } from './shared/wechat-component-engine.mjs';
import { verifyWeChatBuild } from './shared/wechat-evidence.mjs';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), sources = process.argv.slice(2).map(f => path.relative(root, path.resolve(f)));
assert.equal(sources.length, 4, 'Pass context capture, successful scene, business audit and listener audit');
const [contextSource, source, businessSource, listenerSource] = sources;
const run = runPaths(root, 'inspector-real-payload'); await reserveRun(run);
const result = { state: 'running', contextSource, source, businessSource, listenerSource,
  limits: 'One archived real SDK payload copied to a newly owned empty callback across the actual context bridge, compared with a local empty callback in ABBA order. No existing listener or business dispatch is invoked. Callback is unregistered by exact reference before measurement, retained only by an owned CDP handle. Copy plus proxy-call cost is not consumer work, original CPU attribution, stable performance or a deployed fix. Zero times are below timer resolution.' };
const json = async f => JSON.parse(await readFile(f));
let mini;
try {
  const c = await json(contextSource), p = await json(source), b = await json(businessSource), a = await json(listenerSource);
  for (const item of [c, p, b, a]) assert.equal(item.state, 'complete');
  assert.equal(p.viewListenerSource, contextSource); assert.equal(b.source, source); assert.equal(a.source, source);
  assert.equal(a.businessSource, businessSource); assert.equal(a.payloads.length, 1);
  assert.equal(p.restored.restored, true); assert.equal(p.viewListenerRestored.restored, true);
  assert.equal(p.viewListenerHandlesReleased, true); assert.equal(p.checks.at(-1).id, 'clear');
  assert.deepEqual(p.exceptions, []); assert.deepEqual(p.recoveries, []);
  await verifyHashes(root, b.inputs); await verifyHashes(root, a.inputs);
  await verifyHashes(path.dirname(listenerSource), a.artifacts);
  await verifyHashes(path.join(path.dirname(source), 'sources'), p.inputs);
  const preload = await json(c.preloadSource), code = await readFile(preload.runtime.sourceFile, 'utf8');
  assert.equal(createHash('sha256').update(code).digest('hex'), preload.runtime.sha256);
  const payloadEntry = a.payloads[0], payloadFile = path.join(path.dirname(listenerSource), payloadEntry.file);
  const payloadText = await readFile(payloadFile, 'utf8'), payload = JSON.parse(payloadText);
  assert.equal(createHash('sha256').update(payloadText).digest('hex'), payloadEntry.sha256);
  assert.equal(Buffer.byteLength(payloadText), payloadEntry.bytes);
  result.payload = { ...payloadEntry, sourceFile: payloadFile };
  const script = 'benchmarks/probe-inspector-real-payload.mjs';
  result.inputs = await hashFiles(root, [...sources, payloadFile, c.preloadSource, preload.runtime.sourceFile,
    script, 'benchmarks/inspector-view-listeners.mjs', 'benchmarks/wechat-appservice.mjs',
    'benchmarks/shared/wechat-component-engine.mjs', 'benchmarks/shared/wechat-evidence.mjs', 'benchmarks/shared/evidence.mjs']);
  await cp(script, path.join(run.results, 'probe.mjs'), { errorOnExist: true });
  await cp('benchmarks/inspector-view-listeners.mjs', path.join(run.results, 'listeners.mjs'), { errorOnExist: true });
  await verifyHashes(root, p.project.buildInputs); await verifyHashes(p.project.project, p.project.projectHashes);
  mini = await bounded(automator.connect({ wsEndpoint: `ws://127.0.0.1:${p.port}` }), 'Connect restored real-payload scene');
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
  assert.deepEqual(result.pidsBefore, c.pidsAfter);
  const needle = 'onMessage(e,t){const n=this._cmdListeners.get(e)||[];', offset = code.indexOf(needle);
  assert(offset > 0); assert.equal(code.indexOf(needle, offset + 1), -1);
  const lines = code.slice(0, offset + 'onMessage(e,t){'.length).split('\n'), id = randomUUID();
  const config = { viewId: engine.view.id, key: '__solidMiniRealPayload_' + id, cmd: 'solid-mini-real-payload-' + id,
    group: 'solid-mini-real-payload-' + id, source: code, retainCallback: true,
    location: { scriptId: preload.scriptId, lineNumber: lines.length - 1, columnNumber: lines.at(-1).length } };
  result.config = { ...config, source: undefined };
  const command = (method, params) => service('sendDebuggerCommand', engine.view.id, method, params);
  const response = await service('sendDebuggerCommand', engine.ui.id, 'Runtime.evaluate', {
    returnByValue: true, awaitPromise: true, expression: `(${acquireInspectorViewService})(${JSON.stringify(config)})` });
  assert(!response.exceptionDetails, JSON.stringify(response.exceptionDetails));
  const acquired = result.acquisition = response.result.value;
  assert.deepEqual(acquired.errors, []); assert.equal(acquired.sourceMatched, true);
  assert.equal(acquired.initialDebuggerDisabled, true);
  for (const key of ['breakpointRemoved', 'debuggerRestoredDisabled', 'subscriptionDisposed']) assert.equal(acquired.cleanup[key], true);
  assert.equal(acquired.cleanup.page.rows, 0); assert.equal(acquired.cleanup.page.keyAbsent, true);
  assert.equal(acquired.cleanup.service.keyAbsent, true); assert.equal(acquired.cleanup.service.size, acquired.initial.size);
  assert(acquired.callback);
  await writeFile(path.join(run.results, 'probe.json'), JSON.stringify(result, null, 2) + '\n');
  const measured = await command('Runtime.callFunctionOn', { objectId: acquired.callback, returnByValue: true,
    arguments: [{ value: payload }], functionDeclaration: `function(payload){
      const bridge=this,local=function(){},samples=[];let checks=0;
      for(const fn of [bridge,local])for(let i=0;i<2;i++){if(fn(payload)!==undefined)throw Error('Warmup result');checks++;}
      for(let round=0;round<3;round++)for(const arm of ['bridge','local','local','bridge']){
        const fn=arm==='bridge'?bridge:local,start=performance.now();
        for(let i=0;i<2;i++){if(fn(payload)!==undefined)throw Error('Callback result');checks++;}
        samples.push({round,arm,calls:2,elapsedMs:performance.now()-start});
      }
      return{checks,samples,callbackSource:String(bridge),localSource:String(local),command:payload.command,
        jsonBytes:new TextEncoder().encode(JSON.stringify(payload)).length};
    }` });
  assert(!measured.exceptionDetails, JSON.stringify(measured.exceptionDetails)); result.measurement = measured.result.value;
  assert.equal(result.measurement.checks, 28); assert.equal(result.measurement.jsonBytes, payloadEntry.bytes);
  assert.equal(result.measurement.command, payloadEntry.command);
  result.summary = Object.fromEntries(['bridge', 'local'].map(arm => {
    const times = result.measurement.samples.filter(s => s.arm === arm).map(s => s.elapsedMs / s.calls).sort((a,b) => a-b);
    assert.equal(times.length, 6); return [arm + 'MedianMsPerCall', (times[2] + times[3]) / 2];
  }));
  const after = await command('Runtime.callFunctionOn', { objectId: acquired.handle, returnByValue: true,
    arguments: [{ value: config.cmd }], functionDeclaration: 'function(cmd){return{absent:!this._cmdListeners.has(cmd),size:this._cmdListeners.size}}' });
  assert(!after.exceptionDetails, JSON.stringify(after.exceptionDetails)); result.serviceAfter = after.result.value;
  assert.equal(result.serviceAfter.absent, true); assert.equal(result.serviceAfter.size, acquired.initial.size);
  await command('Runtime.releaseObjectGroup', { objectGroup: config.group }); result.handlesReleased = true;
  let disabledError;
  try { await command('Debugger.getScriptSource', { scriptId: preload.scriptId }); }
  catch (error) { disabledError = error.message; }
  assert.match(disabledError ?? '', /Debugger agent is not enabled/); result.finalDebuggerDisabled = true;
  const final = await command('Runtime.evaluate', { expression: "document.querySelectorAll('.window-row').length", returnByValue: true });
  assert(!final.exceptionDetails); result.finalRows = final.result.value; assert.equal(result.finalRows, 0);
  result.pidsAfter = await pids(); assert.deepEqual(result.pidsAfter, result.pidsBefore);
  await verifyHashes(root, result.inputs); await verifyHashes(p.project.project, p.project.projectHashes);
  result.artifacts = await hashFiles(run.results, ['probe.mjs', 'listeners.mjs']); result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
finally {
  mini?.disconnect(); await writeFile(path.join(run.results, 'probe.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ directory: run.results, state: result.state, summary: result.summary, error: result.error }));
}
