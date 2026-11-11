import assert from 'node:assert/strict';

// CDP weights are sampled time deltas, including idle/GC and startup time.
// Preserve call-tree nodes so recursive frames are not added as disjoint time.
export function summarizeCpuProfile(profile, limit = 50) {
  const { nodes, samples, timeDeltas, startTime, endTime } = profile;
  assert(Number.isInteger(limit) && limit > 0);
  assert(Number.isFinite(startTime) && Number.isFinite(endTime) && endTime >= startTime, 'Invalid profile clock');
  assert(Array.isArray(nodes) && nodes.length > 0, 'Missing call tree');
  assert(Array.isArray(samples) && samples.length > 0, 'Missing samples');
  assert(Array.isArray(timeDeltas) && timeDeltas.length === samples.length, 'Sample/delta mismatch');
  const byId = new Map(), parents = new Map(), self = new Map(), inclusive = new Map();
  for (const node of nodes) {
    assert(Number.isSafeInteger(node.id) && node.id > 0 && !byId.has(node.id), 'Duplicate or invalid node ID');
    assert(node.callFrame && typeof node.callFrame.functionName === 'string' && typeof node.callFrame.url === 'string', 'Invalid call frame');
    assert(Array.isArray(node.children ?? []), 'Invalid children');
    byId.set(node.id, node); self.set(node.id, 0); inclusive.set(node.id, 0);
  }
  for (const node of nodes) for (const child of node.children ?? []) {
    assert(byId.has(child), 'Unknown child'); assert(!parents.has(child), 'Multiple parents or duplicate edge');
    parents.set(child, node.id);
  }
  const roots = nodes.filter(node => !parents.has(node.id));
  assert.equal(roots.length, 1, 'Call tree needs exactly one root');
  const order = [], seen = new Set(), pending = [roots[0].id];
  while (pending.length) {
    const id = pending.pop(); assert(!seen.has(id), 'Call tree cycle'); seen.add(id); order.push(id);
    pending.push(...(byId.get(id).children ?? []));
  }
  assert.equal(seen.size, nodes.length, 'Disconnected or cyclic call tree');
  let sampledUs = 0;
  for (let i = 0; i < samples.length; i++) {
    const id = samples[i], delta = timeDeltas[i];
    assert(byId.has(id), 'Unknown sampled node');
    assert(Number.isFinite(delta) && delta >= 0, 'Invalid sample delta');
    sampledUs += delta; assert(Number.isFinite(sampledUs), 'Sample weight overflow');
    self.set(id, self.get(id) + delta);
  }
  assert(sampledUs > 0, 'Profile has no weighted samples');
  for (const id of order.toReversed()) {
    inclusive.set(id, inclusive.get(id) + self.get(id));
    if (parents.has(id)) {
      const parent = parents.get(id); inclusive.set(parent, inclusive.get(parent) + inclusive.get(id));
    }
  }
  const frame = id => ({ id, ...byId.get(id).callFrame });
  const stack = id => { const result = []; while (id !== undefined) { result.push(frame(id)); id = parents.get(id); } return result.reverse(); };
  const ranked = weights => [...weights].filter(([, us]) => us > 0).sort((a, b) => b[1] - a[1] || a[0] - b[0])
    .slice(0, limit).map(([id, us]) => ({ ...frame(id), sampledMs: us / 1000, share: us / sampledUs, stack: stack(id) }));
  return { spanMs: (endTime - startTime) / 1000, sampledMs: sampledUs / 1000, samples: samples.length,
    nodes: nodes.length, self: ranked(self), inclusive: ranked(inclusive) };
}
