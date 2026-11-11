import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { bounded, navigate } from './wechat-appservice.mjs';
import { readWeChatComponentEngine } from './shared/wechat-component-engine.mjs';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), source = process.argv[2];
const prior = JSON.parse(await readFile(source));
assert.equal(prior.state, 'failed'); assert.equal(prior.checks.length, 0);
const run = runPaths(root, 'component-engine-selection'); await reserveRun(run);
const result = { state: 'running', source,
  scope: 'Reconnect the same failed candidate without rebuilding or relaunching. Observe the actual SDK engine-selection predicate once while navigating from the empty startup page. A debugger pause reads only whitelisted feature, permission and config fields, then resumes. No row workload, allocator patch, SDK setting write or performance sample.' };
const key = '__solidMiniEngineSelection';
let mini, relay, ui, app, breakpoint;
const save = () => writeFile(path.join(run.results, 'capture.json'), JSON.stringify(result, null, 2) + '\n');
let invoke;
try {
  result.inputs = await hashFiles(root, ['benchmarks/capture-wechat-engine-selection.mjs', source,
    'benchmarks/shared/wechat-component-engine.mjs', 'benchmarks/wechat-appservice.mjs']);
  await verifyHashes(prior.project.project, prior.project.projectHashes);
  mini = await bounded(automator.connect({ wsEndpoint: `ws://127.0.0.1:${prior.port}` }), 'Reconnect same engine candidate');
  relay = await bounded(automator.connect({ wsEndpoint: 'ws://127.0.0.1:9518' }), 'Connect diagnostic relay');
  invoke = (method, ...args) => bounded(relay.evaluate((method, args) =>
    top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', 'IWebviewManagerServiceMain', method, ...args), method, args), method);
  result.before = await readWeChatComponentEngine(mini, prior.project.project, prior.project.buildId);
  assert.equal(result.before.current.route, 'pages/startup/index');
  ({ ui, app } = result.before);
  const evaluate = async expression => {
    const r = await invoke('sendDebuggerCommand', ui.id, 'Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    assert(!r.exceptionDetails, JSON.stringify(r.exceptionDetails)); return r.result.value;
  };
  const scripts = await evaluate(`(async()=>{
    const key=${JSON.stringify(key)},b='/Applications/wechatwebdevtools.app/Contents/Resources/app.asar/js/';
    if(Object.hasOwn(globalThis,key))throw new Error('Diagnostic already exists');
    const get=require(b+'9eee66f818065fa6881814a83bcfe0cf.js').default;
    const s=get(require(b+'4e21599cebc2825cfb5c6be748ef7f74.js').IWebviewManagerServiceMain);
    const data={scripts:[],pauses:[],errors:[]},event=await s.onDynamicEvent(${app.id},'debuggerMessage');
    const sub=event(async event=>{
      if(event.method==='Debugger.scriptParsed'&&event.params.url.includes('WAServiceMainContext'))data.scripts.push(event.params);
      if(event.method==='Debugger.paused'){
        const p=event.params;
        try{
          const value=await s.sendDebuggerCommand(${app.id},'Debugger.evaluateOnCallFrame',{
            callFrameId:p.callFrames[0].callFrameId,returnByValue:true,
            expression:'({path:e.path,renderer:e.renderer,feature:t.features.glassEasel,environment:{CS:Ne.CS,FZ:Ne.FZ},versionGate:m2,experiment:g2,windowEnable:e.page?.window?.glassEaselWebview,permission:(0,Vt.Ju)("useGlassEaselWebview"),compatible:_.getEnv().isComponentGlassEaselCompatible(e.path)})'});
          data.pauses.push({reason:p.reason,location:p.callFrames[0].location,value});
        }catch(error){data.errors.push(String(error))}
        finally{await s.sendDebuggerCommand(${app.id},'Debugger.resume',{})}
      }
    });
    Object.defineProperty(globalThis,key,{configurable:true,value:{data,sub}});
    await s.sendDebuggerCommand(${app.id},'Debugger.disable',{});
    await s.sendDebuggerCommand(${app.id},'Debugger.enable',{});
    await new Promise(resolve=>setTimeout(resolve,150));return data.scripts;
  })()`);
  assert(scripts.length > 0, 'Discover the running main-context script');
  const candidates = [];
  for (const script of scripts) {
    const code = await invoke('sendDebuggerCommand', app.id, 'Debugger.getScriptSource', { scriptId: script.scriptId });
    if (code.scriptSource.includes('y2=e=>')) candidates.push({ script, code: code.scriptSource });
  }
  assert.equal(candidates.length, 1);
  const { script, code } = candidates[0];
  const offset = code.indexOf('if(_.getEnv().isInnerPage(e.path))', code.indexOf('y2=e=>'));
  assert(offset > 0);
  const prefix = code.slice(0, offset), lines = prefix.split('\n');
  result.runtime = { scriptId: script.scriptId, url: script.url,
    sha256: createHash('sha256').update(code).digest('hex'), bytes: Buffer.byteLength(code),
    offset, excerpt: code.slice(code.indexOf('y2=e=>'), code.indexOf('y2=e=>') + 1050) };
  const set = await invoke('sendDebuggerCommand', app.id, 'Debugger.setBreakpoint', {
    location: { scriptId: script.scriptId, lineNumber: lines.length - 1, columnNumber: lines.at(-1).length },
    condition: 'e.path === "pages/native-value-component/index"' });
  breakpoint = set.breakpointId; result.breakpoint = set; await save();
  await navigate(mini, '/pages/native-value-component/index');
  result.observation = await evaluate(`globalThis[${JSON.stringify(key)}].data`);
  assert.equal(result.observation.errors.length, 0); assert.equal(result.observation.pauses.length, 1);
  const observation = result.observation.pauses[0].value;
  assert(!observation.exceptionDetails, JSON.stringify(observation.exceptionDetails));
  result.selection = observation.result.value;
  result.after = await readWeChatComponentEngine(mini, prior.project.project, prior.project.buildId);
  assert.equal(result.after.current.route, 'pages/native-value-component/index');
  await verifyHashes(root, result.inputs); await verifyHashes(prior.project.project, prior.project.projectHashes);
  result.state = 'complete';
} catch (error) { result.state = 'failed'; result.error = error.stack; }
finally {
  if (invoke && app && breakpoint) try {
    await invoke('sendDebuggerCommand', app.id, 'Debugger.removeBreakpoint', { breakpointId: breakpoint });
    result.breakpointRemoved = true;
  } catch (error) { result.state = 'failed'; result.cleanupError = String(error); }
  if (invoke && ui) try {
    const r = await invoke('sendDebuggerCommand', ui.id, 'Runtime.evaluate', { returnByValue: true, awaitPromise: true,
      expression: `(async()=>{const k=${JSON.stringify(key)},d=globalThis[k];if(!d)return true;await d.sub.dispose();delete globalThis[k];return!Object.hasOwn(globalThis,k)})()` });
    assert.equal(r.result.value, true); result.subscriptionDisposed = true;
  } catch (error) { result.state = 'failed'; result.cleanupError = String(error); }
  mini?.disconnect(); relay?.disconnect(); await save();
  if (result.state === 'complete') completeRun(run); else failRun(run, new Error(result.error ?? result.cleanupError));
  console.log(JSON.stringify({ directory: run.results, state: result.state, selection: result.selection, engine: result.after?.logical, error: result.error }));
  if (result.state !== 'complete') process.exitCode = 1;
}
