// Observe the original result without replacing its promise or skipping work.
export function installInspectorPseudoQueries(viewer, now = () => performance.now()) {
  const original = viewer.getPseudoTypes, descriptor = Object.getOwnPropertyDescriptor(viewer, 'getPseudoTypes');
  if (typeof original !== 'function' || (descriptor && !descriptor.configurable)) throw Error('Unsupported pseudo-query method');
  let active = true, calls = 0, settled = 0, pending = 0, peak = 0, errors = 0, order = 0;
  const events = [];
  const wrapper = function (...args) {
    if (!active) throw Error('Released query wrapper');
    const event = { id: ++calls, start: now(), startOrder: ++order }; events.push(event); pending++; peak = Math.max(peak, pending);
    const finish = (value, failed) => {
      event.end = now(); event.endOrder = ++order; event.failed = failed;
      event.value = value === null ? null : Array.isArray(value) && value.every(type => typeof type === 'string') ? [...value] : 'unrecognized';
      pending--; settled++; if (failed) errors++;
    };
    let value;
    try { value = original.apply(this, args); }
    catch (error) { event.returnedAt = now(); finish(undefined, true); throw error; }
    event.returnedAt = now();
    if (value instanceof Promise) value.then(result => finish(result, false), () => finish(undefined, true));
    else finish(value, false);
    return value;
  };
  Object.defineProperty(viewer, 'getPseudoTypes', { configurable: true, writable: true, enumerable: descriptor?.enumerable ?? false, value: wrapper });
  const state = () => ({ calls, settled, pending, peak, errors, owned: active && viewer.getPseudoTypes === wrapper });
  return {
    source: String(original), state, mark: now, checkpoint: () => ({ at: now(), order, state: state() }),
    takeEvents() { if (pending) throw Error('Query events are still pending'); return events.splice(0); },
    restore() {
      if (!active || viewer.getPseudoTypes !== wrapper || pending || events.length || errors) throw Error('Query restoration requires owned, settled, archived work');
      active = false;
      if (descriptor) Object.defineProperty(viewer, 'getPseudoTypes', descriptor); else delete viewer.getPseudoTypes;
      if (viewer.getPseudoTypes !== original) throw Error('Query method not restored');
      return { ...state(), restored: true };
    },
  };
}
