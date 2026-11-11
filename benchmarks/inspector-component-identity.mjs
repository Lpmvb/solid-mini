import assert from 'node:assert/strict';

// Reconstruct identity from archived witnesses, independently of live capture
// assertions and their summary counters.
export function replayInspectorComponentIdentity(identity, expectedRows) {
  const { logical, view } = identity;
  assert.equal(logical.length, expectedRows.length);
  assert.equal(view.length, expectedRows.length);
  const ids = new Map(), viewIds = new Set();
  for (const row of logical) {
    assert(Number.isSafeInteger(row.nativeId) && row.nativeId > 0);
    assert.equal(row.backendId, row.nativeId);
    assert.equal(row.reverseMatches, true);
    assert(!ids.has(row.nativeId), 'Unique logical native ID');
    ids.set(row.nativeId, row.expectedId);
  }
  for (let i = 0; i < view.length; i++) {
    const row = view[i];
    assert(!viewIds.has(row.nativeId), 'Unique view native ID'); viewIds.add(row.nativeId);
    assert.equal(row.reverseMatches, true);
    assert(ids.has(row.nativeId), 'View native ID has a logical owner');
    assert.equal(ids.get(row.nativeId), expectedRows[i].id);
    assert.deepEqual(row.dataset, expectedRows[i]);
    assert(Number.isFinite(row.width) && row.width > 0);
    assert(Number.isFinite(row.height) && Math.abs(row.height - 32) < .1);
  }
  const summary = { hosts: view.length, uniqueNativeIds: ids.size };
  assert.equal(identity.hosts, summary.hosts); assert.equal(identity.uniqueNativeIds, summary.uniqueNativeIds);
  return summary;
}
