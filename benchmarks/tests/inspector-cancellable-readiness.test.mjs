import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { installCancellableInspectorReadiness } from '../experimental/inspector-cancellable-readiness.mjs';

// Execute the actual two async SDK methods, not copies of their behavior.
const receipt = JSON.parse(readFileSync(new URL('../results/inspector-sdk-listener-route-runs/2026-10-16T12-41-54-238Z-89c6352a/analysis.json', import.meta.url)));
const archive = 'benchmarks/results/inspector-route-lifecycle-runs/2026-10-17T08-15-19-320Z-cdfe813c/sources';
const sdk = readFileSync(path.join(archive, receipt.runtimeSource.file), 'utf8');
assert.equal(createHash('sha256').update(sdk).digest('hex'), 'a24f76aae046edfa52ada63ce7805ef2497d6f9ec88941456483a3c971da331b');
const start = sdk.indexOf('async setupSelectMode('), end = sdk.indexOf('hideActionTips(', start);
assert(start > 0 && end > start);
const methods = sdk.slice(start, end).replace('}async setupAllExtend(', '},async setupAllExtend(');

function fixture() {
  const events = new Map(), document = {}, window = {}, abort = new AbortController();
  const add = target => (event, fn) => {
    const key = target + ':' + event;
    if (!events.has(key)) events.set(key, new Set()); events.get(key).add(fn);
  };
  const remove = target => (event, fn) => events.get(target + ':' + event)?.delete(fn);
  document.addEventListener = add('document'); document.removeEventListener = remove('document');
  window.addEventListener = add('window'); window.removeEventListener = remove('window');
  const context = vm.createContext({ ...window, document, signal: abort.signal, performance, __componentFramework__: 'glass-easel' });
  vm.runInContext(`const trace=[]; const service={mount(){trace.push('mount')},unmount(){trace.push('unmount')}};
    const ib={${methods},_enabled:false,_allExtend:false,_isRenderReadyPromise:new Promise(()=>{}),
      _isRenderReadyPromiseResolve(){throw Error('Original resolver called')},
      selectorService:{isSelectMode:false,setSelectMode(e){this.isSelectMode=e.enable},...service},
      shortCutService:service,resizerService:service,draggerService:service,auxiliaryService:service,
      render(){trace.push('render')},remove(){trace.push('remove')},sendReady(){trace.push('ready')}};
    const original=Object.getOwnPropertyDescriptors(ib);
    const handle=(${installCancellableInspectorReadiness})(ib,{signal});
    globalThis.__DOMTree__={getBackendElement:()=>({isConnected:true,tagName:'BODY'})};`, context);
  return { abort, events, context, run: text => vm.runInContext(text, context),
    emit(event, target = 'document') { for (const fn of [...events.get(target + ':' + event) ?? []]) fn(); } };
}
const turn = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };

test('queued SDK requests cancel without settling, replacing or awaiting the original readiness promise', async () => {
  const f = fixture(); f.run('handle.arm(); const request=ib.setupSelectMode({enable:true})');
  let originalSettled = false; f.run('original._isRenderReadyPromise.value').then(() => { originalSettled = true; });
  assert.equal(f.run('handle.checkpoint().pending'), 1); assert.equal(f.run('trace.length'), 0);
  f.abort.abort(); await f.run('request'); await turn();
  assert.equal(originalSettled, false); assert.equal(f.run('handle.checkpoint().cancelled'), 1);
  assert.equal(f.run('handle.checkpoint().originalPromiseUnchanged'), true);
  assert.equal(f.run('handle.restore().restored'), true); assert.equal(f.run('trace.length'), 0);
  assert.equal(f.run('Object.keys(original).every(k=>Object.keys(original[k]).every(d=>Object.getOwnPropertyDescriptor(ib,k)[d]===original[k][d]))'), true);
});

test('only a real event after arming forwards actual SDK methods; disable and exact restore drain normally', async () => {
  const f = fixture(); f.run('const request=ib.setupSelectMode({enable:true})'); f.emit('pageReRender');
  assert.equal(f.run('handle.checkpoint().ready'), false); f.run('handle.arm()'); await turn();
  assert.equal(f.run('trace.length'), 0); f.emit('pageReRender');
  assert.equal(f.run('handle.checkpoint().active'), 1);
  assert.equal(f.run('handle.checkpoint().originalPromiseUnchanged'), true);
  assert.throws(() => f.run('handle.restore()'), /drain/); await f.run('request');
  assert.equal(f.run('ib._enabled'), true); assert.equal(f.run('trace.includes("render")'), true);
  await f.run('ib.setupSelectMode({enable:false})');
  assert.equal(f.run('ib._enabled'), false); assert.equal(f.run('handle.restore().restored'), true);
  assert.equal(f.run('ib._isRenderReadyPromise===original._isRenderReadyPromise.value'), true);
});

test('disabling before native readiness withdraws that mode only and never starts stale enable work', async () => {
  const f = fixture(); f.run('handle.arm();const select=ib.setupSelectMode({enable:true}); const extend=ib.setupAllExtend(true)');
  await f.run('ib.setupSelectMode({enable:false})'); await f.run('select');
  assert.equal(f.run('handle.checkpoint().pending'), 1); f.emit('pageReRender'); await f.run('extend');
  assert.equal(f.run('ib._allExtend'), true); assert.equal(f.run('ib.selectorService.isSelectMode'), false);
  await f.run('ib.setupAllExtend(false)'); assert.equal(f.run('handle.restore().restored'), true);
});

test('pagehide and document replacement cancel pending work; retained callbacks cannot revive it', async () => {
  for (const kind of ['hide', 'document']) {
    const f = fixture(); f.run('handle.arm(); const retained=ib.setupSelectMode; const request=ib.setupSelectMode({enable:true})');
    const retainedEvent = [...f.events.get('document:pageReRender')][0];
    if (kind === 'hide') f.emit('pagehide', 'window');
    else { f.run('globalThis.__DOMTree__={}'); f.emit('pageReRender'); }
    await f.run('request'); assert.equal(f.run('handle.checkpoint().cancelled'), 1);
    f.run('handle.restore()'); await f.run('retained.call(ib,{enable:true})'); retainedEvent(); await turn();
    assert.equal(f.run('trace.length'), 0); assert.equal(f.run('handle.checkpoint().active'), 0);
    assert([...f.events.values()].every(set => set.size === 0));
  }
});

test('foreign methods or promise ownership are not overwritten during cancellation or restore', async () => {
  for (const mutation of ['ib.setupSelectMode=()=>42', 'ib._isRenderReadyPromise=Promise.resolve(42)']) {
    const f = fixture(); f.run('handle.arm();const request=ib.setupAllExtend(true);' + mutation);
    f.emit('pageReRender'); await f.run('request');
    assert.throws(() => f.run('handle.restore()'), /ownership/); assert.equal(f.run('trace.length'), 0);
    assert.equal(f.run('handle.checkpoint().stopped'), 'ownership-or-document-changed');
  }
});

test('cancellation after SDK forwarding waits for the SDK task and still permits disabling the owned mode', async () => {
  const f = fixture(); f.run('handle.arm();const request=ib.setupSelectMode({enable:true})'); f.emit('pageReRender'); f.abort.abort();
  assert.throws(() => f.run('handle.restore()'), /drain/); await f.run('request');
  assert.equal(f.run('ib._enabled'), true); await f.run('ib.setupSelectMode({enable:false})');
  assert.equal(f.run('handle.restore().restored'), true);
  assert.equal(f.run('handle.checkpoint().completed'), 2);
});
