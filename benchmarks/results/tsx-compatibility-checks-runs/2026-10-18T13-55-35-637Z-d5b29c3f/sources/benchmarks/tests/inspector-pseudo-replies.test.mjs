import test from 'node:test';
import assert from 'node:assert/strict';
import { installInspectorPseudoReplies } from '../inspector-pseudo-replies.mjs';
const reply = (id, types = []) => [79, id, types];
const ack = (id, error = null) => [9, id, error];
const tick = () => new Promise(resolve => queueMicrotask(resolve));

test('reply timing separates queued input from actual synchronous sends without replacing native returns', async () => {
  let clock = 0; const sentinel = {}, sent = [], tunnel = { sendSync(frames) { clock += 5; sent.push(frames); return sentinel; } };
  const probe = installInspectorPseudoReplies(tunnel, true, true, true, () => ++clock), before = probe.mark();
  tunnel.sendSync([ack(1)]); tunnel.sendSync([reply(2)]); await tick();
  const events = probe.takeEvents(), [first, second, output] = events;
  assert(before < first.at && first.at < second.at && second.at < output.startedAt);
  assert.equal(output.endedAt - output.startedAt, 6); assert.deepEqual(output.frames, [ack(1), reply(2)]);
  assert.equal(tunnel.sendSync([[50]]), sentinel); probe.takeEvents(); probe.restore();
});

test('render acknowledgement control preserves synchronous returns, frame identity and error values', () => {
  const frames = [ack(8), ack(8, 'render failed')], sentinel = {}, calls = [];
  const tunnel = { sendSync(...args) { calls.push({ receiver: this, args }); return sentinel; } };
  const descriptor = Object.getOwnPropertyDescriptor(tunnel, 'sendSync');
  const probe = installInspectorPseudoReplies(tunnel, true, true, false);
  assert.equal(tunnel.sendSync(frames), sentinel); assert.equal(calls[0].receiver, tunnel); assert.equal(calls[0].args[0], frames);
  assert.equal(probe.state().ackFrames, 2); assert.equal(probe.state().ackSends, 1); assert.equal(probe.state().pending, 0);
  assert.deepEqual(probe.takeEvents().map(event => event.frames), [frames, frames]); probe.restore();
  assert.deepEqual(Object.getOwnPropertyDescriptor(tunnel, 'sendSync'), descriptor);
});
test('render acknowledgements and pseudo replies coalesce only with both explicit flags, preserving mixed FIFO', async () => {
  const wires = [], tunnel = { sendSync(frames) { wires.push(frames); } };
  const probe = installInspectorPseudoReplies(tunnel, true, true, true);
  tunnel.sendSync([ack(4)]); tunnel.sendSync([reply(7, ['before']), ack(4, 'native error')]); tunnel.sendSync([reply(7)]);
  assert.equal(wires.length, 0); await tick();
  assert.deepEqual(wires, [[ack(4), reply(7, ['before']), ack(4, 'native error'), reply(7)]]);
  assert.equal(probe.state().ackFrames, 2); assert.equal(probe.state().pseudoFrames, 2);
  assert.equal(probe.state().sends, 1); assert.equal(probe.state().ackSends, 1); assert.equal(probe.state().pseudoSends, 1);
  assert.deepEqual(probe.takeEvents().at(-1).sequences, [1, 2, 3]); probe.restore();
});
test('unbatched or unrecognized acknowledgement frames remain barriers, including extra arguments', async () => {
  for (const [pseudoBatch, ackBatch] of [[true, false], [false, true]]) {
    const calls = [], sentinel = {}, tunnel = { sendSync(...args) { calls.push(args); return sentinel; } };
    const probe = installInspectorPseudoReplies(tunnel, pseudoBatch, true, ackBatch);
    const batchable = pseudoBatch ? reply(1) : ack(1), barrier = pseudoBatch ? ack(2) : reply(2);
    tunnel.sendSync([batchable]); const mixed = [batchable, barrier];
    assert.equal(tunnel.sendSync(mixed), sentinel); assert.equal(calls.length, 2); assert.equal(calls[1][0], mixed);
    const invalid = [[9, 3, { privateValue: 'not archived' }]], options = {};
    tunnel.sendSync(invalid); tunnel.sendSync([ack(5)], options); await tick();
    assert.equal(calls[2][0], invalid); assert.equal(calls[3][1], options);
    const events = probe.takeEvents(); assert.equal(JSON.stringify(events).includes('privateValue'), false);
    assert.deepEqual(events.filter(event => event.type === 'input').map(event => event.frames), [[batchable], mixed, null, null]);
    probe.restore();
  }
});
test('render acknowledgement batching keeps receiver barriers, bounds and legacy opcode-9 behavior', async () => {
  const calls = [], tunnel = { sendSync(frames) { calls.push({ receiver: this, frames }); } }, other = {};
  const probe = installInspectorPseudoReplies(tunnel, true, true, true);
  tunnel.sendSync([ack(1)]); tunnel.sendSync.call(other, [ack(2)]);
  for (let i = 0; i < 513; i++) tunnel.sendSync.call(other, [ack(i + 3)]);
  await tick(); assert.deepEqual(calls.map(call => call.frames.length), [1, 512, 2]);
  assert.equal(calls[0].receiver, tunnel); assert.equal(calls[1].receiver, other); probe.takeEvents(); probe.restore();
  const legacy = installInspectorPseudoReplies(tunnel, true, true), frames = [ack(4)];
  tunnel.sendSync(frames); assert.equal(calls.at(-1).frames, frames); assert(!Object.hasOwn(legacy.state(), 'ackFrames'));
  assert.equal(legacy.takeEvents()[0].frames, null); legacy.restore();
});
test('failed render acknowledgement sends are never retried or declared restored', async () => {
  let calls = 0; const failure = Error('ack failed'), tunnel = { sendSync() { calls++; throw failure; } };
  const probe = installInspectorPseudoReplies(tunnel, true, true, true); tunnel.sendSync([ack(8)]);
  assert.throws(() => tunnel.sendSync([[50]]), error => error === failure); await tick();
  assert.equal(calls, 1); assert.equal(probe.state().errors, 1); assert.equal(probe.state().pending, 0);
  const events = probe.takeEvents(); assert.equal(events.at(-1).returned, false); assert.deepEqual(events.at(-1).frames, [ack(8)]);
  assert.throws(() => probe.restore(), /drained/);
});

test('pseudo replies coalesce with exact callback IDs, nonempty values, duplicates and order', async () => {
  const wires = [], tunnel = { sendSync(frames) { wires.push(frames); } }, original = Object.getOwnPropertyDescriptor(tunnel, 'sendSync');
  const probe = installInspectorPseudoReplies(tunnel, true);
  tunnel.sendSync([reply(3, ['before', 'after'])]); tunnel.sendSync([reply(7), reply(3, ['marker'])]);
  assert.equal(wires.length, 0); assert.equal(probe.state().pending, 2); await tick();
  assert.deepEqual(wires, [[reply(3, ['before', 'after']), reply(7), reply(3, ['marker'])]]);
  const events = probe.takeEvents(); assert.deepEqual(events.at(-1).sequences, [1, 2]);
  assert.deepEqual(events.at(-1).frames, wires[0]); assert.equal(probe.state().pseudoSends, 1);
  assert.equal(probe.restore().restored, true); assert.deepEqual(Object.getOwnPropertyDescriptor(tunnel, 'sendSync'), original);
});
test('unrecognized messages and extra arguments flush previous replies and preserve receiver/arguments/return', async () => {
  const wires = [], marker = {}, tunnel = { sendSync(...args) { wires.push({ receiver: this, args }); return marker; } };
  const probe = installInspectorPseudoReplies(tunnel, true);
  tunnel.sendSync([reply(1)]); const other = [[50, 3, { x: 1 }]], options = {};
  assert.equal(tunnel.sendSync(other, options), marker);
  assert.equal(wires.length, 2); assert.deepEqual(wires[0].args, [[reply(1)]]);
  assert.equal(wires[1].receiver, tunnel); assert.equal(wires[1].args[0], other); assert.equal(wires[1].args[1], options);
  tunnel.sendSync([reply(2)]); await tick(); assert.equal(wires.length, 3);
  assert.deepEqual(probe.takeEvents().filter(event => event.type === 'send').map(event => event.sequences), [[1], [2], [3]]);
  probe.restore();
});
test('receiver changes are barriers; batch size is bounded', async () => {
  const wires = [], tunnel = { sendSync(frames) { wires.push({ receiver: this, frames }); } }, other = {};
  const probe = installInspectorPseudoReplies(tunnel, true);
  tunnel.sendSync([reply(1)]); tunnel.sendSync.call(other, [reply(2)]); assert.equal(wires.length, 1);
  for (let i = 0; i < 513; i++) tunnel.sendSync.call(other, [reply(i + 3)]);
  await tick(); assert.deepEqual(wires.map(value => value.frames.length), [1, 512, 2]);
  assert.equal(wires[0].receiver, tunnel); assert.equal(wires[1].receiver, other);
  probe.takeEvents(); probe.restore();
});
test('control forwards synchronously without changing values or returns', () => {
  const frames = [reply(1)], sentinel = {}, tunnel = { sendSync(value) { assert.equal(value, frames); return sentinel; } };
  const probe = installInspectorPseudoReplies(tunnel);
  assert.equal(tunnel.sendSync(frames), sentinel); assert.equal(probe.state().pseudoSends, 1);
  probe.takeEvents(); probe.restore();
});
test('optional opcode capture records only numeric operation IDs and preserves unknown values', async () => {
  const sent = [], tunnel = { sendSync(...args) { sent.push(args); } }, probe = installInspectorPseudoReplies(tunnel, true, true);
  tunnel.sendSync([reply(1)]); tunnel.sendSync([reply(2)]);
  const unknown = [[50, { privateValue: 'not archived' }], ['invalid', 8], null]; tunnel.sendSync(unknown);
  tunnel.sendSync('not-an-array'); await tick();
  const events = probe.takeEvents();
  assert.deepEqual(events.filter(event => event.type === 'input').map(event => event.opcodes), [[79], [79], [50, null, null], null]);
  assert.deepEqual(events.filter(event => event.type === 'send').map(event => event.opcodes), [[79, 79], [50, null, null], null]);
  assert.equal(JSON.stringify(events).includes('privateValue'), false); assert.equal(sent[1][0], unknown); probe.restore();
});
test('restore rejects pending/unarchived work and never retries an uncertain send', async () => {
  let calls = 0; const tunnel = { sendSync() { calls++; throw Error('transport failed'); } };
  const probe = installInspectorPseudoReplies(tunnel, true);
  tunnel.sendSync([reply(1)]); assert.throws(() => probe.restore(), /drained/);
  // Force the owned batch through a barrier so a thrown send is observable here.
  assert.throws(() => tunnel.sendSync([[50]]), /transport failed/); await tick();
  assert.equal(calls, 1); assert.equal(probe.state().errors, 1); assert.equal(probe.state().pending, 0);
  probe.takeEvents(); assert.throws(() => probe.restore(), /drained/);
});
