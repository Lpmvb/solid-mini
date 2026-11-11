import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import { installInspectorNativeReadiness } from './inspector-native-readiness.mjs';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), source = path.relative(root, path.resolve(process.argv[2]));
const run = runPaths(root, 'inspector-native-readiness-analysis'); await reserveRun(run);
const result = { state: 'running', source,
  limits: 'Pinned source extraction and controlled execution of the actual SDK receiver/event code plus the diagnostic adapter. Not a live SDK, complete IB, native scheduler timing, performance, or default enablement result.' };
try {
  const context = JSON.parse(await readFile(source)); assert.equal(context.state, 'complete');
  const webview = context.runtimeSources.find(s => s.url.includes('/__dev__/WAWebview.js?'));
  const sdk = context.runtimeSources.find(s => s.url.endsWith('/__dev__/jsdebug.js'));
  const code = await readFile(webview.file, 'utf8'), sdkCode = await readFile(sdk.file, 'utf8');
  const sha = s => createHash('sha256').update(s).digest('hex');
  assert.equal(sha(code), 'e804cf9f7e53df29a1ab88b133fc401434e8f52805b533a97add505db52b2721');
  assert.equal(sha(sdkCode), 'a24f76aae046edfa52ada63ce7805ef2497d6f9ec88941456483a3c971da331b');
  const receiver = '(t=>{a(),et.task((function*(){try{for(var i=0;i<t.length;i+=1)yield e(t[i]);wx.triggerPageReRender()}catch(e){Reporter.errorReport({key:"webviewSDKScriptError",error:e})}}))})';
  const start = code.indexOf('triggerPageReRender(){'); assert(start > 0);
  const end = code.indexOf(',onPageReRender(e)', start); assert(end > start && end - start < 500);
  const trigger = code.slice(start, end);
  const snippets = { receiver: 'Je.onRecv(' + receiver + ')', trigger,
    root: '"BODY"===e.tagName&&(window.__DOMTree__=e.__wxElement)',
    legacy: 'onFinished(){wx.triggerPageReRender(),this._blocked.length||(Z(b.SET_DATA_CALLBACK,' };
  result.sourceContract = Object.fromEntries(Object.entries(snippets).map(([key, text]) => {
    assert.equal(code.split(text).length - 1, 1, key); return [key, { offset: code.indexOf(text), text }];
  }));
  assert.equal(sdkCode.split('this._isRenderReadyPromiseResolve()').length - 1, 1);
  assert(sdkCode.includes('e===l.SYNC_EVENT_NAME.SET_DATA_CALLBACK&&this._isRenderReadyPromiseResolve()'));
  const between = (startText, endText) => {
    const start = sdkCode.indexOf(startText); assert(start >= 0);
    const end = sdkCode.indexOf(endText, start + startText.length); assert(end > start);
    return { offset: start, text: sdkCode.slice(start, end) };
  };
  const registration = between('this.registerWebviewMessage=e=>', ',this._allExtend=');
  const service = between('handleServiceMessage(e={})', 'updateStyle(e)');
  const eventNames = between('t.PAGE_HANDLER_EVENT={', ',t.ENABLE_INVOKE_API_MAP=');
  result.ibServiceSource = { registration, service, eventNames };
  result.ibServiceControls = [];
  for (const [enabled, eventName, expectedMethod] of [
    [false, 'hovernode', null], [true, 'hovernode', 'hoverNode'], [true, 'selectnode', 'selectNode'],
    [true, 'unselectnode', 'unSelectNode'], [true, 'unhovernode', 'unHover'], [true, 'unknown', null],
  ]) {
    const methods = [], queries = [], body = { tagName: 'BODY' };
    const context = vm.createContext({ enabled, eventName, body,
      d: { getNodeById(id) { queries.push(id); assert.equal(id, 'body'); return body; } },
      observe(method, target, origin) { methods.push({ method, body: target === body, origin }); },
      E: { EPageframeCMD: { IB_SETUP_SELECT_MODE: 'PC11', IB_SETUP_SELECT_EXTEND: 'PC12', IBSERVICE_PUBLISH: 'PC10' } } });
    vm.runInContext(`const l={PAGE_HANDLER_EVENT:(${eventNames.text.slice('t.PAGE_HANDLER_EVENT='.length)})};
      const ib={_enabled:enabled,${service.text},
        hoverNode(node){observe('hoverNode',node)},selectNode(node,origin){observe('selectNode',node,origin)},
        unSelectNode(node,origin){observe('unSelectNode',node,origin)},unHover(){observe('unHover')},
        setupSelectMode(){throw Error('Wrong command')},setupAllExtend(){throw Error('Wrong command')}};
      (function(){${registration.text}}).call(ib);
      ib.registerWebviewMessage({command:'PC10',data:{eventName,data:{nodeId:'body',origin:'remote'}}});`, context);
    assert.equal(queries.length, enabled ? 1 : 0);
    assert.equal(methods.length, expectedMethod ? 1 : 0);
    if (expectedMethod) {
      assert.equal(methods[0].method, expectedMethod);
      assert.equal(methods[0].body, expectedMethod !== 'unHover');
      assert.equal(methods[0].origin, ['selectNode', 'unSelectNode'].includes(expectedMethod) ? 'remote' : undefined);
    }
    result.ibServiceControls.push({ enabled, eventName, methods, queries });
  }
  result.controlled = [];
  for (const fail of [false, true]) {
    const listeners = new Set(), queued = [], calls = [], events = [], errors = [];
    let clock = 0, sandbox;
    const mounted = { getBackendElement: () => ({ isConnected: true, tagName: 'BODY' }) };
    const context = { __componentFramework__: 'glass-easel',
      document: { addEventListener(name, fn) { assert.equal(name, 'pageReRender'); listeners.add(fn); },
        removeEventListener(name, fn) { assert.equal(name, 'pageReRender'); listeners.delete(fn); },
        dispatchEvent(event) { events.push(event.type); for (const fn of listeners) fn(event); } },
      performance: { now: () => ++clock }, CustomEvent: class { constructor(type) { this.type = type; } },
      on: { traceBeginEvent() {}, traceEndEvent() {} }, a() { calls.push('prepare'); },
      et: { task(generator) { queued.push(generator); } },
      e(operation) { calls.push(operation); sandbox.__DOMTree__ = mounted; if (fail && operation === 'second') throw Error('Operation failed'); },
      Reporter: { errorReport(error) { errors.push({ key: error.key, message: error.error.message }); } },
    };
    sandbox = vm.createContext(context);
    vm.runInContext(`const wx={${trigger}};let originalCalls=0;
      const ib={_enabled:false,_allExtend:false,selectorService:{isSelectMode:false},
        _isRenderReadyPromise:new Promise(()=>{}),_isRenderReadyPromiseResolve:()=>{originalCalls++}};
      const original=Object.getOwnPropertyDescriptor(ib,'_isRenderReadyPromise');
      const adapter=(${installInspectorNativeReadiness})(ib);
      const receiver=${receiver};receiver(['first','second']);`, sandbox);
    assert.equal(queued.length, 1); assert.equal(events.length, 0);
    const task = queued[0]();
    assert.equal(task.next().done, false); assert.equal(events.length, 0);
    const second = task.next(); assert.equal(events.length, 0);
    assert.equal(second.done, fail);
    if (!fail) assert.equal(task.next().done, true);
    const observed = vm.runInContext('adapter.checkpoint()', sandbox);
    assert.equal(observed.ready, !fail); assert.equal(observed.events, fail ? 0 : 1);
    assert.equal(vm.runInContext('originalCalls', sandbox), 0);
    assert.deepEqual(events, fail ? [] : ['pageReRender']); assert.equal(errors.length, fail ? 1 : 0);
    vm.runInContext('adapter.restore()', sandbox);
    assert.equal(vm.runInContext("Object.keys(original).every(k=>Object.getOwnPropertyDescriptor(ib,'_isRenderReadyPromise')[k]===original[k])", sandbox), true);
    assert.equal(listeners.size, 0);
    result.controlled.push({ fail, calls, events, errors, observed, restored: true, listeners: listeners.size });
  }
  const script = 'benchmarks/analyze-inspector-native-readiness.mjs';
  result.inputs = await hashFiles(root, [source, webview.file, sdk.file, script,
    'benchmarks/inspector-native-readiness.mjs', 'benchmarks/shared/evidence.mjs']);
  for (const file of Object.keys(result.inputs)) {
    const dest = path.join(run.results, 'sources', file); await mkdir(path.dirname(dest), { recursive: true }); await cp(file, dest, { errorOnExist: true });
  }
  await verifyHashes(root, result.inputs); await verifyHashes(path.join(run.results, 'sources'), result.inputs);
  result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
finally { await writeFile(path.join(run.results, 'analysis.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ directory: run.results, state: result.state, controlled: result.controlled,
    ibServiceControls: result.ibServiceControls, error: result.error })); }
