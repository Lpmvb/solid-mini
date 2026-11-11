import assert from 'node:assert/strict';

// Callback IDs may be reused after completion, including within one step.
export function joinInspectorRenderFrames(events, renders) {
  const pending = [], active = new Map(), byPush = new Map(), pairs = [];
  for (const event of events) {
    if (event.type === 'push') {
      pending.push(event);
      if (event.frame.opcode !== 8) continue;
      assert(!active.has(event.frame.id), 'A render ID may be reused only after its receive');
      const render = renders[pairs.length]; assert(render, 'Every pushed render needs an invocation');
      assert(render.start <= event.at && event.end <= render.returnedAt);
      const pair = { push: event, render }; pairs.push(pair); byPush.set(event, pair); active.set(event.frame.id, pair);
    } else if (event.type === '_sendMessage') {
      assert(Array.isArray(event.frames));
      const prefix = pending.splice(0, event.frames.length);
      assert.deepEqual(event.frames, prefix.map(item => item.frame), 'Every send must match the actual FIFO prefix');
      for (const push of prefix) if (push.frame.opcode === 8) {
        const pair = byPush.get(push); assert(pair && !pair.send && !pair.receive); pair.send = event;
        assert(push.at <= event.at);
      }
    } else if (event.type === '_recvMessage' && event.frame.opcode === 9) {
      const pair = active.get(event.frame.id); assert(pair?.send && !pair.receive, 'Receive needs a sent active render');
      assert(pair.send.at <= event.at); assert.equal(pair.render.callbacks.length, 1);
      const callback = pair.render.callbacks[0]; assert(event.at <= callback.at && callback.end <= event.end);
      pair.receive = event; active.delete(event.frame.id);
    }
  }
  assert.equal(pending.length, 0); assert.equal(active.size, 0); assert.equal(pairs.length, renders.length);
  assert(pairs.every(pair => pair.send && pair.receive));
  return pairs;
}
