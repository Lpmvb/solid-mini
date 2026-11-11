import assert from 'node:assert/strict';

export function auditInspectorBoundedCase(leg, c, artifact, expectedCommand, previous) {
  assert.deepEqual(artifact.events, []); assert.deepEqual(c.commands, []);
  assert.equal(c.groups, 0); assert.equal(c.skipped, 0);
  const before = artifact.before.state, after = artifact.after.state;
  if (leg.routed && previous.enabled) {
    for (const key of Object.keys(previous)) {
      if (['calls', 'skipped', 'originalCalls'].includes(key)) assert(before[key] >= previous[key]);
      else assert.deepEqual(before[key], previous[key]);
    }
  } else assert.deepEqual(before, previous);
  for (const s of [before, after]) {
    assert.equal(s.failures, 0); assert.equal(s.activeCalls, 0); assert.equal(s.pendingRestore, false);
    for (const k of ['calls', 'skipped', 'originalCalls']) assert(Number.isSafeInteger(s[k]) && s[k] >= 0);
    assert.equal(s.originalCalls, s.calls - s.skipped);
    assert(s.skipped <= s.calls);
  }
  if (!leg.routed) {
    assert.equal(after.installed, false); assert.equal(after.reason, 'disabled');
    assert.equal(after.enabled, false); assert.equal(after.restored, true); assert.equal(after.calls, 0);
    assert.deepEqual(after, before);
  } else {
    assert.equal(after.installed, true);
    if (c.id === 'publish-extra-shape') {
      assert.equal(before.enabled, true); assert.equal(before.reason, null);
      assert.equal(after.enabled, false); assert.equal(after.reason, 'unsupported-call');
      assert.equal(after.restored, true); assert(after.calls > before.calls);
      assert.equal(after.skipped, before.skipped); assert.deepEqual(after, leg.fallback.state);
    } else if (c.id === 'publish-after-fallback') {
      assert.equal(after.enabled, false); assert.equal(after.restored, true);
      assert.equal(after.reason, 'unsupported-call'); assert.deepEqual(after, before);
    } else {
      assert.equal(after.enabled, true); assert.equal(after.restored, false); assert.equal(after.reason, null);
      assert(after.calls > before.calls);
      assert(after.skipped >= before.skipped);
      if (expectedCommand === 'PC13') assert(after.skipped > before.skipped);
      else assert.equal(after.skipped, before.skipped);
    }
  }
  return after;
}
