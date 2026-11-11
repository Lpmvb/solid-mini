// Candidate only. The caller must pin SDK sources and freshly bind all six
// callback references before passing listeners and the observed publisher slot.
export function installInspectorPC13Route(service, options) {
  'use strict';
  const { enabled = false, listeners, publisherSlot } = options ?? {};
  const bypass = reason => {
    const state = () => ({ installed: false, enabled: false, restored: true, reason });
    return { state, deactivate: state };
  };
  if (enabled !== true) return bypass('disabled');
  let table, list;
  try { table = service?._cmdListeners; list = table?.get('51'); }
  catch { return bypass('unsupported-binding'); }
  if (!Array.isArray(list) || Object.getPrototypeOf(list) !== Array.prototype || list.length !== 6
    || !Array.isArray(listeners) || listeners.length !== 6 || !Number.isInteger(publisherSlot)
    || publisherSlot < 0 || publisherSlot >= 6) return bypass('unsupported-binding');
  const originals = Array.from({ length: 6 }, (_, i) => listeners[i]);
  const descriptors = originals.map((_, i) => Object.getOwnPropertyDescriptor(list, String(i)));
  if (new Set(originals).size !== 6 || originals.some((fn, i) => typeof fn !== 'function' || fn !== list[i]
    || String(fn) !== 'function () { [native code] }' || !descriptors[i]?.writable
    || !Object.hasOwn(descriptors[i], 'value'))) return bypass('unsupported-binding');
  const commandCount = table.size;
  let routing = true, restored = false, pendingRestore = false, activeCalls = 0, reason = null;
  let calls = 0, skipped = 0, failures = 0;
  const increment = n => n < Number.MAX_SAFE_INTEGER ? n + 1 : n;
  const owned = () => service._cmdListeners === table && table.get('51') === list
    && table.size === commandCount && list.length === 6 && wrappers.every((fn, i) => {
      const d = Object.getOwnPropertyDescriptor(list, String(i)), original = descriptors[i];
      return d?.value === fn && d.writable === original.writable && d.enumerable === original.enumerable
        && d.configurable === original.configurable;
    });
  const restore = () => {
    if (!pendingRestore || activeCalls || restored) return;
    pendingRestore = false;
    try {
      if (!owned()) return;
      for (let i = 0; i < 6; i++) Object.defineProperty(list, String(i), descriptors[i]);
      restored = originals.every((fn, i) => list[i] === fn);
    } catch { failures = increment(failures); }
  };
  const stop = why => {
    routing = false; reason ??= why;
    if (!restored) { pendingRestore = true; restore(); }
  };
  function plainData(value, keys) {
    if (!value || Object.getPrototypeOf(value) !== Object.prototype) return false;
    const own = Reflect.ownKeys(value);
    return own.length === keys.length && keys.every(key => {
      const d = Object.getOwnPropertyDescriptor(value, key);
      return d && Object.hasOwn(d, 'value') && d.enumerable;
    });
  }
  function supportedPayload(value) {
    if (plainData(value, ['command', 'data'])) return true;
    if (!plainData(value, ['command'])) return false;
    // The installed SDK emits PC2/PC3 without a data property.
    const cmd = Object.getOwnPropertyDescriptor(value, 'command').value;
    return cmd === 'PC2' || cmd === 'PC3';
  }
  const wrappers = originals.map((original, slot) => function solidMiniPC13Route(...args) {
    if (!routing) return original.apply(this, args);
    activeCalls++; calls = increment(calls);
    try {
      let skip = false;
      try {
        if (!owned()) stop('ownership-changed');
        else if (this !== undefined || args.length !== 2 || !supportedPayload(args[0])
          || !plainData(args[1], ['from', 'fromShortName'])) stop('unsupported-call');
        else skip = Object.getOwnPropertyDescriptor(args[0], 'command').value === 'PC13' && slot !== publisherSlot;
      } catch { failures = increment(failures); stop('guard-failed'); }
      if (skip) { skipped = increment(skipped); return; }
      try { return original.apply(this, args); }
      catch (error) { stop('callback-failed'); throw error; }
    } finally { activeCalls--; restore(); }
  });
  // Keep exact descriptors for restoration, including non-enumerable slots.
  try { for (let i = 0; i < 6; i++) Object.defineProperty(list, String(i), { ...descriptors[i], value: wrappers[i] }); }
  catch (error) {
    routing = false;
    for (let i = 0; i < 6; i++) if (list[i] === wrappers[i]) Object.defineProperty(list, String(i), descriptors[i]);
    throw error;
  }
  const state = () => ({ installed: true, enabled: routing, restored, pendingRestore, activeCalls,
    reason, calls, skipped, failures, originalCalls: calls - skipped, publisherSlot });
  return { state, deactivate() { stop('explicit'); return state(); } };
}
