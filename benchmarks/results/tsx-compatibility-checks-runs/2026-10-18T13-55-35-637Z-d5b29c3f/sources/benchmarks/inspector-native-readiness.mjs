// Diagnostic only: the caller must pin the installed SDK and WAWebview sources.
export function installInspectorNativeReadiness(ib, { requireArming = false } = {}) {
  if (globalThis.__componentFramework__ !== 'glass-easel') throw Error('Glass-easel only');
  const key = '_isRenderReadyPromise';
  const original = Object.getOwnPropertyDescriptor(ib, key);
  const resolver = Object.getOwnPropertyDescriptor(ib, key + 'Resolve');
  if (!original || !original.writable || !('value' in original) || !(original.value instanceof Promise)
    || !resolver || typeof resolver.value !== 'function') throw Error('Unexpected IB readiness contract');
  const inactive = () => !ib._enabled && !ib._allExtend && !ib.selectorService.isSelectMode;
  if (!inactive()) throw Error('IB must be inactive');
  let resolve, attached = false, restored = false, ready = false, events = 0, ignored = 0, signal = null;
  let armed = !requireArming, armedAt = armed ? performance.now() : null, unarmedEvents = 0;
  let renderRoot = null, failure = null;
  const promise = new Promise(r => { resolve = r; });
  const detach = () => { if (attached) { document.removeEventListener('pageReRender', onRender); attached = false; } };
  const owned = () => {
    const current = Object.getOwnPropertyDescriptor(ib, key), currentResolver = Object.getOwnPropertyDescriptor(ib, key + 'Resolve');
    return current && Object.keys(original).every(k => current[k] === (k === 'value' ? promise : original[k]))
      && currentResolver && Object.keys(resolver).every(k => currentResolver[k] === resolver[k]);
  };
  function onRender() {
    if (!attached || restored || ready || failure) return;
    try {
      if (!owned()) { failure = 'ownership-changed'; detach(); return; }
      if (!armed) { unarmedEvents++; return; }
      events++;
      const root = globalThis.__DOMTree__, element = root?.getBackendElement?.();
      if (renderRoot && root !== renderRoot) { failure = 'document-changed'; detach(); return; }
      if (!element?.isConnected || element.tagName !== 'BODY') { ignored++; return; }
      signal = { name: 'pageReRender', connected: true, tag: element.tagName, at: performance.now() };
      detach(); ready = true; resolve();
    } catch {
      failure = 'render-check-failed';
      try { detach(); } catch { /* Keep ownership visible if the host refuses listener removal. */ }
    }
  }
  document.addEventListener('pageReRender', onRender); attached = true;
  try { Object.defineProperty(ib, key, { ...original, value: promise }); }
  catch (error) { detach(); throw error; }
  const checkpoint = () => ({ ready, events, ignored, signal, attached, restored, armed, armedAt, unarmedEvents, failure,
    originalResolverUnchanged: Object.getOwnPropertyDescriptor(ib, key + 'Resolve')?.value === resolver.value,
    originalPromiseRestored: Object.getOwnPropertyDescriptor(ib, key)?.value === original.value });
  return {
    checkpoint,
    arm() {
      if (restored || armed) throw Error('Readiness cannot be armed again');
      if (!inactive()) throw Error('IB must be inactive before arming');
      if (!owned() || failure) throw Error('Readiness ownership changed');
      renderRoot = globalThis.__DOMTree__;
      const element = renderRoot?.getBackendElement?.();
      if (!element?.isConnected || element.tagName !== 'BODY') throw Error('Mounted root required before arming');
      armedAt = performance.now(); armed = true;
      return checkpoint();
    },
    restore() {
      if (restored) return checkpoint();
      if (!owned()) throw Error('Readiness ownership changed');
      if (!inactive()) throw Error('IB must be inactive before restore');
      // Restoring a still-pending replacement would strand any SDK awaiters.
      // A failed preparation stays owned until a real render completes.
      if (!ready) throw Error('Readiness is pending; refusing to orphan SDK awaiters');
      detach(); Object.defineProperty(ib, key, original); restored = true;
      return checkpoint();
    },
  };
}
