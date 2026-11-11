// Diagnostic opt-in only. Unlike the older Promise replacement, requests remain
// outside the SDK until a real, armed render completes. Cancellation never
// settles the SDK's original readiness promise.
export function installCancellableInspectorReadiness(ib, options) {
  'use strict';
  const { signal } = options ?? {};
  if (globalThis.__componentFramework__ !== 'glass-easel') throw Error('Glass-easel only');
  if (!signal || typeof signal.addEventListener !== 'function' || typeof signal.removeEventListener !== 'function'
    || signal.aborted) throw Error('A live cancellation signal is required');
  const key = '_isRenderReadyPromise', methods = ['setupSelectMode', 'setupAllExtend'];
  const original = Object.getOwnPropertyDescriptor(ib, key);
  const resolver = Object.getOwnPropertyDescriptor(ib, key + 'Resolve');
  const inactive = () => !ib._enabled && !ib._allExtend && !ib.selectorService.isSelectMode;
  if (!original?.writable || !Object.hasOwn(original, 'value') || !(original.value instanceof Promise)
    || typeof resolver?.value !== 'function' || !inactive()) throw Error('Unexpected inactive IB contract');
  const originals = methods.map(name => ({ name, fn: ib[name], own: Object.getOwnPropertyDescriptor(ib, name) }));
  if (originals.some(entry => typeof entry.fn !== 'function' || (entry.own && (!entry.own.configurable
    || !Object.hasOwn(entry.own, 'value'))))) throw Error('Unexpected IB method contract');
  let armed = false, ready = false, root, restored = false, stopped = null, active = 0;
  let queued = 0, completed = 0, cancelled = 0, failed = 0, attached = false, cleanupFailed = false;
  let events = 0, unarmedEvents = 0, armedAt = null, renderSignal = null;
  const pending = new Set();
  const descriptorSame = (a, b) => a && b && Reflect.ownKeys(a).length === Reflect.ownKeys(b).length
    && Reflect.ownKeys(b).every(k => a[k] === b[k]);
  const ownsPromise = () => descriptorSame(Object.getOwnPropertyDescriptor(ib, key), original)
    && descriptorSame(Object.getOwnPropertyDescriptor(ib, key + 'Resolve'), resolver);
  const owned = () => ownsPromise() && originals.every((entry, i) => {
    const descriptor = Object.getOwnPropertyDescriptor(ib, entry.name);
    return descriptorSame(descriptor, { configurable: true, enumerable: entry.own?.enumerable ?? false,
      writable: true, value: wrappers[i] });
  });
  const sameRoot = () => globalThis.__DOMTree__ === root && root?.getBackendElement?.()?.isConnected
    && root.getBackendElement().tagName === 'BODY';
  const detach = () => {
    for (const [target, event, fn] of [[document, 'pageReRender', onRender], [globalThis, 'pagehide', onHide], [signal, 'abort', onAbort]]) {
      try { target.removeEventListener(event, fn); } catch { cleanupFailed = true; }
    }
    attached = cleanupFailed;
  };
  const cancelPending = () => {
    for (const request of pending) { cancelled++; request.resolve(); }
    pending.clear();
  };
  const stop = reason => { stopped ??= reason; cancelPending(); detach(); };
  const forward = request => {
    if ((stopped && !request.disable) || !owned() || !sameRoot()) { stop(stopped ?? 'ownership-or-document-changed'); request.resolve(); cancelled++; return; }
    active++;
    let result;
    try {
      // The pinned async SDK methods capture this promise at their first await.
      // Restore it synchronously, before any SDK continuation can execute.
      Object.defineProperty(ib, key, { ...original, value: Promise.resolve() });
      try { result = Reflect.apply(request.fn, request.receiver, request.args); }
      finally { Object.defineProperty(ib, key, original); }
    } catch (error) { active--; failed++; request.reject(error); return; }
    Promise.resolve(result).then(value => { active--; completed++; request.resolve(value); },
      error => { active--; failed++; request.reject(error); });
  };
  const wrappers = originals.map(entry => function (...args) {
    const receiver = this;
    if (restored) return Promise.resolve();
    if (receiver !== ib || !owned()) { stop('ownership-changed'); return Promise.resolve(); }
    const disable = entry.name === 'setupSelectMode' ? args[0]?.enable === false : args[0] === false;
    if (stopped && !(ready && disable)) return Promise.resolve();
    // Before readiness, disabling a mode withdraws its queued requests. No SDK
    // enable task has been started, so there is no SDK waiter to orphan.
    if (!ready && disable) {
      for (const request of pending) if (request.fn === entry.fn) { pending.delete(request); cancelled++; request.resolve(); }
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      const request = { fn: entry.fn, receiver, args, resolve, reject, disable }; queued++;
      if (ready) forward(request); else pending.add(request);
    });
  });
  function onRender() {
    if (ready || stopped || restored) return;
    if (!armed) { unarmedEvents++; return; }
    try {
      if (!owned() || !sameRoot()) { stop('ownership-or-document-changed'); return; }
      events++; renderSignal = { name: 'pageReRender', connected: true, tag: 'BODY', at: performance.now() };
      ready = true; document.removeEventListener('pageReRender', onRender);
      for (const request of [...pending]) if (pending.delete(request)) forward(request);
    } catch { stop('render-check-failed'); }
  }
  function onHide() { stop('pagehide'); }
  function onAbort() { stop('cancelled'); }
  try {
    document.addEventListener('pageReRender', onRender);
    globalThis.addEventListener('pagehide', onHide);
    signal.addEventListener('abort', onAbort, { once: true }); attached = true;
    if (signal.aborted || stopped) throw Error('Readiness installation cancelled');
    originals.forEach((entry, i) => Object.defineProperty(ib, entry.name, {
      configurable: true, enumerable: entry.own?.enumerable ?? false, writable: true, value: wrappers[i],
    }));
  } catch (error) {
    stop('installation-failed');
    originals.forEach((entry, i) => {
      if (Object.getOwnPropertyDescriptor(ib, entry.name)?.value === wrappers[i]) {
        if (entry.own) Object.defineProperty(ib, entry.name, entry.own); else delete ib[entry.name];
      }
    });
    throw error;
  }
  const checkpoint = () => ({ armed, ready, restored, stopped, active, queued, pending: pending.size,
    completed, cancelled, failed, attached, cleanupFailed, originalPromiseUnchanged: ownsPromise(),
    originalPromiseRestored: ownsPromise(), originalResolverUnchanged: descriptorSame(Object.getOwnPropertyDescriptor(ib, key + 'Resolve'), resolver),
    events, ignored: 0, unarmedEvents, armedAt, signal: renderSignal });
  return {
    checkpoint,
    arm() {
      if (armed || stopped || restored || !owned() || !inactive()) throw Error('Readiness cannot be armed');
      root = globalThis.__DOMTree__;
      if (!sameRoot()) throw Error('Mounted root required before arming');
      armed = true; armedAt = performance.now(); return checkpoint();
    },
    cancel() { stop('cancelled'); return checkpoint(); },
    restore() {
      if (restored) return checkpoint();
      if (!owned()) throw Error('Readiness ownership changed');
      if (active || !inactive()) throw Error('IB requests must drain and modes must be inactive');
      stop('restored');
      originals.forEach(entry => { if (entry.own) Object.defineProperty(ib, entry.name, entry.own); else delete ib[entry.name]; });
      restored = true; return checkpoint();
    },
  };
}
