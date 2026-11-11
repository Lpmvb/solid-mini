// Observe actual queue boundaries without replacing messages or callbacks.
export function installInspectorQueueTiming(page, now = () => performance.now()) {
  const queue = page._messageQueue, events = [], slots = [];
  let active = true, order = 0, errors = 0;
  const counts = {};
  const frame = value => ({ opcode: Array.isArray(value) ? value[0] : null,
    ...([8, 9, 78, 79].includes(value?.[0]) ? { id: value[1] } : {}) });
  const targets = [[queue, 'push'], [queue, 'block'], [queue, 'unblock'], [queue, 'flush'],
    [page, '_sendMessage'], [page, '_recvMessage']];
  for (const [object, name] of targets) {
    const descriptor = Object.getOwnPropertyDescriptor(object, name);
    if (!descriptor?.configurable || typeof descriptor.value !== 'function') throw Error('Unsupported queue method ' + name);
    slots.push({ object, name, descriptor, original: descriptor.value }); counts[name] = 0;
  }
  for (const slot of slots) {
    slot.wrapper = function (...args) {
      if (!active) throw Error('Released queue timing wrapper');
      counts[slot.name]++;
      const event = { type: slot.name, order: ++order, at: now() };
      if (slot.name === 'push' || slot.name === '_recvMessage') event.frame = frame(args[0]);
      if (slot.name === '_sendMessage') {
        event.frames = Array.isArray(args[0]) ? args[0].map(frame) : null;
        event.argumentCount = args.length;
      }
      events.push(event);
      try { return slot.original.apply(this, args); }
      catch (error) { errors++; event.threw = true; throw error; }
      finally { event.end = now(); event.endOrder = ++order; }
    };
    Object.defineProperty(slot.object, slot.name, { ...slot.descriptor, value: slot.wrapper });
  }
  const state = () => ({ ...counts, errors, owned: active && slots.every(s => s.object[s.name] === s.wrapper) });
  return {
    state, checkpoint: () => ({ at: now(), order, state: state() }),
    takeEvents: () => events.splice(0),
    restore() {
      if (!state().owned || events.length || errors) throw Error('Queue restoration requires owned successful archived work');
      for (const s of slots) Object.defineProperty(s.object, s.name, s.descriptor);
      active = false;
      return { ...state(), restored: slots.every(s => s.object[s.name] === s.original) };
    },
  };
}

export function installInspectorViewRenderTiming(wx, now = () => performance.now()) {
  const name = 'triggerPageReRender', descriptor = Object.getOwnPropertyDescriptor(wx, name), events = [];
  if (!descriptor?.configurable || typeof descriptor.value !== 'function') throw Error('Unsupported view render method');
  const original = descriptor.value;
  let active = true, calls = 0, errors = 0;
  const wrapper = function (...args) {
    if (!active) throw Error('Released view render timing wrapper');
    const event = { id: ++calls, at: now(), argumentCount: args.length }; events.push(event);
    try { return original.apply(this, args); }
    catch (error) { errors++; event.threw = true; throw error; }
    finally { event.end = now(); }
  };
  Object.defineProperty(wx, name, { ...descriptor, value: wrapper });
  const state = () => ({ calls, errors, owned: active && wx[name] === wrapper });
  return {
    state, checkpoint: () => ({ at: now(), state: state() }), takeEvents: () => events.splice(0),
    restore() {
      if (!state().owned || events.length || errors) throw Error('View restoration requires owned successful archived work');
      Object.defineProperty(wx, name, descriptor); active = false;
      return { ...state(), restored: wx[name] === original };
    },
  };
}

export function installInspectorBackendRenderTiming(backend, now = () => performance.now()) {
  const name = 'render', own = Object.getOwnPropertyDescriptor(backend, name), original = backend[name], events = [];
  if (typeof original !== 'function' || (own && !own.configurable) || (!own && !Object.isExtensible(backend))) throw Error('Unsupported backend render');
  let active = true, calls = 0, errors = 0;
  const wrapper = function (...args) {
    if (!active) throw Error('Released backend render timing wrapper');
    const event = { id: ++calls, at: now(), argumentCount: args.length, callbackType: typeof args[0] };
    if (!events.length) event.stack = new Error('Backend render arrival').stack;
    events.push(event);
    try { return original.apply(this, args); }
    catch (error) { errors++; event.threw = true; throw error; }
    finally { event.end = now(); }
  };
  Object.defineProperty(backend, name, { ...(own ?? { configurable: true, writable: true, enumerable: false }), value: wrapper });
  const state = () => ({ calls, errors, owned: active && backend[name] === wrapper });
  return {
    state, checkpoint: () => ({ at: now(), state: state() }), takeEvents: () => events.splice(0),
    restore() {
      if (!state().owned || events.length || errors) throw Error('Backend restoration requires owned successful archived work');
      if (own) Object.defineProperty(backend, name, own); else delete backend[name];
      active = false;
      return { ...state(), restored: backend[name] === original && !!Object.getOwnPropertyDescriptor(backend, name) === !!own };
    },
  };
}
