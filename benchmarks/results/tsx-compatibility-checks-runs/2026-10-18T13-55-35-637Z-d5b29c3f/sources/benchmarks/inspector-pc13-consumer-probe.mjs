// Serialized into the acquired preload; the installer is passed explicitly.
export function installInspectorPC13ConsumerProbe(service, references, slot, enabled, install, scope) {
  const table = service._cmdListeners, list = table.get('51'), count = table.size;
  if (references.length !== 6 || !references.every((fn, i) => fn === list[i]))
    throw Error('Bound references changed');
  const abort = scope ? new AbortController() : null;
  const options = { enabled, listeners: references, publisherSlot: slot };
  const route = scope ? scope.install(service, { ...options, environment: scope.environment,
    target: globalThis, signal: abort.signal }, install) : install(service, options);
  if (enabled && !route.state().installed) throw Error('Bounded installation rejected');
  const state = () => ({ calls: 0, skipped: 0, originalCalls: 0, failures: 0,
    activeCalls: 0, pendingRestore: false, ...route.state() });
  return {
    checkpoint() { return { at: performance.now(), timeOrigin: performance.timeOrigin, state: state() }; },
    takeEvents() { return []; },
    restore() {
      route.deactivate(); const out = state();
      if (!out.restored || service._cmdListeners !== table || table.get('51') !== list || table.size !== count
        || list.length !== references.length || !references.every((fn, i) => fn === list[i]))
        throw Error('Exact original references not restored');
      return { ...out, exactReferencesRestored: true, listeners: list.length, commandCount: count };
    },
  };
}
