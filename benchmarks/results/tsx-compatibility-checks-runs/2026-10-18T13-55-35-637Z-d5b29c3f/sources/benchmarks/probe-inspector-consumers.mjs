import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { buildInspectorConsumerProject } from './build-inspector-consumers.mjs';
import { acquireInspectorViewService, installInspectorViewListeners } from './inspector-view-listeners.mjs';
import { observeInspectorListenerBindings } from './inspector-listener-bindings.mjs';
import { installInspectorNativeReadiness } from './inspector-native-readiness.mjs';
import { installInspectorPC13Route } from './experimental/inspector-pc13-route.mjs';
import { inspectInspectorRouteEnvironment, installScopedInspectorRoute } from './experimental/inspector-route-environment.mjs';
import { installCancellableInspectorReadiness } from './experimental/inspector-cancellable-readiness.mjs';
import { inspectorPerformanceScales, inspectorPerformanceRounds, inspectorPerformanceSteps,
  auditInspectorPerformanceStep } from './shared/inspector-route-performance.mjs';
import { installInspectorPC13ConsumerProbe } from './inspector-pc13-consumer-probe.mjs';
import { bindInspectorListenerEvent, groupInspectorListenerEvents } from './shared/inspector-listener-events.mjs';
import { inspectorListenerSites } from './shared/inspector-listener-sites.mjs';
import { bounded, navigate } from './wechat-appservice.mjs';
import { callLongRunningTracked } from './wechat-long-call.mjs';
import { openWeChatProject, runWeChatCli } from './shared/wechat-launch.mjs';
import { requireWeChatCliSuccess } from './shared/wechat-cli-control.mjs';
import { prepareWeChatProject, verifyWeChatBuild } from './shared/wechat-evidence.mjs';
import { createIncrementalProbeWriter } from './shared/incremental-probe.mjs';
import { readWeChatComponentEngine } from './shared/wechat-component-engine.mjs';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), port = Number(process.argv[2]);
const legacy = process.argv.includes('--legacy');
const nonIB = process.argv.includes('--non-ib');
const nativeReadiness = process.argv.includes('--native-ib-readiness');
const ibService = process.argv.includes('--ib-service');
const publicRuntime = process.argv.includes('--public-runtime');
const boundedRoute = process.argv.includes('--bounded-route');
const scopedRoute = process.argv.includes('--scoped-route');
const cancellableReadiness = process.argv.includes('--cancellable-readiness');
const performanceOnly = process.argv.includes('--performance-only');
const reverseOrder = process.argv.includes('--reverse-order');
assert(!performanceOnly || (publicRuntime && scopedRoute && nonIB && !nativeReadiness && !ibService), 'Performance uses public scoped routing without IB instrumentation');
assert(!reverseOrder || performanceOnly);
assert(!scopedRoute || boundedRoute, 'Scoped route requires bounded routing');
assert(!cancellableReadiness || nativeReadiness, 'Cancellable readiness requires native IB coverage');
assert(!boundedRoute || publicRuntime, 'Bounded route validation requires the public consumer fixture');
assert(!nativeReadiness || (!legacy && !nonIB), 'Native IB readiness requires the full glass-easel fixture');
assert(!ibService || !nonIB, 'IB service requires full IB coverage');
const routeSource = path.relative(root, path.resolve(process.argv[3] ?? ''));
assert(Number.isInteger(port) && port > 0 && port < 65536);
const run = runPaths(root, performanceOnly ? 'inspector-route-performance' : 'inspector-consumers'); await reserveRun(run);
const result = { state: 'running', port, routeSource, legacy, coverage: nonIB ? 'non-ib' : 'full',
  nativeReadiness, ibService, publicRuntime, boundedRoute, scopedRoute, cancellableReadiness, performanceOnly, reverseOrder,
  bindingProtocol: 'injected-publish-before-business', legs: [], exceptions: [],
  validationProtocol: 'complete-row-projection', businessTransport: performanceOnly
    ? 'tracked-page-method-json-string' : publicRuntime ? 'automator-page-callMethod-json-string' : 'automator-page-callMethod',
  excluded: nonIB ? ['ib-select-on', 'ib-enabled-style', 'ib-select-off', 'ib-extend-on', 'ib-extend-off'] : [],
  limits: 'Fresh two-row native WXML fixture with the recorded actual engine, not a public-runtime or stable performance benchmark. wx background/pulldown APIs and real WXML updates use the installed SDK transport. Event, auto-test and IB commands are explicitly injected at the real isolated preload dispatcher; they exercise the real callbacks, not the complete IDE UI. No physical input, reset or replay recording. Failure preserves the scene and owned instrumentation.' };
const incrementalSave = performanceOnly ? createIncrementalProbeWriter(run.results) : null;
const save = () => incrementalSave ? incrementalSave(result)
  : writeFile(path.join(run.results, 'probe.json'), JSON.stringify(result, null, 2) + '\n');
let mini, engine, observer;
const checked = response => { assert(!response.exceptionDetails, JSON.stringify(response.exceptionDetails)); return response.result; };
const service = async (method, ...args) => JSON.parse(await bounded(mini.evaluate(async (method, args) =>
  JSON.stringify({ value: await top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', 'IWebviewManagerServiceMain', method, ...args) }), method, args), method)).value;
const command = (id, method, params = {}) => service('sendDebuggerCommand', id, method, params);
const view = async expression => checked(await command(engine.view.id, 'Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).value;
const app = async expression => checked(await command(engine.app.id, 'Runtime.evaluate', { expression,
  contextId: engine.context.id, returnByValue: true, awaitPromise: true })).value;
const ui = async expression => checked(await command(engine.ui.id, 'Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).value;
const pidSnapshot = async () => Object.fromEntries(await Promise.all(['app', 'view', 'ui'].map(async key =>
  [key, await service('getProcessId', engine[key].id)])));
const listener = async method => checked(await command(engine.view.id, 'Runtime.callFunctionOn', {
  objectId: observer, functionDeclaration: 'function(method){return this[method]()}', arguments: [{ value: method }], returnByValue: true })).value;
const writeEvidence = async (file, data) => { await writeFile(path.join(run.results, file), JSON.stringify(data) + '\n', { flag: 'wx' });
  result.artifacts = { ...result.artifacts, ...await hashFiles(run.results, [file]) }; await save(); };

try {
  const route = JSON.parse(await readFile(routeSource)); assert.equal(route.state, 'complete');
  await verifyHashes(root, route.inputs);
  const sdkCode = await readFile(route.runtimeSource.file, 'utf8');
  const context = JSON.parse(await readFile(route.source)), preload = JSON.parse(await readFile(context.preloadSource));
  const preloadCode = await readFile(preload.runtime.sourceFile, 'utf8');
  const webview = context.runtimeSources.find(s => s.url.includes('/__dev__/WAWebview.js?'));
  const webviewCode = await readFile(webview.file, 'utf8');
  const sha = code => createHash('sha256').update(code).digest('hex');
  if (scopedRoute) {
    result.environment = inspectInspectorRouteEnvironment({ enabled: true, platform: process.platform,
      framework: legacy ? 'exparser' : 'glass-easel', sources: { sdk: sdkCode, preload: preloadCode, webview: webviewCode } });
    assert(result.environment.supported);
  }
  assert.equal(sha(sdkCode), 'a24f76aae046edfa52ada63ce7805ef2497d6f9ec88941456483a3c971da331b');
  if (ibService) {
    result.ibServiceContract = { attribute: 'data-ib-structured-id', nodeId: 'body',
      events: { HOVER_NODE: 'hovernode', SELECT_NODE: 'selectnode', UNSELECT_NODE: 'unselectnode', UNHOVER_NODE: 'unhovernode' } };
    assert(sdkCode.includes('t.PAGE_HANDLER_NODE_ATTRIBUTE="' + result.ibServiceContract.attribute + '"'));
    for (const [name, value] of Object.entries(result.ibServiceContract.events)) assert(sdkCode.includes(name + ':"' + value + '"'));
    assert(sdkCode.includes('this._enabled&&t===E.EPageframeCMD.IBSERVICE_PUBLISH&&this.handleServiceMessage(n)'));
  }
  assert.equal(sha(preloadCode), preload.runtime.sha256);
  const ownFiles = ['benchmarks/probe-inspector-consumers.mjs', 'benchmarks/build-inspector-consumers.mjs',
    'benchmarks/inspector-view-listeners.mjs', 'benchmarks/inspector-listener-bindings.mjs', 'benchmarks/inspector-native-readiness.mjs',
    'benchmarks/shared/inspector-listener-sites.mjs', 'benchmarks/shared/inspector-listener-events.mjs',
    'benchmarks/shared/evidence.mjs', 'benchmarks/wechat-appservice.mjs', 'benchmarks/shared/wechat-launch.mjs',
    'benchmarks/shared/wechat-cli-control.mjs', 'benchmarks/shared/wechat-component-engine.mjs', 'benchmarks/shared/wechat-evidence.mjs'];
  if (publicRuntime) ownFiles.push('benchmarks/wechat/inspector-public-consumer.mjs');
  ownFiles.push('benchmarks/experimental/inspector-pc13-route.mjs', 'benchmarks/inspector-pc13-consumer-probe.mjs');
  if (scopedRoute) ownFiles.push('benchmarks/experimental/inspector-route-environment.mjs');
  if (cancellableReadiness) ownFiles.push('benchmarks/experimental/inspector-cancellable-readiness.mjs');
  if (performanceOnly) ownFiles.push('benchmarks/shared/inspector-route-performance.mjs', 'benchmarks/wechat-long-call.mjs');
  result.project = await prepareWeChatProject(root, run, project => buildInspectorConsumerProject(project, { legacy, publicRuntime, timings: performanceOnly }));
  if (publicRuntime) result.limits = 'Public definePage data/createList bindings with native callback evidence, installed SDK consumers and PC13 off/on/off routing. Explicit dispatcher commands; not TSX, physical input, full IDE, stable performance or default enablement.';
  if (performanceOnly) result.limits = 'Public flat data/createList native WXML performance, four balanced legs, one whole-history warmup and three formal rounds at each scale. No per-view-message capture/timers, profiler or breakpoints during operations. Host native-patch cloning remains common measurement overhead inside the callback timer; model snapshots, JSON RPC decoding and full DOM checks are outside. Fresh bindings before each leg; original observation flags retained. Not a component, upstream coupon, TSX, device or full-IDE benchmark.';
  if (process.env.WECHAT_CONNECT === '1') {
    result.reuseSource = path.relative(root, path.resolve(process.env.WECHAT_COMPLETED_CONSUMERS ?? ''));
    const previous = JSON.parse(await readFile(result.reuseSource));
    assert.equal(previous.state, 'complete'); assert.equal(previous.port, port);
    assert(!previous.reuseSource, 'Only one reconnect to a fresh completed fixture is supported');
    assert.equal(previous.project.project, result.project.project); assert.equal(previous.project.buildId, result.project.buildId);
    assert(previous.handlesReleased && previous.finalDebuggerDisabled && previous.sinkRemoved);
    assert.equal(previous.final.rows.length, 0); assert.deepEqual(previous.exceptions, []);
    assert(previous.legs.every(l => l.restored.restored && l.restored.activeCalls === 0));
    await verifyHashes(path.join(path.dirname(result.reuseSource), 'sources'), previous.inputs);
    await verifyHashes(path.dirname(result.reuseSource), previous.artifacts);
    ownFiles.push(result.reuseSource);
  }
  result.inputs = await hashFiles(root, [...new Set([...Object.keys(result.project.buildInputs), ...ownFiles,
    routeSource, route.runtimeSource.file, route.source, context.preloadSource, preload.runtime.sourceFile, webview.file])]);
  for (const file of Object.keys(result.inputs)) {
    const target = path.join(run.results, 'sources', file); await mkdir(path.dirname(target), { recursive: true });
    await cp(file, target, { errorOnExist: true });
  }
  await save();
  if (process.env.WECHAT_CONNECT === '1') result.launch = 'Connect to the explicitly supplied sealed project without reopening';
  else result.launch = requireWeChatCliSuccess(await runWeChatCli(['auto', '--project', result.project.project,
    '--auto-port', String(port), '--trust-project'], 'Open fresh consumer fixture'));
  mini = await openWeChatProject({ project: result.project.project, port, buildId: result.project.buildId, open: false });
  mini.on('exception', error => result.exceptions.push(String(error)));
  await verifyWeChatBuild(mini, result.project.buildId, bounded);
  if (result.reuseSource) {
    const page = JSON.parse(await bounded(mini.evaluate(() => {
      const p = getCurrentPages().at(-1); return JSON.stringify({ route: p.route, ready: p.__renderReady });
    }), 'Verify completed consumer page'));
    assert.deepEqual(page, { route: 'pages/flat-local/index', ready: true });
  } else await navigate(mini, '/pages/flat-local/index');
  const consumerPage = await bounded(mini.currentPage(), 'Consumer fixture page');
  engine = result.engine = await readWeChatComponentEngine(mini, result.project.project, result.project.buildId);
  assert.equal(engine.logical.framework, legacy ? 'exparser' : 'glass-easel');
  if (!legacy) assert.equal(engine.nativeView.framework, 'glass-easel');
  result.pidsBefore = await pidSnapshot(); assert(Object.values(result.pidsBefore).every(v => v > 0));
  let disabledError;
  try { await command(engine.view.id, 'Debugger.getScriptSource', { scriptId: preload.scriptId }); }
  catch (error) { disabledError = String(error); }
  assert.match(disabledError ?? '', /Debugger agent is not enabled/);
  const captured = await ui(`(async()=>{
    const b='/Applications/wechatwebdevtools.app/Contents/Resources/app.asar/js/';
    const s=require(b+'9eee66f818065fa6881814a83bcfe0cf.js').default(require(b+'4e21599cebc2825cfb5c6be748ef7f74.js').IWebviewManagerServiceMain);
    const scripts=[],discovered=[],errors=[];let owned=false,disabled=false,disposed=false;
    const event=await s.onDynamicEvent(${engine.view.id},'debuggerMessage');
    const sub=event(e=>{if(e.method==='Debugger.scriptParsed'){
      if(discovered.length>=200)errors.push('Script discovery limit');else discovered.push({scriptId:e.params.scriptId,url:e.params.url});
      if(e.params.url.endsWith('/__dev__/jsdebug.js')||e.params.url.endsWith('/extensions/pageframe/index.js')||e.params.url.endsWith('/extensions/inject/preload/electron/index.js')||e.params.url.includes('/__dev__/WAWebview.js?'))scripts.push(e.params)}});
    try{await s.sendDebuggerCommand(${engine.view.id},'Debugger.enable',{});owned=true;
      await new Promise(r=>setTimeout(r,100));
      for(const script of scripts)script.source=(await s.sendDebuggerCommand(${engine.view.id},'Debugger.getScriptSource',{scriptId:script.scriptId})).scriptSource;
    }finally{try{if(owned){await s.sendDebuggerCommand(${engine.view.id},'Debugger.disable',{});disabled=true}}finally{await sub.dispose();disposed=true}}
    return{scripts,discovered,errors,disabled,disposed}})()`);
  result.discovery = { ...captured, scripts: captured.scripts.map(({ source, ...meta }) => ({ ...meta,
    sha256: sha(source), bytes: Buffer.byteLength(source) })) }; await save();
  assert(captured.disabled && captured.disposed); assert.deepEqual(captured.errors, []); assert.equal(captured.scripts.length, 3);
  const livePreload = captured.scripts.find(s => sha(s.source) === sha(preloadCode));
  const liveSdk = captured.scripts.find(s => sha(s.source) === sha(sdkCode));
  assert(livePreload && liveSdk, 'Both exact reviewed runtime sources required');
  assert.equal(livePreload.source, preloadCode); assert.equal(liveSdk.source, sdkCode);
  assert(captured.scripts.some(s => s.source === webviewCode)); assert.equal(sha(webviewCode), webview.sha256);
  if (nativeReadiness) {
    result.readinessContract = {
      receiver: 'Je.onRecv((t=>{a(),et.task((function*(){try{for(var i=0;i<t.length;i+=1)yield e(t[i]);wx.triggerPageReRender()}',
      event: 'document.dispatchEvent(new CustomEvent("pageReRender",{}))',
      root: '"BODY"===e.tagName&&(window.__DOMTree__=e.__wxElement)',
    };
    for (const snippet of Object.values(result.readinessContract)) assert(webviewCode.includes(snippet));
  }
  result.runtime = { sdk: { scriptId: liveSdk.scriptId, sha256: sha(sdkCode) },
    preload: { scriptId: livePreload.scriptId, sha256: sha(preloadCode) }, webviewSha256: sha(webviewCode), disabled: true, disposed: true };
  const sites = result.sites = inspectorListenerSites(route, sdkCode);
  const initial = result.initial = await view(`({recorder:uiRecorder.assertMode,ib:{enabled:__interfaceBuilder._enabled,extend:__interfaceBuilder._allExtend,
    select:__interfaceBuilder.selectorService.isSelectMode},rows:document.querySelectorAll('.window-row').length})`);
  assert.equal(initial.rows, 0); assert.equal(initial.ib.enabled, false); assert.equal(initial.ib.extend, false);
  await mini.callWxMethod('setBackgroundColor', { backgroundColor: '#ffffff' });
  await mini.callWxMethod('setBackgroundTextStyle', { textStyle: 'dark' });
  await mini.callWxMethod('stopPullDownRefresh', {});
  const offset = preloadCode.indexOf('onMessage(e,t){const n=this._cmdListeners.get(e)||[];'); assert(offset > 0);
  const lines = preloadCode.slice(0, offset + 'onMessage(e,t){'.length).split('\n');
  const owner = '__solidMiniConsumers_' + randomUUID().replaceAll('-', '');
  const observation = () => app(`(()=>{const a=__inspectee__._inspectee.adapters;return{
    dom:a.DOM.enabled,exparser:a.Exparser.enabled,observation:a.DOM.tree._enableObservation}})()`);
  if (performanceOnly) result.observationBefore = await observation();
  const group = owner;
  const readinessKey = owner + '-native-readiness';
  const readinessCheckpoint = () => view(`globalThis[${JSON.stringify(readinessKey)}].checkpoint()`);
  const promiseState = async () => {
    const handle = checked(await command(engine.view.id, 'Runtime.evaluate', {
      expression: '__interfaceBuilder._isRenderReadyPromise', objectGroup: group }));
    const properties = await command(engine.view.id, 'Runtime.getProperties', { objectId: handle.objectId, ownProperties: true });
    const state = properties.internalProperties.find(p => p.name === '[[PromiseState]]')?.value?.value;
    await command(engine.view.id, 'Runtime.releaseObject', { objectId: handle.objectId });
    return state;
  };
  const facade = checked(await command(engine.view.id, 'Runtime.evaluate', { expression: 'WeixinJSBridge.on', objectGroup: group }));
  assert.equal(facade.description, 'on(e,t){z.has(e)?$.add(e,t):$.setSingle(e,t)}');
  const facadeProps = await command(engine.view.id, 'Runtime.getProperties', { objectId: facade.objectId, ownProperties: false });
  const facadeScopes = facadeProps.internalProperties.find(p => p.name === '[[Scopes]]').value.objectId;
  const facadeList = await command(engine.view.id, 'Runtime.getProperties', { objectId: facadeScopes, ownProperties: true });
  const rawBridges = [];
  for (const entry of facadeList.result.filter(p => /^\d+$/.test(p.name) && p.value.description.startsWith('Closure'))) {
    const scope = await command(engine.view.id, 'Runtime.getProperties', { objectId: entry.value.objectId, ownProperties: true });
    const raw = scope.result.find(p => p.name === 'G')?.value;
    if (raw?.type === 'object' && raw.objectId) rawBridges.push(raw.objectId);
  }
  assert.equal(rawBridges.length, 1); const rawBridge = rawBridges[0];
  const bridgeRegistries = {};
  result.bridgeFunctions = [];
  for (const method of ['on', 'subscribe']) {
    const fn = checked(await command(engine.view.id, 'Runtime.callFunctionOn', { objectId: rawBridge, objectGroup: group,
      functionDeclaration: 'function(method){return this[method]}', arguments: [{ value: method }] }));
    assert.equal(fn.type, 'function');
    assert.equal(fn.description, method === 'on' ? 'function(t,r){n||r&&(e[t]=r)}' : 'function(t,r){n||(e[t]||(e[t]=[]),e[t].push(r))}');
    const properties = await command(engine.view.id, 'Runtime.getProperties', { objectId: fn.objectId, ownProperties: false });
    const location = properties.internalProperties.find(p => p.name === '[[FunctionLocation]]').value.value;
    assert.equal(location.scriptId, liveSdk.scriptId); result.bridgeFunctions.push({ method, source: fn.description, location });
    const scopes = properties.internalProperties.find(p => p.name === '[[Scopes]]').value.objectId;
    const entries = await command(engine.view.id, 'Runtime.getProperties', { objectId: scopes, ownProperties: true });
    const matches = [];
    for (const entry of entries.result.filter(p => /^\d+$/.test(p.name))) {
      const scope = await command(engine.view.id, 'Runtime.getProperties', { objectId: entry.value.objectId, ownProperties: true });
      const map = scope.result.find(p => p.name === 'e')?.value;
      const flag = scope.result.find(p => p.name === 'n')?.value;
      if (map?.type === 'object' && map.objectId && flag?.type === 'boolean') matches.push(map.objectId);
    }
    assert.equal(matches.length, 1, 'Exact reviewed bridge closure registry: ' + method);
    bridgeRegistries[method] = matches[0];
  }
  const eventKey = owner + '-event', publishKey = owner + '-publish', sinkKey = owner + '-sink';
  for (const [method, key] of [['on', eventKey], ['subscribe', publishKey]]) {
    assert.equal(checked(await command(engine.view.id, 'Runtime.callFunctionOn', { objectId: bridgeRegistries[method],
      functionDeclaration: 'function(key){return Object.hasOwn(this,key)}', arguments: [{ value: key }], returnByValue: true })).value, false);
  }
  await view(`(()=>{if(Object.hasOwn(globalThis,${JSON.stringify(sinkKey)}))throw Error('Sink exists');
    const s={events:[],publishes:[]};s.event=(data,id)=>s.events.push({data,id});s.publish=(data,id)=>s.publishes.push({data,id});
    Object.defineProperty(globalThis,${JSON.stringify(sinkKey)},{configurable:true,value:s});return true})()`);
  for (const [method, key, name] of [['on', eventKey, 'event'], ['subscribe', publishKey, 'publish']]) {
    const callback = checked(await command(engine.view.id, 'Runtime.evaluate', { expression: `globalThis[${JSON.stringify(sinkKey)}].${name}`, objectGroup: group }));
    checked(await command(engine.view.id, 'Runtime.callFunctionOn', { objectId: rawBridge,
      functionDeclaration: 'function(method,key,callback){this[method](key,callback);return true}', returnByValue: true,
      arguments: [{ value: method }, { value: key }, { objectId: callback.objectId }] }));
  }
  const config = { viewId: engine.view.id, key: owner, cmd: owner + '-acquire', group, source: preloadCode,
    location: { scriptId: livePreload.scriptId, lineNumber: lines.length - 1, columnNumber: lines.at(-1).length } };
  const acquired = result.acquisition = await ui(`(${acquireInspectorViewService})(${JSON.stringify(config)})`);
  assert.deepEqual(acquired.errors, []); assert.equal(acquired.sourceMatched, true); assert.equal(acquired.initialDebuggerDisabled, true);
  for (const key of ['breakpointRemoved', 'debuggerRestoredDisabled', 'subscriptionDisposed']) assert.equal(acquired.cleanup[key], true);
  assert.equal(acquired.cleanup.service.size, acquired.initial.size); assert(acquired.handle);
  const dispatch = async (commandName, data, extra = {}) => checked(await command(engine.view.id, 'Runtime.callFunctionOn', {
    objectId: acquired.handle, returnByValue: true, functionDeclaration: `function(command,data,extra){
      this._dispatchMessage({cmd:'51',from:'project',fromShortName:'project',data:{command,data,...extra}});return true}`,
    arguments: [{ value: commandName }, { value: data }, { value: extra }] })).value;
  const apply = async patch => {
    const wireJSON = publicRuntime ? JSON.stringify(patch) : undefined;
    const submission = { patch, ...(publicRuntime ? { wireJSON } : {}), polls: [] };
    (result.submissions ??= []).push(submission); await save();
    const deadline = Date.now() + (performanceOnly ? 45000 : 15000);
    const tracked = async (method, accept, ...args) => {
      const entry = { method, stages: [] };
      (submission.transport ??= []).push(entry);
      try {
        return await callLongRunningTracked(mini, method, Math.max(1, deadline - Date.now()), {
          onStage: async stage => { entry.stages.push(stage); await save(); },
          onResult: async value => { accept(value); await save(); },
        }, ...args);
      } catch (error) {
        entry.failure = error.benchmarkLongCall ?? { error: String(error) };
        await save(); throw error;
      }
    };
    // IDE RPC timeouts must never cause a second business submission. Archive
    // the original tracked job/result before the target releases either one.
    const id = performanceOnly
      ? await tracked('consumerApply', value => { submission.id = value; }, wireJSON)
      : await bounded(consumerPage.callMethod('consumerApply', publicRuntime ? wireJSON : patch), 'Submit consumer update');
    submission.id = id; await save();
    while (Date.now() < deadline) {
      const status = performanceOnly
        ? await tracked('consumerStatus', value => { submission.polls.push(value); }, id)
        : await bounded(consumerPage.callMethod('consumerStatus', id), 'Read consumer callback');
      if (!performanceOnly) { submission.polls.push(status); await save(); }
      assert.equal(status?.id, id); assert(['submitted', 'pending', 'complete'].includes(status.state));
      if (publicRuntime) {
        assert.equal(status.runtime, 'public-data-and-createList');
        assert(Array.isArray(status.writes));
        if (status.state === 'complete') {
          assert(status.writes.length > 0 && status.writes.every(w => w.complete));
          assert.deepEqual(status.data, status.expected);
        }
      }
      if (status.state === 'complete') return { id, state: status.state };
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw Error('Native setData callback pending for submitted job ' + id);
  };
  const snapshot = () => view(`(()=>{const el=document.getElementById('consumer-style'),c=el&&getComputedStyle(el);return{
    text:el?.textContent,color:c?.color,width:c?.width,background:c?.backgroundColor,
    conditional:document.getElementById('consumer-conditional')?.textContent??null,
    rows:[...document.querySelectorAll('.window-row')].map(e=>({key:[...e.classList].find(c=>c.startsWith('row-'))?.slice(4),text:e.textContent,color:getComputedStyle(e).color,height:getComputedStyle(e).height})),
    recorder:uiRecorder.assertMode,ib:{enabled:__interfaceBuilder._enabled,extend:__interfaceBuilder._allExtend,select:__interfaceBuilder.selectorService.isSelectMode},
    pullMargin:document.body.style.marginTop,inserted:document.body.getAttribute('data-insertloading'),
    pullBackground:document.querySelector('body>div>i')?.parentElement?.style.backgroundColor??null,
    pullImage:document.querySelector('body>div>i')?.style.backgroundImage??null,
    ...(${ibService}?{ibService:{
      selectedId:__interfaceBuilder.selectedNodeId,selectedBody:__interfaceBuilder.selectedNode===document.body,
      selectedNodes:__interfaceBuilder.selectedNodes.map(e=>({nodeId:e.nodeId,nodeIndex:e.nodeIndex})),
      hoveredId:__interfaceBuilder.hoveredNodeId,hoveredBody:__interfaceBuilder.hoveredNode===document.body,
      bodyKey:document.body.getAttribute('data-ib-structured-id'),
      overlayAttached:document.documentElement.contains(__interfaceBuilder.container)}}:{})}})()`);
  if (ibService) result.initialIBService = (await snapshot()).ibService;
  const order = performanceOnly ? (reverseOrder ? [true, false, false, true] : [false, true, true, false]) : [false, true, false];
  if (performanceOnly) result.performanceProtocol = { order, scales: inspectorPerformanceScales, rounds: inspectorPerformanceRounds,
    warmups: 1, callbackDeadlineMs: 45000, timer: 'public-writes-to-last-native-callback', perMessageDiagnostics: false };
  for (const [index, routed] of order.entries()) {
    const leg = { index, routed, cases: [] }; result.legs.push(leg); result.phase = 'leg-' + index; await save();
    const a = { key: 'a', text: 'alpha', color: 'rgb(170, 187, 204)', height: '31px' };
    const changed = { ...a, text: 'changed', height: '43px' };
    const b = { key: 'b', text: 'beta', color: 'rgb(17, 34, 51)', height: '37px' };
    const rowStages = { 'dynamic-style': [a, b], 'leaf-style': [changed, b], 'reorder-show': [b, changed], clear: [] };
    let expectedRows = [];
    if (nativeReadiness) {
      leg.originalReadiness = await promiseState(); assert.equal(leg.originalReadiness, 'pending');
      if (cancellableReadiness) {
        leg.cancelledReadiness = await view(`(async()=>{
          const abort=new AbortController(),ib=__interfaceBuilder;
          const handle=(${installCancellableInspectorReadiness})(ib,{signal:abort.signal});handle.arm();
          const request=ib.setupSelectMode({enable:true,multiple:true});const pending=handle.checkpoint();
          abort.abort();await request;const restored=handle.restore();return{pending,restored,
            enabled:ib._enabled,extend:ib._allExtend,select:ib.selectorService.isSelectMode}})()`);
        assert.equal(leg.cancelledReadiness.pending.pending, 1); assert.equal(leg.cancelledReadiness.restored.cancelled, 1);
        assert(leg.cancelledReadiness.restored.restored && leg.cancelledReadiness.restored.originalPromiseUnchanged);
        assert(!leg.cancelledReadiness.enabled && !leg.cancelledReadiness.extend && !leg.cancelledReadiness.select);
      }
      leg.readinessInstalled = await view(`(()=>{
        const key=${JSON.stringify(readinessKey)};if(Object.hasOwn(globalThis,key))throw Error('Owned readiness key exists');
        globalThis[key]=(${cancellableReadiness ? installCancellableInspectorReadiness : installInspectorNativeReadiness})(__interfaceBuilder,
          ${cancellableReadiness ? '{signal:new AbortController().signal}' : '{requireArming:true}'});return globalThis[key].checkpoint()})()`);
      assert.equal(leg.readinessInstalled.ready, false); assert.equal(leg.readinessInstalled.events, 0);
    }
    const references = boundedRoute ? checked(await command(engine.view.id, 'Runtime.callFunctionOn', {
      objectId: acquired.handle, objectGroup: group,
      functionDeclaration: 'function(){return this._cmdListeners.get("51").slice()}' })).objectId : null;
    observer = checked(await command(engine.view.id, 'Runtime.callFunctionOn', { objectId: acquired.handle, objectGroup: group,
      functionDeclaration: `function(owner){return (${installInspectorViewListeners})(this,owner)}`, arguments: [{ value: owner } ] })).objectId;
    assert(observer); leg.installed = await listener('checkpoint');
    const bindingKey = owner + '-binding-' + index;
    const binding = { key: bindingKey, owner, viewId: engine.view.id, scriptId: liveSdk.scriptId, source: sdkCode, sites };
    leg.bindingStart = await ui(`(${observeInspectorListenerBindings})(${JSON.stringify(binding)})`);
    assert.equal(leg.bindingStart.started, true);
    const bindingTopic = owner + '-binding-topic-' + index;
    assert.equal(checked(await command(engine.view.id, 'Runtime.callFunctionOn', { objectId: bridgeRegistries.subscribe,
      functionDeclaration: 'function(key){return Object.hasOwn(this,key)}', arguments: [{ value: bindingTopic }], returnByValue: true })).value, false);
    leg.bindingOperation = { command: 'PC13', topic: bindingTopic, handlerAbsent: true,
      dispatched: await dispatch('PC13', { data: { eventName: bindingTopic, data: { binding: index }, webviewId: engine.logical.pageId } }) };
    await save();
    leg.binding = await ui(`(async()=>{const v=await globalThis[${JSON.stringify(bindingKey)}].stop();delete globalThis[${JSON.stringify(bindingKey)}];return v})()`);
    assert.deepEqual(leg.binding.errors, []); assert.equal(leg.binding.events.length, 6);
    leg.bindingEvents = await listener('takeEvents');
    leg.bindings = leg.binding.events.map(e => bindInspectorListenerEvent(leg.bindingEvents, e, owner, leg.bindingStart.page.timeOrigin));
    assert.equal(new Set(leg.bindings.map(e => e.slot)).size, 6);
    if (nativeReadiness) {
      leg.readinessAfterBinding = await readinessCheckpoint();
      assert.equal(leg.readinessAfterBinding.events, 0, 'Binding must not act as a render completion signal');
    }
    for (const event of leg.binding.events) {
      if (event.callbackIndex === 3) assert.deepEqual(event.sdk.ibEnabled, { own: true, data: true, type: 'boolean' });
      if (event.callbackIndex === 0) assert.equal(event.sdk.tableMatch, false);
    }
    const forward = leg.bindings.find(e => e.callbackIndex === 2).slot;
    const publisher = leg.binding.events.find(e => e.callbackIndex === 2);
    assert.equal(publisher.sdk.guards.APPSERVICE_PUBLISH, 'PC13');
    const ibCommands = leg.binding.events.find(e => e.callbackIndex === 3).sdk.guards;
    const autoCommands = leg.binding.events.find(e => e.callbackIndex === 0).sdk.tableKeys;
    const assertCommand = autoCommands.find(k => k.endsWith('.changeAssertMode')); assert(assertCommand);
    if (boundedRoute) {
      leg.bindingRestored = await listener('restore'); assert.equal(leg.bindingRestored.restored, true);
      await command(engine.view.id, 'Runtime.releaseObject', { objectId: observer });
      observer = checked(await command(engine.view.id, 'Runtime.callFunctionOn', { objectId: acquired.handle, objectGroup: group,
        functionDeclaration: `function(references,slot,enabled){return (${installInspectorPC13ConsumerProbe})(
          this,references,slot,enabled,${installInspectorPC13Route}${scopedRoute ? `,{install:${installScopedInspectorRoute},environment:${JSON.stringify(result.environment)}}` : ''})}`,
        arguments: [{ objectId: references }, { value: forward }, { value: routed }] })).objectId;
      leg.activation = await listener('checkpoint');
      leg.boundReferencesMatched = true;
      await command(engine.view.id, 'Runtime.releaseObject', { objectId: references });
    } else if (routed) leg.activation = checked(await command(engine.view.id, 'Runtime.callFunctionOn', { objectId: observer,
      returnByValue: true, functionDeclaration: 'function(slot){return this.routePC13(slot)}', arguments: [{ value: forward }] })).value;
    if (performanceOnly) {
      // Both binding observers are fully removed before the first warmup.
      let disabled;
      try { await command(engine.view.id, 'Debugger.getScriptSource', { scriptId: liveSdk.scriptId }); } catch (error) { disabled = String(error); }
      assert.match(disabled ?? '', /Debugger agent is not enabled/); leg.formalDebuggerDisabled = true;
      leg.measurements = [];
      for (const size of inspectorPerformanceScales) for (let round = -1; round < inspectorPerformanceRounds; round++) {
        for (const step of inspectorPerformanceSteps(size)) {
          leg.pending = `${size}/${round}/${step.id}`; await save();
          const before = await listener('checkpoint'), operation = await apply(step.patch);
          const after = await listener('checkpoint'), state = await snapshot(), events = await listener('takeEvents');
          const evidence = { routed, before, after, rows: state.rows, events };
          const timing = auditInspectorPerformanceStep(step, result.submissions.at(-1), evidence);
          const file = `leg-${index}-scale-${size}-round-${round}-${step.id}.json`;
          await writeEvidence(file, { ...evidence, operation, timing });
          leg.measurements.push({ size, round, operation: step.id, submission: operation.id, file, timing });
          delete leg.pending; await save();
        }
      }
    } else {
    async function exercise(id, action, validate, expectedCommand) {
      if (Object.hasOwn(rowStages, id)) expectedRows = rowStages[id];
      leg.pending = id; await save(); const before = await listener('checkpoint');
      if (nativeReadiness && id === 'dynamic-style') {
        leg.readinessArmed = await view(`globalThis[${JSON.stringify(readinessKey)}].arm()`);
        assert.equal(leg.readinessArmed.armed, true); assert.equal(leg.readinessArmed.ready, false);
        assert.equal(leg.readinessArmed.events, 0); assert.equal(leg.readinessArmed.signal, null);
        assert(leg.readinessArmed.armedAt >= before.at); await save();
      }
      const operation = await action();
      const state = await snapshot(), after = await listener('checkpoint'), events = await listener('takeEvents');
      const file = `leg-${index}-${id}.json`;
      const readiness = nativeReadiness ? await readinessCheckpoint() : undefined;
      await writeEvidence(file, { before, operation, expectedRows: structuredClone(expectedRows), state, after, events, readiness });
      if (nativeReadiness) {
        assert.equal(readiness.ready, true); assert.equal(readiness.events, 1); assert.equal(readiness.ignored, 0);
        assert.equal(readiness.originalResolverUnchanged, true); assert.equal(readiness.attached, cancellableReadiness);
        if (cancellableReadiness) assert(readiness.originalPromiseUnchanged && readiness.pending === 0 && readiness.active === 0);
      }
      leg.pendingEvidence = file; await save();
      const groups = groupInspectorListenerEvents(events);
      const commands = [...new Set(groups.map(g => g[0].shape.command))];
      if (!boundedRoute) {
        assert(groups.length > 0, id + ': no real listener calls');
        if (expectedCommand) assert(commands.includes(expectedCommand), id + ': missing ' + expectedCommand);
      } else {
        assert.deepEqual(events, []); assert.equal(after.state.failures, 0); assert.equal(after.state.activeCalls, 0);
        if (routed && !['publish-extra-shape', 'publish-after-fallback'].includes(id)) {
          assert.equal(after.state.enabled, true); assert(after.state.calls > before.state.calls);
          if (expectedCommand === 'PC13') assert(after.state.skipped > before.state.skipped);
        }
      }
      for (const g of groups) for (const event of g) assert.equal(event.skipped,
        routed && event.eligible && event.slot !== forward, id + ': route mismatch');
      assert.deepEqual(state.rows, expectedRows, id + ': complete row projection'); validate(state, operation);
      leg.cases.push({ id, file, commands, groups: groups.length, skipped: events.filter(e => e.skipped).length });
      delete leg.pending; delete leg.pendingEvidence; await save();
    }
    await exercise('dynamic-style', () => apply({ label: 'styled', tone: 'cool', color: '#654321', width: 123,
      rows: [{ id: 'a', text: 'alpha', height: 31, color: '#aabbcc' }, { id: 'b', text: 'beta', height: 37, color: '#112233' }] }), s => {
      assert.equal(s.text, 'styled'); assert.equal(s.color, 'rgb(101, 67, 33)'); assert.equal(s.width, '123px');
      assert.equal(s.background, 'rgb(200, 220, 240)'); assert.equal(s.rows.length, 2);
      assert.equal(s.rows[0].color, 'rgb(170, 187, 204)'); assert.equal(s.rows[1].height, '37px');
    }, 'PC13');
    await exercise('leaf-style', () => apply({ 'rows[0].height': 43, 'rows[0].text': 'changed', visible: false }), s => {
      assert.equal(s.rows[0].height, '43px'); assert.equal(s.rows[0].text, 'changed'); assert.equal(s.conditional, null);
    }, 'PC13');
    await exercise('reorder-show', () => apply({ visible: true, label: 'rebuilt',
      rows: [{ id: 'b', text: 'beta', height: 37, color: '#112233' }, { id: 'a', text: 'changed', height: 43, color: '#aabbcc' }] }), s => {
      assert.deepEqual(s.rows.map(e => e.key), ['b', 'a']); assert.equal(s.conditional, 'rebuilt');
    }, 'PC13');
    await exercise('event', async () => {
      await dispatch('PC8', { eventName: eventKey, data: { value: index } });
      const events = await view(`globalThis[${JSON.stringify(sinkKey)}].events`);
      return { events };
    }, (_s, op) => { assert.equal(op.events.length, index + 1); assert.deepEqual(op.events.at(-1).data, { value: index }); }, 'PC8');
    const extraShape = async () => { await exercise('publish-extra-shape', async () => {
      await dispatch('PC13', { data: { eventName: publishKey, data: { value: index }, webviewId: engine.logical.pageId } }, { extra: true });
      const publishes = await view(`globalThis[${JSON.stringify(sinkKey)}].publishes`);
      return { publishes };
    }, (_s, op) => { assert.equal(op.publishes.length, boundedRoute ? index * 2 + 1 : index + 1);
      assert.deepEqual(op.publishes.at(-1).data, { value: index }); }, 'PC13'); };
    if (!boundedRoute) await extraShape();
    await exercise('background-color', () => mini.callWxMethod('setBackgroundColor', { backgroundColor: '#2468ac' }),
      s => assert.equal(s.pullBackground, 'rgb(36, 104, 172)'), 'PC4');
    await exercise('background-light', () => mini.callWxMethod('setBackgroundTextStyle', { textStyle: 'light' }),
      s => assert(s.pullImage?.startsWith('url(')), 'PC5');
    await exercise('pull-start', () => mini.callWxMethod('startPullDownRefresh', {}),
      s => assert.equal(s.pullMargin, '50px'), 'PC3');
    await exercise('pull-stop', () => mini.callWxMethod('stopPullDownRefresh', {}),
      s => assert.equal(s.pullMargin, '0px'), 'PC2');
    await exercise('auto-assert-on', () => dispatch(assertCommand, { assertMode: 'selector', callbackID: owner + index + '-on' }),
      s => assert.equal(s.recorder, 'selector'), assertCommand);
    await exercise('auto-assert-off', () => dispatch(assertCommand, { assertMode: initial.recorder, callbackID: owner + index + '-off' }),
      s => assert.equal(s.recorder, initial.recorder), assertCommand);
    if (!nonIB) {
    if (ibService) await exercise('ib-service-disabled', () => dispatch(ibCommands.IBSERVICE_PUBLISH,
      { eventName: result.ibServiceContract.events.HOVER_NODE, data: { nodeId: 'body' } }),
      s => { assert.equal(s.ib.enabled, false); assert.deepEqual(s.ibService, result.initialIBService); }, ibCommands.IBSERVICE_PUBLISH);
    await exercise('ib-select-on', () => dispatch(ibCommands.IB_SETUP_SELECT_MODE, { enable: true, multiple: true }),
      s => { assert.equal(s.ib.enabled, true); assert.equal(s.ib.select, true); }, ibCommands.IB_SETUP_SELECT_MODE);
    if (ibService) {
      const actions = [
        ['ib-service-hover', 'HOVER_NODE', s => {
          assert.equal(s.ibService.hoveredId, 'body'); assert.equal(s.ibService.hoveredBody, true);
          assert.equal(s.ibService.selectedId, ''); assert.deepEqual(s.ibService.selectedNodes, []);
        }],
        ['ib-service-select', 'SELECT_NODE', s => {
          assert.equal(s.ibService.selectedId, 'body'); assert.equal(s.ibService.selectedBody, true);
          assert.deepEqual(s.ibService.selectedNodes, [{ nodeId: 'body', nodeIndex: 0 }]);
        }],
        ['ib-service-unselect', 'UNSELECT_NODE', s => {
          assert.equal(s.ibService.selectedId, ''); assert.equal(s.ibService.selectedBody, false);
          assert.deepEqual(s.ibService.selectedNodes, []);
        }],
        ['ib-service-unhover', 'UNHOVER_NODE', s => {
          assert.equal(s.ibService.hoveredId, ''); assert.equal(s.ibService.hoveredBody, false);
        }],
      ];
      for (const [id, event, validate] of actions) await exercise(id, () => dispatch(ibCommands.IBSERVICE_PUBLISH,
        { eventName: result.ibServiceContract.events[event], data: { nodeId: 'body', origin: 'remote' } }), s => {
          assert(s.ib.enabled && s.ib.select && s.ibService.overlayAttached);
          assert.equal(s.ibService.bodyKey, 'body'); validate(s);
        }, ibCommands.IBSERVICE_PUBLISH);
    }
    await exercise('ib-enabled-style', () => apply({ color: '#abcdef', width: 147 }),
      s => { assert.equal(s.ib.enabled, true); assert.equal(s.color, 'rgb(171, 205, 239)'); assert.equal(s.width, '147px'); }, 'PC13');
    await exercise('ib-select-off', () => dispatch(ibCommands.IB_SETUP_SELECT_MODE, { enable: false, multiple: false }),
      s => assert.equal(s.ib.enabled, false), ibCommands.IB_SETUP_SELECT_MODE);
    await exercise('ib-extend-on', () => dispatch(ibCommands.IB_SETUP_SELECT_EXTEND, { enable: true }),
      s => { assert.equal(s.ib.enabled, true); assert.equal(s.ib.extend, true); }, ibCommands.IB_SETUP_SELECT_EXTEND);
    await exercise('ib-extend-off', () => dispatch(ibCommands.IB_SETUP_SELECT_EXTEND, { enable: false }),
      s => { assert.equal(s.ib.enabled, false); assert.equal(s.ib.extend, false); }, ibCommands.IB_SETUP_SELECT_EXTEND);
    }
    await exercise('background-restore', () => mini.callWxMethod('setBackgroundColor', { backgroundColor: '#ffffff' }),
      s => assert.equal(s.pullBackground, 'rgb(255, 255, 255)'), 'PC4');
    await exercise('text-style-restore', () => mini.callWxMethod('setBackgroundTextStyle', { textStyle: 'dark' }),
      s => assert(s.pullImage?.startsWith('url(')), 'PC5');
    await exercise('clear', () => apply({ label: 'initial', tone: 'warm', color: '#123456', width: 80, visible: true, rows: [] }),
      s => { assert.equal(s.rows.length, 0); assert.equal(s.text, 'initial'); }, 'PC13');
    if (boundedRoute) {
      await extraShape();
      leg.fallback = await listener('checkpoint');
      assert.equal(leg.fallback.state.enabled, false); assert.equal(leg.fallback.state.restored, true);
      assert.equal(leg.fallback.state.reason, routed ? 'unsupported-call' : 'disabled');
      await exercise('publish-after-fallback', async () => {
        await dispatch('PC13', { data: { eventName: publishKey, data: { value: index, afterFallback: true }, webviewId: engine.logical.pageId } });
        return { publishes: await view(`globalThis[${JSON.stringify(sinkKey)}].publishes`) };
      }, (_s, op) => { assert.equal(op.publishes.length, index * 2 + 2);
        assert.deepEqual(op.publishes.at(-1).data, { value: index, afterFallback: true }); }, 'PC13');
      assert.deepEqual((await listener('checkpoint')).state, leg.fallback.state);
    }
    }
    if (nativeReadiness) {
      leg.readinessRestored = await view(`(()=>{
        const key=${JSON.stringify(readinessKey)},value=globalThis[key].restore();delete globalThis[key];
        return{...value,keyAbsent:!Object.hasOwn(globalThis,key)}})()`);
      assert(leg.readinessRestored.restored && leg.readinessRestored.originalPromiseRestored
        && leg.readinessRestored.originalResolverUnchanged && leg.readinessRestored.keyAbsent && !leg.readinessRestored.attached);
      leg.originalReadinessAfter = await promiseState(); assert.equal(leg.originalReadinessAfter, 'pending');
    }
    leg.restored = await listener('restore'); assert.equal(leg.restored.restored, true);
    if (scopedRoute) {
      leg.scopeCancellation = checked(await command(engine.view.id, 'Runtime.callFunctionOn', { objectId: acquired.handle,
        returnByValue: true, functionDeclaration: `function(slot,environment){
          const references=this._cmdListeners.get('51').slice(),abort=new AbortController();
          const route=(${installScopedInspectorRoute})(this,{enabled:true,environment,listeners:references,publisherSlot:slot,
            target:globalThis,signal:abort.signal},${installInspectorPC13Route});const before=route.state();abort.abort();
          return{before,after:route.state(),exactReferencesRestored:references.every((fn,i)=>this._cmdListeners.get('51')[i]===fn)}}`,
        arguments: [{ value: forward }, { value: result.environment }] })).value;
      assert(leg.scopeCancellation.before.enabled && leg.scopeCancellation.after.restored
        && !leg.scopeCancellation.after.enabled && !leg.scopeCancellation.after.attached && leg.scopeCancellation.exactReferencesRestored);
    }
    await command(engine.view.id, 'Runtime.releaseObject', { objectId: observer }); observer = null;
    leg.pidsAfter = await pidSnapshot(); assert.deepEqual(leg.pidsAfter, result.pidsBefore);
    await writeEvidence(`leg-${index}-binding.json`, { start: leg.bindingStart, binding: leg.binding, events: leg.bindingEvents, bindings: leg.bindings });
    delete leg.bindingEvents; await save();
  }
  result.bridgeCleanup = [];
  for (const [method, key, callback] of [['on', eventKey, 'event'], ['subscribe', publishKey, 'publish']]) {
    const fn = checked(await command(engine.view.id, 'Runtime.evaluate', { expression: `globalThis[${JSON.stringify(sinkKey)}].${callback}`, objectGroup: group }));
    const cleanup = checked(await command(engine.view.id, 'Runtime.callFunctionOn', { objectId: bridgeRegistries[method], returnByValue: true,
      functionDeclaration: `function(key,fn,method){const entry=this[key];
        if(method==='on'?entry!==fn:!Array.isArray(entry)||entry.length!==1||entry[0]!==fn)throw Error('Owned bridge entry changed');
        delete this[key];return{method,absent:!Object.hasOwn(this,key)}}`,
      arguments: [{ value: key }, { objectId: fn.objectId }, { value: method }] })).value;
    assert.equal(cleanup.absent, true); result.bridgeCleanup.push(cleanup);
  }
  result.sinkRemoved = await view(`delete globalThis[${JSON.stringify(sinkKey)}]&&!Object.hasOwn(globalThis,${JSON.stringify(sinkKey)})`);
  assert.equal(result.sinkRemoved, true);
  await command(engine.view.id, 'Runtime.releaseObjectGroup', { objectGroup: group }); result.handlesReleased = true;
  result.final = await snapshot();
  if (ibService) assert.deepEqual(result.final.ibService, result.initialIBService);
  assert.equal(result.final.recorder, initial.recorder); assert.deepEqual(result.final.ib, initial.ib); assert.equal(result.final.rows.length, 0);
  disabledError = null;
  try { await command(engine.view.id, 'Debugger.getScriptSource', { scriptId: liveSdk.scriptId }); }
  catch (error) { disabledError = String(error); }
  assert.match(disabledError ?? '', /Debugger agent is not enabled/); result.finalDebuggerDisabled = true;
  result.pidsAfter = await pidSnapshot(); assert.deepEqual(result.pidsAfter, result.pidsBefore); assert.deepEqual(result.exceptions, []);
  if (performanceOnly) { result.observationAfter = await observation(); assert.deepEqual(result.observationAfter, result.observationBefore); }
  await verifyHashes(root, result.inputs); await verifyHashes(result.project.project, result.project.projectHashes);
  await verifyHashes(path.join(run.results, 'sources'), result.inputs); await verifyHashes(run.results, result.artifacts);
  result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
finally { mini?.disconnect(); await save(); console.log(JSON.stringify({ directory: run.results, state: result.state,
  legs: result.legs.map(l => ({ routed: l.routed, cases: l.cases.length, pending: l.pending })), error: result.error })); }
