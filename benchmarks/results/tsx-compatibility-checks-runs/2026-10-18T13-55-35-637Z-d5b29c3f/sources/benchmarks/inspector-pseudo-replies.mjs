// This diagnostic wraps only the owned view tunnel. It never skips a native
// query or acknowledgement; unrecognized messages remain order barriers.
export function installInspectorPseudoReplies(tunnel, batch = false, captureOpcodes = false, renderAcks = null, now = null) {
  if (now !== null && typeof now !== 'function') throw Error('Unsupported reply clock');
  const original = tunnel.sendSync, descriptor = Object.getOwnPropertyDescriptor(tunnel, 'sendSync');
  if (typeof original !== 'function' || (descriptor && !descriptor.configurable)) throw Error('Unsupported reply tunnel');
  let active = true, generation = 0, sequence = 0, pending = [];
  const events = [], counts = { inputs: 0, pseudoFrames: 0, sends: 0, pseudoSends: 0, errors: 0 };
  if (renderAcks !== null) { counts.ackFrames = 0; counts.ackSends = 0; }
  const copy = value => JSON.parse(JSON.stringify(value));
  const opcodes = args => Array.isArray(args[0]) ? args[0].map(frame =>
    Array.isArray(frame) && Number.isSafeInteger(frame[0]) ? frame[0] : null) : null;
  const recognized = args => args.length === 1 && Array.isArray(args[0]) && args[0].length > 0 && args[0].every(frame =>
    Array.isArray(frame) && frame.length === 3 && Number.isSafeInteger(frame[1]) && frame[1] >= 0 &&
    ((frame[0] === 79 && Array.isArray(frame[2]) && frame[2].every(value => typeof value === 'string')) ||
      (renderAcks !== null && frame[0] === 9 && (frame[2] === null || typeof frame[2] === 'string'))));
  const send = (receiver, args, sequences, frames) => {
    counts.sends++; if (frames?.some(frame => frame[0] === 79)) counts.pseudoSends++;
    if (renderAcks !== null && frames?.some(frame => frame[0] === 9)) counts.ackSends++;
    const event = { type: 'send', sequences, frames: frames ? copy(frames) : null, returned: false }; events.push(event);
    if (captureOpcodes) event.opcodes = opcodes(args);
    if (now) event.startedAt = now();
    try { const value = original.apply(receiver, args); event.returned = true; return value; }
    catch (error) { counts.errors++; event.error = String(error); throw error; }
    finally { if (now) event.endedAt = now(); }
  };
  const flush = () => {
    generation++;
    if (!pending.length) return;
    const items = pending; pending = [];
    const frames = items.flatMap(item => item.frames);
    return send(items[0].receiver, [frames], items.map(item => item.sequence), frames);
  };
  const wrapper = function (...args) {
    if (!active) throw Error('Released reply wrapper');
    const at = now?.();
    const id = ++sequence, known = recognized(args);
    counts.inputs++;
    if (known) {
      counts.pseudoFrames += args[0].filter(frame => frame[0] === 79).length;
      if (renderAcks !== null) counts.ackFrames += args[0].filter(frame => frame[0] === 9).length;
    }
    const event = { type: 'input', sequence: id, frames: known ? copy(args[0]) : null };
    if (now) event.at = at;
    if (captureOpcodes) event.opcodes = opcodes(args);
    events.push(event);
    const coalesce = known && args[0].every(frame => frame[0] === 79 ? batch : renderAcks === true);
    if (!coalesce) {
      flush(); return send(this, args, [id], known ? args[0] : null);
    }
    // Keep receiver changes and unrelated wire messages as strict barriers.
    if (pending.length && pending[0].receiver !== this) flush();
    pending.push({ receiver: this, sequence: id, frames: args[0] });
    if (pending.length >= 512) return flush();
    if (pending.length === 1) {
      const scheduled = ++generation;
      queueMicrotask(() => { if (active && scheduled === generation) flush(); });
    }
  };
  Object.defineProperty(tunnel, 'sendSync', { configurable: true, writable: true, enumerable: descriptor?.enumerable ?? false, value: wrapper });
  const state = () => ({ ...counts, sequence, pending: pending.length, owned: active && tunnel.sendSync === wrapper });
  return {
    state, mark: () => now?.() ?? null,
    takeEvents() { return events.splice(0); },
    restore() {
      if (!active || tunnel.sendSync !== wrapper || pending.length || events.length || counts.errors) throw Error('Reply restoration requires owned, drained, archived work');
      active = false; generation++;
      if (descriptor) Object.defineProperty(tunnel, 'sendSync', descriptor); else delete tunnel.sendSync;
      if (tunnel.sendSync !== original) throw Error('Reply tunnel not restored');
      return { ...state(), restored: true };
    },
  };
}
