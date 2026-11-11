import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import { buildInspectorRecordReplayProject } from './build-inspector-record-replay.mjs';
import { acquireInspectorViewService } from './inspector-view-listeners.mjs';
import { bindInspectorRecordRoute, auditInspectorRecordRoute, probeInspectorRouteOwnership } from './inspector-record-route.mjs';
import { installInspectorPC13Route } from './experimental/inspector-pc13-route.mjs';
import { bounded, current, navigate } from './wechat-appservice.mjs';
import { openWeChatProject, runWeChatCli } from './shared/wechat-launch.mjs';
import { requireWeChatCliSuccess } from './shared/wechat-cli-control.mjs';
import { prepareWeChatProject, sealWeChatProject, verifyWeChatBuild } from './shared/wechat-evidence.mjs';
import { readWeChatComponentEngine } from './shared/wechat-component-engine.mjs';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), port = Number(process.argv[2]), routeSource = process.argv[3];
assert(Number.isInteger(port) && port > 0 && port < 65536 && routeSource);
assert(process.argv[4] === undefined || process.argv[4] === '--prepare-only');
const prepareOnly = process.argv[4] === '--prepare-only';
assert(!process.env.WECHAT_CONNECT, 'Lifecycle must launch a fresh fixture, never reuse a failed scene');
assert(!prepareOnly || !process.env.WECHAT_SKIP_BUILD, 'Preparation must build a new fixture');
const run = runPaths(root, 'inspector-route-lifecycle'); await reserveRun(run);
const result = { state: 'running', port, routeSource, documents: [], exceptions: [],
  limits: 'Owned two-page native WXML fixture. Caller explicitly deactivates before navigation, binds all six listeners again in the new document, and checks controlled ownership loss. Not automatic navigation cancellation, physical input, full IDE, public-runtime input, stable performance or default enablement.' };
const save = () => writeFile(path.join(run.results, 'probe.json'), JSON.stringify(result, null, 2) + '\n');
const sha = s => createHash('sha256').update(s).digest('hex');
let mini;
const service = async (name, method, ...args) => JSON.parse(await bounded(mini.evaluate(async (name, method, args) =>
  JSON.stringify({ value: await top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', name, method, ...args) }), name, method, args), method)).value;
const checked = response => { assert(!response.exceptionDetails, JSON.stringify(response.exceptionDetails)); return response.result; };
const witness = async () => {
  const snapshot = await service('IProxyService', 'getWebContentsSnapshot');
  return Promise.all(snapshot.map(async t => ({ id: t.id, url: t.url,
    pid: await service('IWebviewManagerServiceMain', 'getProcessId', t.id) })));
};
try {
  const route = JSON.parse(await readFile(routeSource)); assert.equal(route.state, 'complete'); await verifyHashes(root, route.inputs);
  const context = JSON.parse(await readFile(route.source)), preload = JSON.parse(await readFile(context.preloadSource));
  const webview = context.runtimeSources.find(s => s.url.includes('/__dev__/WAWebview.js?'));
  const sdk = await readFile(route.runtimeSource.file, 'utf8'), preloadCode = await readFile(preload.runtime.sourceFile, 'utf8');
  const webviewCode = await readFile(webview.file, 'utf8');
  assert.equal(sha(sdk), 'a24f76aae046edfa52ada63ce7805ef2497d6f9ec88941456483a3c971da331b');
  assert.equal(sha(preloadCode), preload.runtime.sha256); assert.equal(sha(webviewCode), webview.sha256);
  result.project = await prepareWeChatProject(root, run, async project => {
    await buildInspectorRecordReplayProject(project);
    const manifest = JSON.parse(await readFile(path.join(project, 'benchmark-build.json')));
    await cp(path.join(project, 'miniprogram/pages/flat-local'), path.join(project, 'miniprogram/pages/route-next'), { recursive: true, errorOnExist: true });
    const file = path.join(project, 'miniprogram/app.json'), config = JSON.parse(await readFile(file));
    assert(!config.pages.includes('pages/route-next/index')); config.pages.push('pages/route-next/index');
    await writeFile(file, JSON.stringify(config, null, 2) + '\n');
    await sealWeChatProject(root, project, { ...manifest.inputs,
      ...await hashFiles(root, ['benchmarks/probe-inspector-route-lifecycle.mjs']) });
  });
  result.inputs = await hashFiles(root, [...new Set([...Object.keys(result.project.buildInputs), routeSource,
    route.runtimeSource.file, route.source, context.preloadSource, preload.runtime.sourceFile, webview.file,
    'benchmarks/probe-inspector-route-lifecycle.mjs', 'benchmarks/inspector-record-route.mjs',
    'benchmarks/inspector-view-listeners.mjs', 'benchmarks/inspector-listener-bindings.mjs',
    'benchmarks/inspector-pc13-consumer-probe.mjs', 'benchmarks/experimental/inspector-pc13-route.mjs',
    'benchmarks/build-inspector-record-replay.mjs', 'benchmarks/wechat-appservice.mjs'])]);
  for (const file of Object.keys(result.inputs)) {
    const target = path.join(run.results, 'sources', file); await mkdir(path.dirname(target), { recursive: true });
    await cp(file, target, { force: false, errorOnExist: true });
  }
  await save();
  if (prepareOnly) {
    result.preparation = [];
    for (const name of ['flat-local', 'route-next']) {
      let definition;
      const context = vm.createContext({ Page: value => { definition = value; } });
      vm.runInContext(await readFile(path.join(result.project.project, `miniprogram/pages/${name}/index.js`), 'utf8'), context);
      let callback;
      const page = Object.assign({}, definition, { data: structuredClone(definition.data), setData(patch, done) {
        Object.assign(this.data, structuredClone(patch)); callback = done;
      } });
      definition.onReady.call(page); assert(page.__renderReady);
      definition.recordTap.call(page, { type: 'tap', target: { id: 'record-tap' } });
      assert.equal(page.__recordJobs.length, 1); assert.equal(page.__recordJobs[0].state, 'pending'); assert(callback);
      callback(); assert.equal(page.__recordJobs[0].state, 'complete'); assert.equal(page.data.tapCount, 1);
      result.preparation.push({ page: name, actualArtifactExecuted: true, nativeCallbackAwaited: true });
    }
    await verifyHashes(root, result.inputs); await verifyHashes(path.join(run.results, 'sources'), result.inputs);
    await verifyHashes(result.project.project, result.project.projectHashes);
    result.state = 'complete'; completeRun(run);
  } else {
  result.launch = requireWeChatCliSuccess(await runWeChatCli(['auto', '--project', result.project.project, '--auto-port', String(port), '--trust-project'], 'Open route lifecycle fixture'));
  mini = await openWeChatProject({ project: result.project.project, port, buildId: result.project.buildId, open: false });
  mini.on('exception', error => result.exceptions.push(String(error)));
  await verifyWeChatBuild(mini, result.project.buildId, bounded); await navigate(mini, '/pages/flat-local/index');
  result.targetsBefore = await witness();
  for (const routeName of ['pages/flat-local/index', 'pages/route-next/index']) {
    if (result.documents.length) {
      assert(result.documents.at(-1).route.restored.exactReferencesRestored);
      result.navigationRequested = true; await save();
      await bounded(mini.callWxMethod('navigateTo', { url: '/' + routeName }), 'Navigate after exact route restoration');
      let ready = false;
      for (let i = 0; i < 100; i++) {
        const page = await current(mini);
        if (page?.route === routeName && page.ready) { ready = true; break; }
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      assert(ready, 'Second native page must become ready');
    }
    const d = { routeName, polls: [], route: {} }; result.documents.push(d); await save();
    const engine = d.engine = await readWeChatComponentEngine(mini, result.project.project, result.project.buildId);
    assert.equal(engine.logical.framework, 'exparser'); assert.equal(engine.nativeView.framework, 'exparser');
    const command = (method, params = {}) => service('IWebviewManagerServiceMain', 'sendDebuggerCommand', engine.view.id, method, params);
    const ui = async expression => checked(await service('IWebviewManagerServiceMain', 'sendDebuggerCommand', engine.ui.id, 'Runtime.evaluate',
      { expression, returnByValue: true, awaitPromise: true })).value;
    const view = async expression => checked(await command('Runtime.evaluate', { expression, returnByValue: true })).value;
    d.pids = Object.fromEntries(await Promise.all(['app', 'view', 'ui'].map(async k => [k, await service('IWebviewManagerServiceMain', 'getProcessId', engine[k].id)])));
    assert(Object.values(d.pids).every(pid => pid > 0));
    d.document = await view(`({url:document.URL,timeOrigin:performance.timeOrigin,connected:document.body.isConnected,
      patched:!!uiRecorder.originEventDispatch,stopped:uiRecorder.isStop})`);
    assert(d.document.connected && !d.document.patched && !d.document.stopped);
    let disabled;
    try { await command('Debugger.getScriptSource', { scriptId: preload.scriptId }); } catch (error) { disabled = String(error); }
    assert.match(disabled ?? '', /Debugger agent is not enabled/);
    const captured = await ui(`(async()=>{
      const b='/Applications/wechatwebdevtools.app/Contents/Resources/app.asar/js/';
      const s=require(b+'9eee66f818065fa6881814a83bcfe0cf.js').default(require(b+'4e21599cebc2825cfb5c6be748ef7f74.js').IWebviewManagerServiceMain);
      const scripts=[],event=await s.onDynamicEvent(${engine.view.id},'debuggerMessage');
      const sub=event(e=>{if(e.method==='Debugger.scriptParsed'&&(e.params.url.endsWith('/extensions/pageframe/index.js')||e.params.url.endsWith('/__dev__/jsdebug.js')||e.params.url.endsWith('/extensions/inject/preload/electron/index.js')||e.params.url.includes('/__dev__/WAWebview.js?')))scripts.push(e.params)});
      let owned=false,disabled=false,disposed=false;
      try{await s.sendDebuggerCommand(${engine.view.id},'Debugger.enable',{});owned=true;await new Promise(r=>setTimeout(r,100));
        for(const script of scripts)script.source=(await s.sendDebuggerCommand(${engine.view.id},'Debugger.getScriptSource',{scriptId:script.scriptId})).scriptSource;
      }finally{try{if(owned){await s.sendDebuggerCommand(${engine.view.id},'Debugger.disable',{});disabled=true}}finally{await sub.dispose();disposed=true}}
      return{scripts,disabled,disposed}})()`);
    d.discovery = { ...captured, scripts: captured.scripts.map(({ source, ...meta }) => ({ ...meta, sha256: sha(source) })) };
    await save(); assert(captured.disabled && captured.disposed); assert.equal(captured.scripts.length, 3);
    assert.deepEqual(captured.scripts.map(s => sha(s.source)).sort(), [sha(sdk), sha(preloadCode), sha(webviewCode)].sort());
    const livePreload = captured.scripts.find(s => s.source === preloadCode), liveSDK = captured.scripts.find(s => s.source === sdk);
    const offset = preloadCode.indexOf('onMessage(e,t){const n=this._cmdListeners.get(e)||[];'); assert(offset > 0);
    const lines = preloadCode.slice(0, offset + 'onMessage(e,t){'.length).split('\n');
    const owner = '__solidMiniLifecycle_' + randomUUID().replaceAll('-', '');
    d.acquisition = await ui(`(${acquireInspectorViewService})(${JSON.stringify({ viewId: engine.view.id, key: owner, cmd: owner + '-acquire',
      group: owner, source: preloadCode, location: { scriptId: livePreload.scriptId, lineNumber: lines.length - 1, columnNumber: lines.at(-1).length } })})`);
    const acquired = d.acquisition; await save(); assert.deepEqual(acquired.errors, []); assert(acquired.sourceMatched && acquired.initialDebuggerDisabled && acquired.handle);
    for (const field of ['breakpointRemoved', 'debuggerRestoredDisabled', 'subscriptionDisposed']) assert(acquired.cleanup[field]);
    const control = await bindInspectorRecordRoute({ command, ui, handle: acquired.handle, group: owner,
      viewId: engine.view.id, scriptId: liveSDK.scriptId, sdk, route, owner, result: d.route, save });
    const page = await bounded(mini.currentPage(), 'Read lifecycle native page');
    await bounded(page.callMethod('recordTap', { type: 'tap', target: { id: 'record-tap' } }), 'Update real native page');
    let complete = false;
    for (let i = 0; i < 100; i++) {
      const poll = { business: await bounded(page.callMethod('recordStatus'), 'Read lifecycle callback'),
        dom: await view(`({tap:document.getElementById('record-tap').textContent,input:document.getElementById('record-value').textContent})`),
        route: await control.checkpoint() }; d.polls.push(poll); await save();
      assert(poll.business.jobs.length <= 1); assert(poll.route.state.enabled);
      if (poll.business.jobs[0]?.state === 'complete' && poll.dom.tap === 'taps:1') { complete = true; break; }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert(complete, 'Native callback and DOM must complete before deactivation');
    d.route.restored = await control.restore();
    d.contract = auditInspectorRecordRoute(d.route, d.polls.map(p => p.route)); await save();
    d.ownership = checked(await command('Runtime.callFunctionOn', { objectId: acquired.handle, returnByValue: true,
      functionDeclaration: `function(slot,topic){return (${probeInspectorRouteOwnership})(this,${installInspectorPC13Route},topic,slot)}`,
      arguments: [{ value: d.route.publisherSlot }, { value: owner + '-ownership-topic' }] })).value;
    assert(d.ownership.foreignUntouched && d.ownership.ownedMutationRestored);
    d.final = await view(`({keys:Object.keys(globalThis).filter(k=>k.startsWith('__solidMiniLifecycle_')),
      patched:!!uiRecorder.originEventDispatch,stopped:uiRecorder.isStop,tap:document.getElementById('record-tap').textContent})`);
    assert.deepEqual(d.final, { keys: [], patched: false, stopped: false, tap: 'taps:1' });
    await command('Runtime.releaseObjectGroup', { objectGroup: owner }); d.handlesReleased = true;
    disabled = null;
    try { await command('Debugger.getScriptSource', { scriptId: liveSDK.scriptId }); } catch (error) { disabled = String(error); }
    assert.match(disabled ?? '', /Debugger agent is not enabled/); d.finalDebuggerDisabled = true; await save();
  }
  result.targetsAfter = await witness();
  result.business = JSON.parse(await bounded(mini.evaluate(() => JSON.stringify(getCurrentPages().map(p => ({ route: p.route, data: p.data, jobs: p.__recordJobs })))), 'Read both restored pages'));
  assert.equal(result.business.length, 2); assert.deepEqual(result.exceptions, []);
  await verifyHashes(root, result.inputs); await verifyHashes(path.join(run.results, 'sources'), result.inputs);
  await verifyHashes(result.project.project, result.project.projectHashes);
  result.state = 'complete'; completeRun(run);
  }
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
finally { mini?.disconnect(); await save(); console.log(JSON.stringify({ directory: run.results, state: result.state,
  documents: result.documents.map(d => ({ route: d.routeName, restored: d.route.restored?.restored, ownership: d.ownership?.ownedMutationRestored })), error: result.error })); }
