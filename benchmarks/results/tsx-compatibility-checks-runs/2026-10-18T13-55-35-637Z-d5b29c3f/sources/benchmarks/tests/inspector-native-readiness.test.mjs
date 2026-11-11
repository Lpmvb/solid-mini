import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { installInspectorNativeReadiness } from '../inspector-native-readiness.mjs';

function fixture({ framework = 'glass-easel', addFails = false, removeFails = false } = {}) {
  const listeners = new Set();
  const context = vm.createContext({ __componentFramework__: framework, performance: { now: () => 123 },
    document: { addEventListener(name, fn) { assert.equal(name, 'pageReRender'); if (addFails) throw Error('No listener'); listeners.add(fn); },
      removeEventListener(name, fn) { assert.equal(name, 'pageReRender'); if (removeFails) throw Error('Cannot remove listener'); listeners.delete(fn); } } });
  vm.runInContext(`let calls=0;const ib={_enabled:false,_allExtend:false,selectorService:{isSelectMode:false},
    _isRenderReadyPromise:new Promise(()=>{}),_isRenderReadyPromiseResolve:()=>{calls++}};
    const original=Object.getOwnPropertyDescriptor(ib,'_isRenderReadyPromise');
    const install=${installInspectorNativeReadiness};`, context);
  return { context, listeners, run: text => vm.runInContext(text, context),
    render: () => { for (const fn of listeners) fn(); },
    mount: () => { context.__DOMTree__ = { getBackendElement: () => ({ isConnected: true, tagName: 'BODY' }) }; } };
}

test('native completion with a mounted root releases only the owned promise and restores exact state', async () => {
  const f = fixture(); f.run('const handle=install(ib)');
  const pending = f.run('ib._isRenderReadyPromise');
  let completed = false; pending.then(() => { completed = true; });
  f.render(); await Promise.resolve(); assert.equal(completed, false);
  f.mount(); await Promise.resolve(); assert.equal(completed, false, 'DOM alone is not a completion event');
  f.render(); await pending; assert.equal(completed, true); assert.equal(f.listeners.size, 0);
  const marker = f.run('handle.checkpoint()');
  assert.equal(marker.events, 2); assert.equal(marker.ignored, 1); assert.equal(marker.ready, true);
  assert.equal(f.run('calls'), 0, 'Original resolver is never called');
  f.run('handle.restore()');
  assert.equal(f.run("Object.keys(original).every(k=>Object.getOwnPropertyDescriptor(ib,'_isRenderReadyPromise')[k]===original[k])"), true);
  let originalSettled = false; f.run('original.value').then(() => { originalSettled = true; });
  await Promise.resolve(); assert.equal(originalSettled, false);
  assert.equal(f.run('handle.restore().restored'), true);
});

test('restore before readiness refuses to orphan SDK awaiters, then restores after a real completion', async () => {
  const f = fixture(); f.run('const handle=install(ib)'); const pending = f.run('ib._isRenderReadyPromise');
  let settled = false; pending.then(() => { settled = true; });
  assert.throws(() => f.run('handle.restore()'), /pending.*orphan/);
  await Promise.resolve(); assert.equal(settled, false); assert.equal(f.listeners.size, 1);
  assert.equal(f.run('ib._isRenderReadyPromise===original.value'), false);
  f.mount(); f.render(); await pending; assert.equal(settled, true);
  f.run('handle.restore()'); assert.equal(f.listeners.size, 0); assert.equal(f.run('calls'), 0);
});

test('explicit arming excludes prior native completion events and preserves the original promise', async () => {
  const f = fixture(); f.mount(); f.run('const handle=install(ib,{requireArming:true})');
  const pending = f.run('ib._isRenderReadyPromise'); let settled = false;
  pending.then(() => { settled = true; }); f.render(); await Promise.resolve();
  assert.equal(settled, false); assert.equal(f.run('handle.checkpoint().unarmedEvents'), 1);
  assert.equal(f.run('handle.checkpoint().events'), 0); assert.equal(f.run('handle.checkpoint().signal'), null);
  assert.equal(f.run('handle.arm().armed'), true); await Promise.resolve(); assert.equal(settled, false);
  assert.throws(() => f.run('handle.arm()'), /again/);
  f.render(); await pending; assert.equal(f.run('handle.checkpoint().events'), 1);
  assert.equal(f.run('handle.checkpoint().unarmedEvents'), 1); assert.equal(f.run('calls'), 0);
  f.run('handle.restore()'); assert.equal(f.run('ib._isRenderReadyPromise===original.value'), true);
});

test('arming refuses restored, foreign or active state', () => {
  for (const setup of ['ib._isRenderReadyPromise=Promise.resolve()', 'ib._enabled=true']) {
    const f = fixture(); f.run('const handle=install(ib,{requireArming:true});' + setup);
    assert.throws(() => f.run('handle.arm()'), /again|ownership|inactive/);
    assert.equal(f.run('handle.checkpoint().armed'), false);
  }
  const f = fixture(); f.mount(); f.run('const handle=install(ib,{requireArming:true});handle.arm()');
  f.render(); f.run('handle.restore()'); assert.throws(() => f.run('handle.arm()'), /again/);
});

test('restore refuses changed ownership and active IB without overwriting foreign state', () => {
  const f = fixture(); f.run('const handle=install(ib);ib._enabled=true');
  assert.throws(() => f.run('handle.restore()'), /inactive/); assert.equal(f.listeners.size, 1);
  f.run('ib._enabled=false;ib._isRenderReadyPromise=Promise.resolve(42)');
  assert.throws(() => f.run('handle.restore()'), /ownership/);
  assert.equal(f.run('handle.checkpoint().originalPromiseRestored'), false);
});

test('engine and active-mode guards run before any listener or promise changes', () => {
  for (const mode of ['exparser', 'active']) {
    const f = fixture({ framework: mode === 'active' ? 'glass-easel' : mode });
    if (mode === 'active') f.run('ib.selectorService.isSelectMode=true');
    assert.throws(() => f.run('install(ib)'), /only|inactive/);
    assert.equal(f.listeners.size, 0); assert.equal(f.run('ib._isRenderReadyPromise===original.value'), true);
  }
});

test('listener registration failure leaves the original promise intact', () => {
  const f = fixture({ addFails: true }); assert.throws(() => f.run('install(ib)'), /No listener/);
  assert.equal(f.run('ib._isRenderReadyPromise===original.value'), true); assert.equal(f.listeners.size, 0);
});

test('arming requires a mounted root and a different document cannot complete old SDK waiters', async () => {
  const f = fixture(); f.run('const handle=install(ib,{requireArming:true})');
  assert.throws(() => f.run('handle.arm()'), /Mounted root/); assert.equal(f.run('handle.checkpoint().armed'), false);
  f.mount(); f.run('handle.arm()'); const pending = f.run('ib._isRenderReadyPromise'); let settled = false;
  pending.then(() => { settled = true; }); f.mount(); f.render(); await Promise.resolve();
  assert.equal(settled, false); assert.equal(f.run('handle.checkpoint().failure'), 'document-changed');
  assert.equal(f.run('handle.checkpoint().ready'), false); assert.equal(f.listeners.size, 0);
  assert.throws(() => f.run('handle.restore()'), /pending/); assert.equal(f.run('calls'), 0);
});

test('foreign ownership at a render event is preserved and retained event callbacks stay inactive', async () => {
  const f = fixture(); f.mount(); f.run('const handle=install(ib,{requireArming:true});handle.arm()');
  const retained = [...f.listeners][0], pending = f.run('ib._isRenderReadyPromise'); let settled = false;
  pending.then(() => { settled = true; }); f.run('const foreign=Promise.resolve(42);ib._isRenderReadyPromise=foreign');
  f.render(); retained(); await Promise.resolve(); assert.equal(settled, false); assert.equal(f.listeners.size, 0);
  assert.equal(f.run('handle.checkpoint().failure'), 'ownership-changed');
  assert.equal(f.run('ib._isRenderReadyPromise===foreign'), true); assert.throws(() => f.run('handle.restore()'), /ownership/);
  const g = fixture(); g.mount(); g.run('const handle=install(ib)'); const old = [...g.listeners][0];
  g.render(); g.run('handle.restore()'); const before = JSON.stringify(g.run('handle.checkpoint()'));
  old(); assert.equal(JSON.stringify(g.run('handle.checkpoint()')), before);
});

test('listener removal failure cannot mark an unresolved replacement ready or permit restoration', async () => {
  const f = fixture({ removeFails: true }); f.mount(); f.run('const handle=install(ib)');
  let settled = false; f.run('ib._isRenderReadyPromise').then(() => { settled = true; });
  assert.doesNotThrow(() => f.render()); await Promise.resolve(); assert.equal(settled, false);
  assert.equal(f.run('handle.checkpoint().ready'), false);
  assert.equal(f.run('handle.checkpoint().failure'), 'render-check-failed');
  assert.equal(f.run('handle.checkpoint().attached'), true); assert.equal(f.listeners.size, 1);
  assert.throws(() => f.run('handle.restore()'), /pending/); assert.equal(f.run('calls'), 0);
});
