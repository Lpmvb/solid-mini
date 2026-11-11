import assert from 'node:assert/strict';

// Reconstruct trust from archived payloads, identities and invalidations;
// recorded classifications/previous values are assertions, never inputs.
export function createInspectorAttributeReplay({ version = 1, filter = false } = {}) {
  assert([1, 2].includes(version));
  const full = new Map(), filtered = new Map(), trusted = new Map();
  let sequence = 0, generation = 0, seeds = 0, attempts = 0, omitted = 0, resets = 0, forgotten = 0, skipped = 0;
  const apply = (map, event) => {
    if (!map.has(event.nodeId)) map.set(event.nodeId, new Map());
    const values = map.get(event.nodeId);
    if (event.type === 'attributeRemoved') values.delete(event.name); else values.set(event.name, event.value);
  };
  return {
    full,
    replay(events) {
      const counts = { attributes: 0, unchanged: 0, changed: 0, unknown: 0, filtered: 0 };
      const byName = Object.create(null), forwarded = Object.create(null);
      for (const event of events) {
        assert(Number.isSafeInteger(event.sequence) && event.sequence >= sequence);
        sequence = event.sequence;
        if (version === 2) {
          assert(Number.isSafeInteger(event.generation) && event.generation >= 0);
          if (event.type === 'cacheReset') {
            assert.equal(event.generation, generation + 1);
            assert(['get-document', 'sdk-reset', 'mode-changed', 'document-updated', 'dispatch-failed'].includes(event.reason));
            generation = event.generation; trusted.clear(); resets++; continue;
          }
          assert.equal(event.generation, generation);
          if (event.type === 'documentSeedSkipped') {
            assert(Number.isSafeInteger(event.requestedGeneration) && event.requestedGeneration > 0);
            assert(event.requestedGeneration <= generation);
            assert.equal(event.reason, event.requestedGeneration === generation ? 'mutation-during-read' : 'generation-changed');
            skipped++; continue;
          }
        }
        assert(Number.isSafeInteger(event.nodeId) && event.nodeId > 0);
        if (version === 2) assert(event.identity === null || (Number.isSafeInteger(event.identity) && event.identity > 0));
        if (event.type === 'cacheForget' && version === 2) {
          const record = trusted.get(event.identity);
          assert(record && record.nodeId === event.nodeId);
          trusted.delete(event.identity); forgotten++; continue;
        }
        if (event.type === 'nodeSeed') {
          const attributes = event.attributes;
          const valid = Array.isArray(attributes) && attributes.length % 2 === 0 && attributes.every(value => typeof value === 'string');
          if (version === 1) assert(valid);
          const cacheable = version === 1 || event.cacheable;
          if (version === 2) {
            assert.equal(typeof event.cacheable, 'boolean');
            if (cacheable) { assert(valid); assert.notEqual(event.identity, null); }
          }
          if (valid) {
            const values = new Map();
            for (let i = 0; i < attributes.length; i += 2) values.set(attributes[i], attributes[i + 1]);
            full.set(event.nodeId, new Map(values)); filtered.set(event.nodeId, new Map(values));
            if (cacheable) {
              trusted.set(version === 1 ? event.nodeId : event.identity, { nodeId: event.nodeId, values });
            } else if (version === 1) trusted.delete(event.nodeId);
          } else if (version === 1) trusted.delete(event.nodeId);
          seeds++; continue;
        }
        assert(['attributeModified', 'attributeRemoved'].includes(event.type));
        assert.equal(typeof event.name, 'string');
        if (event.type === 'attributeModified') assert.equal(typeof event.value, 'string');
        const record = trusted.get(version === 1 ? event.nodeId : event.identity);
        const known = !!record && record.nodeId === event.nodeId;
        const values = known ? record.values : null, present = known && values.has(event.name);
        const previous = present ? values.get(event.name) : null;
        const classification = !known ? 'unknown' : event.type === 'attributeRemoved'
          ? present ? 'changed' : 'unchanged' : present && previous === event.value ? 'unchanged' : 'changed';
        assert.deepEqual({ known: event.known, present: event.present, previous: event.previous, classification: event.classification },
          { known, present, previous, classification });
        const suppress = filter && classification === 'unchanged';
        assert.equal(event.suppressed, suppress);
        const name = byName[event.name] ??= { calls: 0, unchanged: 0, changed: 0, unknown: 0 };
        name.calls++; name[classification]++; counts.attributes++; counts[classification]++; attempts++;
        if (suppress) {
          assert.equal(filtered.get(event.nodeId)?.has(event.name), present);
          assert.equal(present ? filtered.get(event.nodeId).get(event.name) : null, previous);
          counts.filtered++; omitted++;
        } else { apply(filtered, event); forwarded[event.type] = (forwarded[event.type] ?? 0) + 1; }
        apply(full, event);
        if (known) {
          if (event.type === 'attributeRemoved') values.delete(event.name); else values.set(event.name, event.value);
        }
      }
      assert.deepEqual(filtered, full);
      return { counts, byName, forwarded };
    },
    state() { return { seeds, attempts, omitted, retainedNodes: full.size, generation, resets, forgotten, skipped }; },
  };
}
