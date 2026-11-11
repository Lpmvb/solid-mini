// Diagnostic callback observation necessarily replaces callback identity. All
// original invocations, callback arguments, receivers and return values run.
export function installInspectorRenderRequests(channel, now = () => performance.now()) {
  const original = channel.render, descriptor = Object.getOwnPropertyDescriptor(channel, 'render');
  if (typeof original !== 'function' || !descriptor?.configurable) throw Error('Unsupported render channel');
  let active = true, order = 0;
  const counts = { calls: 0, completed: 0, pending: 0, peak: 0, callbacks: 0, duplicates: 0, errors: 0, forwarded: 0 }, events = [];
  const wrapper = function (...args) {
    if (!active) throw Error('Released render wrapper');
    if (args.length !== 1 || typeof args[0] !== 'function') { counts.forwarded++; return original.apply(this, args); }
    const callback = args[0], event = { id: ++counts.calls, start: now(), startOrder: ++order, callbacks: [] };
    if (events.length < 4) event.stack = new Error('Render request origin').stack;
    events.push(event); counts.pending++; counts.peak = Math.max(counts.peak, counts.pending);
    const observed = function (...values) {
      if (event.callbacks.length) counts.duplicates++;
      else { counts.pending--; counts.completed++; }
      counts.callbacks++;
      const record = { at: now(), order: ++order, values: values.map(value => value === null ? { type: 'null' }
        : value instanceof Error ? { type: 'error', message: value.message } : { type: typeof value }) };
      event.callbacks.push(record);
      try { return callback.apply(this, values); }
      catch (error) { counts.errors++; record.threw = true; throw error; }
      finally { record.end = now(); }
    };
    try { return original.call(this, observed); }
    catch (error) { counts.errors++; event.threw = true; throw error; }
    finally { event.returnedAt = now(); }
  };
  Object.defineProperty(channel, 'render', { ...descriptor, value: wrapper });
  const state = () => ({ ...counts, owned: active && channel.render === wrapper });
  return {
    source: String(original), state, checkpoint: () => ({ at: now(), order, state: state() }),
    takeEvents() { if (counts.pending) throw Error('Render requests still pending'); return events.splice(0); },
    restore() {
      if (!state().owned || counts.pending || events.length || counts.errors || counts.duplicates) throw Error('Render restoration requires owned, settled, successful, archived work');
      Object.defineProperty(channel, 'render', descriptor); active = false;
      if (channel.render !== original) throw Error('Render method not restored');
      return { ...state(), restored: true };
    },
  };
}
