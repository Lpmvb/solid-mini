import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { bounded, navigate } from './wechat-appservice.mjs';
import { readWeChatComponentEngine } from './shared/wechat-component-engine.mjs';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), source = process.argv[2];
assert(source, 'Pass the preserved engine-selection capture');
const prior = JSON.parse(await readFile(source));
assert.equal(prior.state, 'complete');
const candidate = JSON.parse(await readFile(prior.source));
const run = runPaths(root, 'wechat-route-input');
await reserveRun(run);
const key = '__solidMiniRouteInput';
const result = { state: 'running', source,
  scope: 'Observe one navigation between empty pages in the same sealed engine candidate. Read whitelisted route/config fields and call-frame locations at the actual SDK ingress; earlier navigator prototypes were not on this path. The observer runs in an independent healthy UI so target pauses cannot suspend it. No allocator or message patch, row operation, rebuild, relaunch or performance sample.' };
let mini, relay, invoke, ui, app, observer;
const breaks = [], objects = [];
const save = () => writeFile(path.join(run.results, 'capture.json'), JSON.stringify(result, null, 2) + '\n');
try {
  result.inputs = await hashFiles(root, ['benchmarks/capture-wechat-route-input.mjs', source, prior.source,
    'benchmarks/shared/wechat-component-engine.mjs', 'benchmarks/wechat-appservice.mjs']);
  await verifyHashes(candidate.project.project, candidate.project.projectHashes);
  mini = await bounded(automator.connect({ wsEndpoint: `ws://127.0.0.1:${candidate.port}` }), 'Connect same empty candidate');
  relay = await bounded(automator.connect({ wsEndpoint: 'ws://127.0.0.1:9518' }), 'Connect diagnostic relay');
  invoke = (method, ...args) => bounded(relay.evaluate((method, args) =>
    top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', 'IWebviewManagerServiceMain', method, ...args), method, args), method);
  result.before = await readWeChatComponentEngine(mini, candidate.project.project, candidate.project.buildId);
  assert.equal(result.before.current.route, 'pages/native-value-component/index');
  assert.equal(result.before.nativeView.rows, 0);
  ({ ui, app } = result.before);
  const snapshot = await bounded(relay.evaluate(() => top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', 'IProxyService', 'getWebContentsSnapshot')), 'Find independent observer');
  observer = snapshot.find(s => s.id === 793);
  assert(observer?.url.startsWith('file:') && observer.id !== ui.id, 'Use the preserved independent relay UI');
  result.observer = observer;
  await invoke('attachDebugger', observer.id);
  const evaluate = async expression => {
    const r = await invoke('sendDebuggerCommand', observer.id, 'Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    assert(!r.exceptionDetails, JSON.stringify(r.exceptionDetails)); return r.result.value;
  };
  result.discovery = await evaluate(`(async()=>{
    const key=${JSON.stringify(key)},b='/Applications/wechatwebdevtools.app/Contents/Resources/app.asar/js/';
    if(Object.hasOwn(globalThis,key))throw new Error('Diagnostic exists');
    const get=require(b+'9eee66f818065fa6881814a83bcfe0cf.js').default;
    const s=get(require(b+'4e21599cebc2825cfb5c6be748ef7f74.js').IWebviewManagerServiceMain);
    const data={scripts:[],pauses:[],errors:[]},subscriptions=[];
    const expressions={
      forward:'({eventName:e.eventName,path:e.data.path,openType:e.data.openType,keys:Object.keys(e.data),hasPage:e.data.page!==undefined,pageKeys:Object.keys(e.data.page??{}),windowKeys:Object.keys(e.data.page?.window??{}),windowEnable:e.data.page?.window?.glassEaselWebview})',
      ingress:'({path:e.path,openType:e.openType,keys:Object.keys(e),hasPage:e.page!==undefined,pageKeys:Object.keys(e.page??{}),windowKeys:Object.keys(e.page?.window??{}),windowEnable:e.page?.window?.glassEaselWebview,topEnable:e.page?.glassEaselWebview,componentFramework:e.page?.componentFramework,globalWindowEnable:j.Ay.global?.window?.glassEaselWebview,configPageWindowEnable:j.Ay.page?.[e.path]?.window?.glassEaselWebview})'
    },labels={};
    Object.defineProperty(globalThis,key,{configurable:true,value:{data,subscriptions,labels}});
    for(const id of [${ui.id},${app.id}]){
      const event=await s.onDynamicEvent(id,'debuggerMessage');
      subscriptions.push(event(async event=>{
        if(event.method==='Debugger.scriptParsed'&&event.params.url.includes('WAServiceMainContext'))data.scripts.push({id,...event.params});
        if(event.method==='Debugger.paused'){
          const p=event.params,label=p.hitBreakpoints?.map(k=>labels[k]).find(Boolean);
          try{
            if(label){const value=await s.sendDebuggerCommand(id,'Debugger.evaluateOnCallFrame',{
              callFrameId:p.callFrames[0].callFrameId,returnByValue:true,expression:expressions[label]});
              data.pauses.push({id,label,location:p.callFrames[0].location,functionName:p.callFrames[0].functionName,stack:p.callFrames.map(f=>({functionName:f.functionName,location:f.location,url:f.url})),value});}
          }catch(error){data.errors.push(String(error))}
          finally{await s.sendDebuggerCommand(id,'Debugger.resume',{})}
        }
      }));
      await s.sendDebuggerCommand(id,'Debugger.disable',{});await s.sendDebuggerCommand(id,'Debugger.enable',{});
    }
    await new Promise(resolve=>setTimeout(resolve,100));return data.scripts;
  })()`);
  const fn = await invoke('sendDebuggerCommand', ui.id, 'Runtime.evaluate', {
    expression: "require('/Applications/wechatwebdevtools.app/Contents/Resources/app.asar/js/1937e0edf781751b1fccd64dae7e6984.js').AppserviceMessager.prototype.triggerOnEvent" });
  assert(!fn.exceptionDetails, JSON.stringify(fn.exceptionDetails));
  assert.equal(fn.result.type, 'function'); objects.push({ id: ui.id, objectId: fn.result.objectId });
  result.forwardMethod = fn.result.description;
  const forwardBp = await invoke('sendDebuggerCommand', ui.id, 'Debugger.setBreakpointOnFunctionCall', {
    objectId: fn.result.objectId, condition: 'e.eventName === "onAppRoute"' });
  breaks.push({ id: ui.id, breakpointId: forwardBp.breakpointId });
  await evaluate(`globalThis[${JSON.stringify(key)}].labels[${JSON.stringify(forwardBp.breakpointId)}]='forward'`);
  const scripts = result.discovery.filter(s => s.id === app.id);
  assert.equal(scripts.length, 1);
  const script = await invoke('sendDebuggerCommand', app.id, 'Debugger.getScriptSource', { scriptId: scripts[0].scriptId });
  const code = script.scriptSource;
  assert.equal(createHash('sha256').update(code).digest('hex'), prior.runtime.sha256);
  const offset = code.indexOf('e.__ts__=Date.now()', code.indexOf('y2=e=>'));
  assert(offset > 0);
  const lines = code.slice(0, offset).split('\n');
  result.ingress = { scriptId: scripts[0].scriptId, sha256: prior.runtime.sha256,
    offset, excerpt: code.slice(offset - 90, offset + 450) };
  const bp = await invoke('sendDebuggerCommand', app.id, 'Debugger.setBreakpoint', {
    location: { scriptId: scripts[0].scriptId, lineNumber: lines.length - 1, columnNumber: lines.at(-1).length },
    condition: 'e.path.includes("native-value-component/index")' });
  breaks.push({ id: app.id, breakpointId: bp.breakpointId });
  await evaluate(`globalThis[${JSON.stringify(key)}].labels[${JSON.stringify(bp.breakpointId)}]='ingress'`);
  await save();
  await navigate(mini, '/pages/native-value-component/index');
  result.observation = await evaluate(`globalThis[${JSON.stringify(key)}].data`);
  assert.equal(result.observation.errors.length, 0);
  for (const label of ['forward', 'ingress']) {
    const pauses = result.observation.pauses.filter(p => p.label === label);
    assert.equal(pauses.length, 1, `Observe one actual ${label} call`);
    assert(!pauses[0].value.exceptionDetails, JSON.stringify(pauses[0].value.exceptionDetails));
  }
  result.frames = [];
  for (const pause of result.observation.pauses) for (const frame of pause.stack) {
    if (result.frames.some(f => f.targetId === pause.id && f.scriptId === frame.location.scriptId)) continue;
    const r = await invoke('sendDebuggerCommand', pause.id, 'Debugger.getScriptSource', { scriptId: frame.location.scriptId });
    const code = r.scriptSource;
    const lines = code.split('\n');
    const offset = lines.slice(0, frame.location.lineNumber).reduce((n, s) => n + s.length + 1, 0) + frame.location.columnNumber;
    result.frames.push({ targetId: pause.id, scriptId: frame.location.scriptId, url: frame.url, location: frame.location,
      sha256: createHash('sha256').update(code).digest('hex'), bytes: Buffer.byteLength(code),
      excerpt: code.slice(Math.max(0, offset - 200), offset + 400) });
  }
  result.after = await readWeChatComponentEngine(mini, candidate.project.project, candidate.project.buildId);
  assert.equal(result.after.nativeView.rows, 0);
  await verifyHashes(root, result.inputs);
  await verifyHashes(candidate.project.project, candidate.project.projectHashes);
  result.state = 'complete';
} catch (error) { result.state = 'failed'; result.error = error.stack; }
finally {
  result.cleanup = { breakpoints: 0, objects: 0, subscriptions: false };
  for (const b of breaks) try {
    await invoke('sendDebuggerCommand', b.id, 'Debugger.removeBreakpoint', { breakpointId: b.breakpointId });
    result.cleanup.breakpoints++;
  } catch (error) { result.state = 'failed'; result.cleanupError = String(error); }
  for (const o of objects) try {
    await invoke('sendDebuggerCommand', o.id, 'Runtime.releaseObject', { objectId: o.objectId });
    result.cleanup.objects++;
  } catch (error) { result.state = 'failed'; result.cleanupError = String(error); }
  if (invoke && observer) try {
    const r = await invoke('sendDebuggerCommand', observer.id, 'Runtime.evaluate', { returnByValue: true, awaitPromise: true,
      expression: `(async()=>{const k=${JSON.stringify(key)},d=globalThis[k];if(d)for(const s of d.subscriptions)await s.dispose();delete globalThis[k];return!Object.hasOwn(globalThis,k)})()` });
    assert.equal(r.result.value, true); result.cleanup.subscriptions = true;
  } catch (error) { result.state = 'failed'; result.cleanupError = String(error); }
  mini?.disconnect(); relay?.disconnect(); await save();
  if (result.state === 'complete') completeRun(run); else failRun(run, new Error(result.error ?? result.cleanupError));
  console.log(JSON.stringify({ directory: run.results, state: result.state, pauses: result.observation?.pauses, cleanup: result.cleanup, error: result.error }));
  if (result.state !== 'complete') process.exitCode = 1;
}
