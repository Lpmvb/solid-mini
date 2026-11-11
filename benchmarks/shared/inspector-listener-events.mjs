import assert from 'node:assert/strict';

// Debugger pauses can admit another dispatch before the paused callback returns.
export function groupInspectorListenerEvents(events) {
  const stacks = new Map(), groups = [];
  for (const e of events) {
    assert(Number.isInteger(e.payloadId));
    const stack = stacks.get(e.payloadId) ?? [];
    if (e.slot === 0) { const group = []; stack.push(group); groups.push(group); stacks.set(e.payloadId, stack); }
    const group = stack.at(-1); assert(group, 'Each payload must start at slot zero in order');
    assert.equal(e.slot, group.length, 'Each payload must visit all slots once in order');
    if (group.length) assert(e.at >= group.at(-1).end, 'A payload cannot overlap its own slots');
    group.push(e); if (group.length === 6) stack.pop();
  }
  for (const group of groups) assert.equal(group.length, 6, 'Incomplete payload dispatch');
  return groups;
}

export function bindInspectorListenerEvent(events, observation, owner, timeOrigin) {
  const w = observation.wrapper, sdk = observation.sdk;
  assert(w, 'Require the directly visible owned wrapper frame');
  assert.equal(w.owner, owner); assert.equal(w.command, 'PC13'); assert.equal(w.timeOrigin, timeOrigin);
  assert.equal(sdk.command, 'PC13'); assert.equal(sdk.timeOrigin, timeOrigin);
  assert(Number.isInteger(w.id) && w.id > 0);
  const matches = events.filter(e => e.id === w.id); assert.equal(matches.length, 1);
  const call = matches[0]; assert.equal(call.owner, owner); assert.equal(call.slot, w.slot);
  assert(call.at <= sdk.at && sdk.at <= call.end, 'Observed exact call must enclose its SDK pause');
  return { callbackIndex: observation.callbackIndex, slot: call.slot, eventId: call.id, sdk, wrapperVisible: true };
}
