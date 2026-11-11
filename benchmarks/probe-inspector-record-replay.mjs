import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { buildInspectorRecordReplayProject } from './build-inspector-record-replay.mjs';
import { installInspectorRecordMessages, installInspectorRecordWitness } from './inspector-record-witness.mjs';
import { acquireInspectorViewService } from './inspector-view-listeners.mjs';
import { bounded, navigate } from './wechat-appservice.mjs';
import { openWeChatProject, runWeChatCli } from './shared/wechat-launch.mjs';
import { requireWeChatCliSuccess } from './shared/wechat-cli-control.mjs';
import { prepareWeChatProject, verifyWeChatBuild } from './shared/wechat-evidence.mjs';
import { readWeChatComponentEngine } from './shared/wechat-component-engine.mjs';
import { assertInspectorRecordData } from './shared/inspector-record-data.mjs';
import { assertInspectorRecordCommandBudget, assertInspectorRecordJobs, assertInspectorRecordedInput, dispatchInspectorRecordSeed } from './shared/inspector-record-input.mjs';
import { prepareInspectorInputSDKCandidate } from './experimental/inspector-record-input-sdk.mjs';
import { bindInspectorInputCandidate } from './experimental/inspector-input-binding.mjs';
import { bindInspectorRecordRoute, auditInspectorRecordRoute } from './inspector-record-route.mjs';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), port = Number(process.argv[2]);
assert(Number.isInteger(port) && port > 0 && port < 65536);
const routeSource = path.relative(root, path.resolve(process.argv[3]));
assert(process.argv.slice(4).every(flag => ['--input-candidate', '--bounded-route'].includes(flag)));
const useInputCandidate = process.argv.includes('--input-candidate');
const boundedRoute = process.argv.includes('--bounded-route');
assert(!boundedRoute || useInputCandidate, 'Route composition requires the single-input candidate');
const run = runPaths(root, 'inspector-record-replay'); await reserveRun(run);
const result = { state: 'running', port, routeSource, boundedRoute, steps: [], exceptions: [],
  limits: 'Installed SDK recording and explicit useExparserEvent replay of programmatically dispatched tap/input on an owned native WXML fixture. Native handlers, setData callbacks and DOM are checked. Not physical input, default touch replay, full IDE lifecycle, cross-page, routed comparison, public Solid integration, performance or default enablement.' };
const save = () => writeFile(path.join(run.results, 'probe.json'), JSON.stringify(result, null, 2) + '\n');
let mini, engine, routeControl;
const checked = r => { assert(!r.exceptionDetails, JSON.stringify(r.exceptionDetails)); return r.result; };
const service = async (method, ...args) => JSON.parse(await bounded(mini.evaluate(async (method, args) =>
  JSON.stringify({ value: await top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', 'IWebviewManagerServiceMain', method, ...args) }), method, args), method)).value;
const command = (id, method, params = {}) => service('sendDebuggerCommand', id, method, params);
const view = async expression => checked(await command(engine.view.id, 'Runtime.evaluate', {
  expression, returnByValue: true, awaitPromise: true })).value;
const ui = async expression => checked(await command(engine.ui.id, 'Runtime.evaluate', {
  expression, returnByValue: true, awaitPromise: true })).value;
const pids = async () => Object.fromEntries(await Promise.all(['app', 'view', 'ui'].map(async key =>
  [key, await service('getProcessId', engine[key].id)])));
const sha = s => createHash('sha256').update(s).digest('hex');
const owner = '__solidMiniRecord_' + randomUUID().replaceAll('-', '');
const inputKey = owner + '_input', inputGroup = owner + '-input';
try {
  const route = JSON.parse(await readFile(routeSource)); assert.equal(route.state, 'complete');
  await verifyHashes(root, route.inputs);
  const sdk = await readFile(route.runtimeSource.file, 'utf8');
  assert.equal(sha(sdk), 'a24f76aae046edfa52ada63ce7805ef2497d6f9ec88941456483a3c971da331b');
  const context = JSON.parse(await readFile(route.source));
  const preload = JSON.parse(await readFile(context.preloadSource));
  const preloadCode = await readFile(preload.runtime.sourceFile, 'utf8');
  assert.equal(sha(preloadCode), preload.runtime.sha256);
  const webview = boundedRoute ? context.runtimeSources.find(s => s.url.includes('/__dev__/WAWebview.js?')) : null;
  const webviewCode = webview ? await readFile(webview.file, 'utf8') : null;
  if (boundedRoute) {
    assert(webview); assert.equal(sha(webviewCode), webview.sha256);
    result.limits = 'Pinned real SDK recording/replay with freshly bound lightweight PC13 route and opt-in native input candidate. Four complete native jobs, route counters and exact restoration; not physical input, cross-page, full IDE, stable performance or default enablement.';
  }
  const start = sdk.indexOf('t.UIRecorder=class{') + 't.UIRecorder='.length;
  assert(start > 't.UIRecorder='.length);
  const recorderClass = sdk.slice(start, sdk.indexOf('},5299:(e,t,n)=>', start));
  assert(recorderClass.startsWith('class{') && recorderClass.endsWith('}'));
  result.project = await prepareWeChatProject(root, run, buildInspectorRecordReplayProject);
  result.inputs = await hashFiles(root, [...new Set([...Object.keys(result.project.buildInputs), routeSource,
    route.runtimeSource.file, route.source, context.preloadSource, preload.runtime.sourceFile,
    'benchmarks/probe-inspector-record-replay.mjs', 'benchmarks/inspector-record-witness.mjs',
    'benchmarks/inspector-view-listeners.mjs', 'benchmarks/wechat-appservice.mjs',
    'benchmarks/shared/wechat-launch.mjs', 'benchmarks/shared/wechat-cli-control.mjs',
    'benchmarks/shared/wechat-evidence.mjs', 'benchmarks/shared/wechat-component-engine.mjs',
    'benchmarks/shared/inspector-record-data.mjs', 'benchmarks/shared/inspector-record-input.mjs', 'benchmarks/shared/evidence.mjs'])]);
  Object.assign(result.inputs, await hashFiles(root, ['benchmarks/experimental/inspector-record-input-sdk.mjs',
    'benchmarks/experimental/inspector-input-binding.mjs']));
  Object.assign(result.inputs, await hashFiles(root, ['benchmarks/inspector-record-route.mjs',
    'benchmarks/inspector-listener-bindings.mjs', 'benchmarks/experimental/inspector-pc13-route.mjs',
    'benchmarks/inspector-pc13-consumer-probe.mjs', 'benchmarks/shared/inspector-listener-sites.mjs',
    'benchmarks/shared/inspector-listener-events.mjs', ...(webview ? [webview.file] : [])]));
  for (const file of Object.keys(result.inputs)) {
    const target = path.join(run.results, 'sources', file); await mkdir(path.dirname(target), { recursive: true });
    await cp(file, target, { errorOnExist: true });
  }
  await save();
  result.launch = requireWeChatCliSuccess(await runWeChatCli(['auto', '--project', result.project.project,
    '--auto-port', String(port), '--trust-project'], 'Open native record/replay fixture'));
  mini = await openWeChatProject({ project: result.project.project, port, buildId: result.project.buildId, open: false });
  mini.on('exception', e => result.exceptions.push(String(e)));
  await verifyWeChatBuild(mini, result.project.buildId, bounded); await navigate(mini, '/pages/flat-local/index');
  const page = await bounded(mini.currentPage(), 'Read recording fixture page');
  engine = result.engine = await readWeChatComponentEngine(mini, result.project.project, result.project.buildId);
  assert.equal(engine.logical.framework, 'exparser'); assert.equal(engine.nativeView.framework, 'exparser');
  result.pidsBefore = await pids(); assert(Object.values(result.pidsBefore).every(v => v > 0));
  let disabled;
  try { await command(engine.view.id, 'Debugger.getScriptSource', { scriptId: preload.scriptId }); }
  catch (error) { disabled = String(error); }
  assert.match(disabled ?? '', /Debugger agent is not enabled/);
  const sources = await ui(`(async()=>{
    const b='/Applications/wechatwebdevtools.app/Contents/Resources/app.asar/js/';
    const s=require(b+'9eee66f818065fa6881814a83bcfe0cf.js').default(require(b+'4e21599cebc2825cfb5c6be748ef7f74.js').IWebviewManagerServiceMain);
    const scripts=[];let resolveSources,rejectSources,timer;
    const ready=new Promise((resolve,reject)=>{resolveSources=resolve;rejectSources=reject});
    const event=await s.onDynamicEvent(${engine.view.id},'debuggerMessage');
    const sub=event(e=>{if(e.method==='Debugger.scriptParsed'&&(e.params.url.endsWith('/extensions/pageframe/index.js')||e.params.url.endsWith('/__dev__/jsdebug.js')||e.params.url.endsWith('/extensions/inject/preload/electron/index.js')||(${boundedRoute}&&e.params.url.includes('/__dev__/WAWebview.js?')))){scripts.push(e.params);if(scripts.length===${boundedRoute ? 3 : 2})resolveSources()}});
    try{await s.sendDebuggerCommand(${engine.view.id},'Debugger.enable',{});
      timer=setTimeout(()=>rejectSources(Error('Recorder source discovery incomplete')),3000);await ready;
      for(const item of scripts)item.source=(await s.sendDebuggerCommand(${engine.view.id},'Debugger.getScriptSource',{scriptId:item.scriptId})).scriptSource;
    }finally{clearTimeout(timer);try{await s.sendDebuggerCommand(${engine.view.id},'Debugger.disable',{})}finally{await sub.dispose()}}
    return scripts})()`);
  result.sources = sources.map(({ source, ...metadata }) => ({ ...metadata, sha256: sha(source) })); await save();
  assert.equal(sources.length, boundedRoute ? 3 : 2);
  const livePreload = sources.find(s => s.source === preloadCode), liveSDK = sources.find(s => s.source === sdk);
  assert(livePreload && liveSDK);
  if (boundedRoute) assert(sources.some(s => s.source === webviewCode), 'Full live WAWebview source must match');
  const liveRecorder = await view('Function.prototype.toString.call(uiRecorder.constructor)');
  assert.equal(liveRecorder, recorderClass); result.recorderClassSha256 = sha(liveRecorder);
  result.initial = await view(`({stopped:uiRecorder.isStop,patched:!!uiRecorder.originEventDispatch,assertMode:uiRecorder.assertMode,framework:globalThis.__componentFramework__})`);
  result.initialBusiness = await bounded(page.callMethod('recordStatus'), 'Read initial native record status');
  assert.deepEqual(result.initialBusiness.jobs, []);
  assertInspectorRecordData(result.initialBusiness.data, engine.logical.pageId, { tapCount: 0, inputValue: '' });
  if (useInputCandidate) {
    const candidate = prepareInspectorInputSDKCandidate(sdk);
    result.inputCandidate = { key: inputKey, group: inputGroup, hashes: candidate.hashes,
      limits: 'Opt-in diagnostic method binding on the pinned original SDK instances. Native WXML only; not default enablement, physical input, full IDE or a performance result.' };
    await bindInspectorInputCandidate((method, params) => command(engine.view.id, method, params),
      candidate, inputKey, inputGroup, result.inputCandidate);
    await save();
  }
  const offset = preloadCode.indexOf('onMessage(e,t){const n=this._cmdListeners.get(e)||[];'); assert(offset > 0);
  const lines = preloadCode.slice(0, offset + 'onMessage(e,t){'.length).split('\n');
  const acquired = result.acquisition = await ui(`(${acquireInspectorViewService})(${JSON.stringify({
    viewId: engine.view.id, key: owner, cmd: owner + '-acquire', group: owner, source: preloadCode,
    location: { scriptId: livePreload.scriptId, lineNumber: lines.length - 1, columnNumber: lines.at(-1).length },
  })})`);
  await save(); assert.deepEqual(acquired.errors, []); assert(acquired.sourceMatched && acquired.initialDebuggerDisabled && acquired.handle);
  for (const field of ['breakpointRemoved', 'debuggerRestoredDisabled', 'subscriptionDisposed']) assert(acquired.cleanup[field]);
  if (boundedRoute) {
    result.route = {};
    routeControl = await bindInspectorRecordRoute({ command: (method, params) => command(engine.view.id, method, params),
      ui, handle: acquired.handle, group: owner, viewId: engine.view.id, scriptId: liveSDK.scriptId,
      sdk, route, owner, result: result.route, save });
  }
  const messages = async (operation = 'state') => checked(await command(engine.view.id, 'Runtime.callFunctionOn', {
    objectId: acquired.handle, returnByValue: true,
    functionDeclaration: 'function(key,operation){return this[key][operation]()} ',
    arguments: [{ value: owner }, { value: operation }],
  })).value;
  result.messageWitness = await (async () => checked(await command(engine.view.id, 'Runtime.callFunctionOn', {
    objectId: acquired.handle, returnByValue: true,
    functionDeclaration: `function(key){return (${installInspectorRecordMessages})(this,key)}`,
    arguments: [{ value: owner }],
  })).value)();
  await save(); assert.deepEqual(result.messageWitness.errors, []);
  result.installed = await view(`(()=>{if(Object.hasOwn(globalThis,${JSON.stringify(owner)}))throw Error('Record witness exists');
    globalThis[${JSON.stringify(owner)}]=(${installInspectorRecordWitness})(uiRecorder,{observeMessages:false});return globalThis[${JSON.stringify(owner)}].state()})()`);
  const state = async () => {
    const lifecycle = await view(`globalThis[${JSON.stringify(owner)}].state()`), captured = await messages();
    assert.deepEqual(captured.errors, []);
    return { ...lifecycle, messages: captured.messages, messageErrors: captured.errors };
  };
  let commandIndex = 0;
  const dispatch = async (name, data = {}) => {
    const callbackID = owner + '-' + commandIndex++ + '-' + name;
    checked(await command(engine.view.id, 'Runtime.callFunctionOn', { objectId: acquired.handle, returnByValue: true,
      functionDeclaration: `function(command,data){this._dispatchMessage({cmd:'51',from:'project',fromShortName:'project',data:{command,data}});return true}`,
      arguments: [{ value: 'autoTest.' + name }, { value: { ...data, callbackID } }] }));
    return callbackID;
  };
  const snapshot = async () => ({ business: await bounded(page.callMethod('recordStatus'), 'Read native record business'),
    dom: await view(`({at:performance.now(),tap:document.getElementById('record-tap')?.textContent,
      value:document.getElementById('record-value')?.textContent,
      input:document.getElementById('record-input')?.__wxElement?.$?.input?.value})`), witness: await state(),
    ...(useInputCandidate ? { inputBinding: await view(`globalThis[${JSON.stringify(inputKey)}]?.state()??null`) } : {}),
    ...(routeControl ? { route: await routeControl.checkpoint() } : {}) });
  const wait = async (label, maximumJobs, predicate) => {
    const step = { label, polls: [] }; result.steps.push(step); await save();
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      const value = await snapshot(); step.polls.push(value); await save();
      assert(value.business.jobs.length <= maximumJobs, 'Unexpected duplicate native business during ' + label);
      assertInspectorRecordCommandBudget(value.witness, Math.min(maximumJobs, 2));
      if (useInputCandidate) assert.deepEqual(value.inputBinding.errors, []);
      if (routeControl) {
        assert(value.route.state.enabled && !value.route.state.restored);
        assert.equal(value.route.state.failures, 0); assert.equal(value.route.state.activeCalls, 0);
      }
      if (predicate(value)) { step.complete = true; await save(); return value; }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw Error('Native recording/replay incomplete: ' + label);
  };
  const recordCommands = witness => witness.messages.map(m => m.args.at(-1)).filter(m => m.command === 'autoTest.command');
  result.startCallback = await dispatch('startRecord');
  result.started = await state(); await save(); assert(result.started.patched && !result.started.stopped && !result.started.dispatchOriginal);
  assert(result.started.messages.some(m => m.args.at(-1).command === 'autoTest.callback'
    && m.args.at(-1).data.callbackID === result.startCallback), 'Preload witness must see the start callback before business');
  for (const [index, type] of ['tap', 'input'].entries()) {
    result.pending = 'record-' + type; await save();
    (result.seeds ??= []).push(await view(`(${dispatchInspectorRecordSeed})(${JSON.stringify(type)},'recorded-value')`)); await save();
    const value = await wait('record-' + type, index + 1, s => s.business.jobs.length === index + 1 && s.business.jobs.every(j => j.state === 'complete')
      && recordCommands(s.witness).length === index + 1 && s.dom.tap === 'taps:1'
      && (type === 'tap' || (s.dom.input === 'recorded-value' && s.dom.value === 'recorded-value')));
    assertInspectorRecordJobs(value.business.jobs, index + 1);
    if (type === 'input') assertInspectorRecordedInput(recordCommands(value.witness)[1].data, 'recorded-value', engine.logical.route);
  }
  result.stopCallback = await dispatch('stopRecord'); result.stopped = await state(); await save();
  assert(result.stopped.stopped && !result.stopped.patched && result.stopped.dispatchOriginal);
  result.recorded = recordCommands(result.stopped).map(m => m.data);
  assert.deepEqual(result.recorded.map(r => r.command), ['tap', 'input']);
  assertInspectorRecordedInput(result.recorded[1], 'recorded-value', engine.logical.route);
  result.replayCommands = result.recorded.map(record => ({ ...record, path: record.src, useExparserEvent: true }));
  for (const [index, replay] of result.replayCommands.entries()) {
    result.pending = 'replay-' + replay.command; await save();
    await dispatch('replayRecord', { command: replay });
    const value = await wait('replay-' + replay.command, index + 3, s => s.business.jobs.length === index + 3 && s.business.jobs.every(j => j.state === 'complete')
      && s.dom.tap === 'taps:2' && s.dom.input === 'recorded-value' && s.dom.value === 'recorded-value');
    assert.equal(recordCommands(value.witness).length, 2);
    assertInspectorRecordJobs(value.business.jobs, index + 3);
  }
  if (useInputCandidate) {
    const drained = await wait('candidate-drain', 4, s => s.inputBinding.active === 0 && s.inputBinding.timers === 0);
    assertInspectorRecordJobs(drained.business.jobs, 4);
    assert.equal(drained.inputBinding.counts.replayCommand, 2);
    assert.equal(drained.inputBinding.counts.delayedCallbacks, 1);
    result.inputCandidate.restored = await view(`globalThis[${JSON.stringify(inputKey)}].restore()`);
    const restored = result.inputCandidate.restored;
    assert(restored.restored && restored.keyAbsent && restored.originalMethods && restored.originalDescriptors && restored.prototypesOriginal);
    await command(engine.view.id, 'Runtime.releaseObjectGroup', { objectGroup: inputGroup });
    result.inputCandidate.handlesReleased = true;
  }
  result.beforeRestore = await snapshot();
  assertInspectorRecordJobs(result.beforeRestore.business.jobs, 4);
  assertInspectorRecordData(result.beforeRestore.business.data, engine.logical.pageId, { tapCount: 2, inputValue: 'recorded-value' });
  if (routeControl) {
    result.route.restored = await routeControl.restore(); await save();
    result.route.contract = auditInspectorRecordRoute(result.route,
      [...result.steps.flatMap(step => step.polls.map(poll => poll.route)), result.beforeRestore.route]);
  }
  result.restored = await view(`(()=>{const value=globalThis[${JSON.stringify(owner)}].restore();delete globalThis[${JSON.stringify(owner)}];
    return{...value,keyAbsent:!Object.hasOwn(globalThis,${JSON.stringify(owner)})}})()`);
  assert(result.restored.restored && result.restored.messengerRestored && result.restored.autoRestored && result.restored.keyAbsent);
  assert(!result.restored.patched && !result.restored.stopped && result.restored.dispatchOriginal);
  result.messagesRestored = await messages('restore'); await save();
  assert(result.messagesRestored.restored && result.messagesRestored.sendRestored && result.messagesRestored.keyAbsent);
  assert.deepEqual(result.messagesRestored.errors, []);
  await command(engine.view.id, 'Runtime.releaseObjectGroup', { objectGroup: owner }); result.handlesReleased = true;
  disabled = null;
  try { await command(engine.view.id, 'Debugger.getScriptSource', { scriptId: liveSDK.scriptId }); }
  catch (error) { disabled = String(error); }
  assert.match(disabled ?? '', /Debugger agent is not enabled/); result.finalDebuggerDisabled = true;
  result.pidsAfter = await pids(); assert.deepEqual(result.pidsAfter, result.pidsBefore); assert.deepEqual(result.exceptions, []);
  delete result.pending;
  await verifyHashes(root, result.inputs); await verifyHashes(path.join(run.results, 'sources'), result.inputs);
  await verifyHashes(result.project.project, result.project.projectHashes);
  result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
finally { mini?.disconnect(); await save(); console.log(JSON.stringify({ directory: run.results, state: result.state,
  steps: result.steps.map(s => ({ label: s.label, complete: s.complete })), pending: result.pending, error: result.error })); }
