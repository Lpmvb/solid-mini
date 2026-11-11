import { installInspectorAttributeCache } from './inspector-attribute-cache.mjs';

// Diagnostic recorder around the cache candidate; SDK dispatch is timed apart
// from cache/logging work. Pass the factory explicitly when serializing to SDK.
export function installInspectorAttributeProbe(tree, filterUnchanged = false, installCache = installInspectorAttributeCache) {
  const callbacks = { calls: 0, ms: 0, byName: Object.create(null) };
  const emissions = { calls: 0, ms: 0, attributes: 0, unchanged: 0, changed: 0, unknown: 0, filtered: 0, byName: Object.create(null) };
  let events = [], failures = 0;
  const clock = () => globalThis.performance?.now() ?? Date.now();
  const cache = installCache(tree, {
    filter: filterUnchanged,
    onMessage() { emissions.calls++; },
    onEvent(event) {
      events.push({ sequence: emissions.calls, ...event });
      if (event.type !== 'attributeModified' && event.type !== 'attributeRemoved') return;
      const counts = emissions.byName[event.name] ??= { calls: 0, unchanged: 0, changed: 0, unknown: 0 };
      counts.calls++; counts[event.classification]++; emissions.attributes++; emissions[event.classification]++;
      if (event.suppressed) emissions.filtered++;
    },
    dispatch(original, self, name, value) {
      const start = clock();
      try { return original.call(self, name, value); }
      catch (error) { failures++; throw error; }
      finally { emissions.ms += clock() - start; }
    },
  });
  return {
    seed: cache.seed,
    wrap(callback) {
      if (!callback) return callback;
      return function(node, name) {
        const key = name ?? '<undefined>', count = callbacks.byName[key] ??= { calls: 0, ms: 0 };
        callbacks.calls++; count.calls++;
        const start = clock();
        try { return callback.apply(this, arguments); }
        finally { const ms = clock() - start; callbacks.ms += ms; count.ms += ms; }
      };
    },
    state() { return { filterUnchanged, callbacks, emissions, cache: cache.state(), failures, owned: cache.state().owned }; },
    takeEvents() { const output = events; events = []; return output; },
    restore() {
      if (failures || events.length) throw Error('Attribute probe ownership, delivery or archive failed');
      const restored = cache.restore();
      return { restored: restored.restored, filterUnchanged, callbacks, emissions, cache: restored, failures };
    },
  };
}
