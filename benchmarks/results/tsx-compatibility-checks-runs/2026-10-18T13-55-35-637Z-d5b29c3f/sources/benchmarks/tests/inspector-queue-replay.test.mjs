import test from 'node:test';
import assert from 'node:assert/strict';
import { joinInspectorRenderFrames } from '../inspector-queue-replay.mjs';

const round = (base, id = 7) => ({
  events: [{ type: 'push', frame: { opcode: 8, id }, at: base + 1, end: base + 2 },
    { type: '_sendMessage', frames: [{ opcode: 8, id }], at: base + 4, end: base + 5 },
    { type: '_recvMessage', frame: { opcode: 9, id }, at: base + 6, end: base + 9 }],
  render: { start: base, returnedAt: base + 3, callbacks: [{ at: base + 7, end: base + 8 }] },
});

test('render wire IDs can be reused after completion without joining the wrong invocation', () => {
  const a = round(0), b = round(10), events = [...a.events, ...b.events];
  const pairs = joinInspectorRenderFrames(events, [a.render, b.render]);
  assert.equal(pairs[0].receive, a.events[2]); assert.equal(pairs[1].receive, b.events[2]);
  assert.equal(pairs[0].push.frame.id, pairs[1].push.frame.id);
});

test('active reuse, missing receives, duplicate sends, reordered frames and wrong callback intervals fail', () => {
  const a = round(0), b = round(10);
  assert.throws(() => joinInspectorRenderFrames([a.events[0], b.events[0]], [a.render,b.render]), /only after/);
  assert.throws(() => joinInspectorRenderFrames(a.events.slice(0,2), [a.render]));
  assert.throws(() => joinInspectorRenderFrames([a.events[0],a.events[1],a.events[1],a.events[2]], [a.render]), /FIFO/);
  const wrong = structuredClone(a.events); wrong[1].frames[0].id = 8;
  assert.throws(() => joinInspectorRenderFrames(wrong, [a.render]), /FIFO/);
  assert.throws(() => joinInspectorRenderFrames(a.events, [{...a.render,callbacks:[{at:0,end:1}]}]));
});
