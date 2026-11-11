import { createHash } from 'node:crypto';

// These are complete sources observed in the independently audited fixtures.
export const inspectorRouteSources = Object.freeze({
  sdk: 'a24f76aae046edfa52ada63ce7805ef2497d6f9ec88941456483a3c971da331b',
  preload: 'a86494e7ef6657f0624424eaff0384b8b1ef93df87ef7e68e17d0b895996203b',
  webview: 'e804cf9f7e53df29a1ab88b133fc401434e8f52805b533a97add505db52b2721',
});

export function inspectInspectorRouteEnvironment({ enabled = false, platform, framework, sources } = {}) {
  if (enabled !== true) return { supported: false, reason: 'disabled' };
  if (platform !== 'darwin' || !['glass-easel', 'exparser'].includes(framework))
    return { supported: false, reason: 'unsupported-environment' };
  const hashes = {};
  for (const [key, expected] of Object.entries(inspectorRouteSources)) {
    if (typeof sources?.[key] !== 'string') return { supported: false, reason: 'missing-source' };
    hashes[key] = createHash('sha256').update(sources[key]).digest('hex');
    if (hashes[key] !== expected) return { supported: false, reason: 'source-mismatch', source: key };
  }
  return { supported: true, platform, framework, hashes };
}

// Serialized into the acquired view. The caller supplies a freshly computed
// environment receipt and freshly observed references, never a historical slot.
export function installScopedInspectorRoute(service, options, install) {
  'use strict';
  const bypass = reason => {
    const state = () => ({ installed: false, enabled: false, restored: true, reason, attached: false });
    return { state, deactivate: state };
  };
  if (options?.enabled !== true) return bypass('disabled');
  const env = options.environment;
  if (env?.supported !== true || env.platform !== 'darwin'
    || !['glass-easel', 'exparser'].includes(env.framework)
    || env.hashes?.sdk !== 'a24f76aae046edfa52ada63ce7805ef2497d6f9ec88941456483a3c971da331b'
    || env.hashes?.preload !== 'a86494e7ef6657f0624424eaff0384b8b1ef93df87ef7e68e17d0b895996203b'
    || env.hashes?.webview !== 'e804cf9f7e53df29a1ab88b133fc401434e8f52805b533a97add505db52b2721')
    return bypass('unsupported-environment');
  const target = options.target, signal = options.signal;
  if (!target || typeof target.addEventListener !== 'function' || typeof target.removeEventListener !== 'function'
    || !signal || typeof signal.addEventListener !== 'function' || typeof signal.removeEventListener !== 'function')
    return bypass('missing-lifecycle');
  if (signal.aborted) return bypass('cancelled');
  let route, attached = false, stopped = null, cleanupFailed = false;
  const detach = () => {
    cleanupFailed = false;
    for (const [source, event, fn] of [[target, 'pagehide', onHide], [signal, 'abort', onAbort]]) {
      try { source.removeEventListener(event, fn); } catch { cleanupFailed = true; }
    }
    attached = cleanupFailed;
  };
  const stop = reason => {
    stopped ??= reason;
    try { route?.deactivate(); } finally { detach(); }
  };
  function onHide() { stop('pagehide'); }
  function onAbort() { stop('cancelled'); }
  try {
    target.addEventListener('pagehide', onHide);
    signal.addEventListener('abort', onAbort, { once: true });
    attached = true;
    // Register cleanup before mutating the listener table. A lifecycle callback
    // may run during a custom registration; in that case installation is skipped.
    if (!stopped && !signal.aborted) route = install(service, {
      enabled: true, listeners: options.listeners, publisherSlot: options.publisherSlot,
    });
    if (stopped || signal.aborted) stop(stopped ?? 'cancelled');
    else if (!route?.state().installed) stop('unsupported-binding');
  } catch (error) {
    stop('installation-failed');
    // Installation errors are diagnostic evidence, not successful fallback.
    throw error;
  }
  const state = () => ({ ...(route?.state() ?? { installed: false, enabled: false, restored: true }),
    scopeReason: stopped, attached, cleanupFailed });
  return { state, deactivate() { stop('explicit'); return state(); } };
}
