import { notifyObservers } from './native-observers.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  definePage, defineComponent, createSignal, createMemo, createStore, createRoot,
  onCleanup, onLoad, onReady, onShow, onHide, onUnload, onAttached, onDetached,
  useInstance, flush, getOwner, runWithOwner,
} from '../dist/index.js';

let pageDefinition;
let componentDefinition;
globalThis.Page = options => { pageDefinition = options; };
globalThis.Component = options => { componentDefinition = options; };

function host({ delayed = false, properties } = {}) {
  const patches = [];
  const callbacks = [];
  const instance = {
    data: {},
    ...(properties ? { properties } : {}),
    setData(patch, done) {
      patches.push(JSON.parse(JSON.stringify(patch)));
      for (const [key, value] of Object.entries(patch)) {
        const parts = key.split(/\.|\[|\]/).filter(Boolean);
        let target = this.data;
        for (let i = 0; i < parts.length - 1; i++) {
          const part = parts[i];
          if (target[part] == null || typeof target[part] !== 'object') {
            target[part] = /^\d+$/.test(parts[i + 1]) ? [] : {};
          }
          target = target[part];
        }
        target[parts[parts.length - 1]] = value;
      }
      if (delayed) callbacks.push(done);
      else done?.();
    },
  };
  return { instance, patches, callbacks };
}
function page(setup, options, hostOptions) {
  definePage(setup, options);
  const native = pageDefinition;
  const mock = host(hostOptions);
  return { ...mock, native, load: (query = {}) => native.onLoad.call(mock.instance, query),
    unload: () => native.onUnload.call(mock.instance) };
}

test('deferred child hooks inherit their owner host even during another page setup', () => {
  let owner, disposeChild;
  const shown = [];
  const first = page(() => { owner = getOwner(); });
  first.load();
  const second = page(() => {
    assert.equal(useInstance(), second.instance);
    runWithOwner(owner, () => createRoot(dispose => {
      disposeChild = dispose;
      assert.equal(useInstance(), first.instance);
      onShow(() => shown.push('first'));
    }));
    onShow(() => shown.push('second'));
  });
  second.load();
  first.native.onShow.call(first.instance);
  assert.deepEqual(shown, ['first']);
  second.native.onShow.call(second.instance);
  assert.deepEqual(shown, ['first', 'second']);
  disposeChild();
  first.native.onShow.call(first.instance);
  assert.deepEqual(shown, ['first', 'second']);
  second.unload(); first.unload();
});

test('page tracks accessors and memo; events batch and preserve instance this', () => {
  let setupCount = 0;
  const p = page(query => {
    setupCount++;
    const [count, setCount] = createSignal(Number(query.start ?? 0));
    const double = createMemo(() => count() * 2);
    return { data: { count, double }, methods: {
      increment() {
        assert.equal(this, useHost);
        assert.equal(getOwner(), null);
        setCount(n => n + 1); setCount(n => n + 1);
      },
    } };
  });
  const useHost = p.instance;
  p.load({ start: '3' });
  flush();
  assert.deepEqual(p.patches, [{ count: 3, double: 6 }]);
  p.instance.increment();
  flush();
  assert.deepEqual(p.patches[1], { count: 5, double: 10 });
  assert.equal(setupCount, 1);
  p.unload();
});

test('unchanged top-level bindings are omitted', () => {
  let set;
  const p = page(() => {
    const [count, write] = createSignal(0); set = write;
    return { data: { count, stable: () => ({ label: 'same' }) } };
  });
  p.load(); flush(); set(1); flush();
  assert.deepEqual(p.patches[1], { count: 1 });
  p.unload();
});

test('a store array edit sends the changed field path', () => {
  let setRows;
  const p = page(() => {
    const [rows, write] = createStore([{ id: 1, amount: 10 }, { id: 2, amount: 20 }]);
    setRows = write;
    return { data: { rows: () => rows } };
  });
  p.load(); flush();
  setRows(draft => { draft[0].amount = 11; }); flush();
  assert.deepEqual(p.patches[1], { 'rows[0].amount': 11 });
  setRows(draft => { draft.push({ id: 3, amount: 30 }); }); flush();
  assert.deepEqual(p.patches[2], { rows: [{ id: 1, amount: 11 }, { id: 2, amount: 20 }, { id: 3, amount: 30 }] });
  p.unload();
});

test('nested store mutation is tracked and previous snapshots remain immutable', () => {
  let mutate;
  const p = page(() => {
    const [profile, setProfile] = createStore({ user: { name: 'A' }, tags: ['x'] });
    mutate = () => setProfile(draft => { draft.user.name = 'B'; draft.tags.push('y'); });
    return { data: { profile: () => profile } };
  });
  p.load(); flush();
  const first = structuredClone(p.instance.data.profile);
  mutate(); flush();
  assert.deepEqual(p.patches[1], { 'profile.user.name': 'B', 'profile.tags': ['x', 'y'] });
  assert.equal(first.user.name, 'A');
  p.unload();
});

test('one in-flight setData coalesces to latest state including reversions', () => {
  let set;
  const p = page(() => {
    const [count, write] = createSignal(0); set = write;
    return { data: { count } };
  }, {}, { delayed: true });
  p.load(); flush(); set(1); flush(); set(2); flush();
  assert.equal(p.patches.length, 1);
  p.callbacks.shift()();
  assert.deepEqual(p.patches[1], { count: 2 });
  set(3); flush(); set(2); flush();
  p.callbacks.shift()();
  assert.equal(p.patches.length, 2);
  p.unload();
});

test('unload cancels queued patches, late callbacks and saved methods', () => {
  let cleaned = 0;
  const p = page(() => {
    const [count, setCount] = createSignal(0);
    onCleanup(() => { cleaned++; });
    return { data: { count }, methods: { increment: () => { setCount(n => n + 1); } } };
  }, {}, { delayed: true });
  p.load(); flush();
  const saved = p.instance.increment;
  saved(); flush(); p.unload(); saved(); p.callbacks.shift()(); flush();
  assert.equal(p.patches.length, 1);
  assert.equal(cleaned, 1);
  assert.equal('increment' in p.instance, false);
  p.unload(); assert.equal(cleaned, 1);
});

test('two instances keep independent roots and methods', () => {
  definePage(() => {
    const [count, setCount] = createSignal(0);
    return { data: { count }, methods: { increment: () => { setCount(n => n + 1); } } };
  });
  const native = pageDefinition;
  const a = host().instance; const b = host().instance;
  native.onLoad.call(a, {}); native.onLoad.call(b, {}); flush();
  a.increment(); flush();
  assert.equal(a.data.count, 1); assert.equal(b.data.count, 0);
  native.onUnload.call(a); b.increment(); flush(); assert.equal(b.data.count, 1);
  native.onUnload.call(b);
});

test('instance root outlives owner that synchronously mounted it', () => {
  let cleanup = 0;
  const p = page(() => { onCleanup(() => { cleanup++; }); return { data: { value: () => 1 } }; });
  const disposeOuter = createRoot(dispose => { p.load(); return dispose; });
  disposeOuter(); flush();
  assert.equal(cleanup, 0); assert.equal(p.instance.data.value, 1);
  p.unload(); assert.equal(cleanup, 1);
});

test('page hooks run in order unowned, and throwing unload still releases resources', () => {
  const order = [];
  const p = page(query => {
    assert.equal(useInstance(), p.instance);
    onLoad(q => { assert.equal(q, query); assert.equal(getOwner(), null); order.push('load'); });
    onReady(() => { order.push('ready'); }); onShow(() => { order.push('show'); });
    onHide(() => { order.push('hide'); });
    onUnload(() => { order.push('unload'); throw new Error('hook failure'); });
    onCleanup(() => { order.push('cleanup'); });
  });
  p.load(); p.native.onShow.call(p.instance); p.native.onReady.call(p.instance);
  p.native.onHide.call(p.instance);
  assert.throws(p.unload, /hook failure/);
  assert.deepEqual(order, ['load', 'show', 'ready', 'hide', 'unload', 'cleanup']);
  p.unload();
});

test('failed setup and load hook clean roots and installed methods', () => {
  let cleaned = 0;
  const p = page(() => { onCleanup(() => { cleaned++; }); throw new Error('setup'); });
  assert.throws(p.load, /setup/); assert.equal(cleaned, 1);
  const q = page(() => {
    onCleanup(() => { cleaned++; }); onLoad(() => { throw new Error('load'); });
    return { methods: { tap() {} } };
  });
  assert.throws(q.load, /load/); assert.equal(cleaned, 2);
  assert.equal('tap' in q.instance, false);
});

test('component properties remain reactive without rerunning setup', () => {
  let setupCount = 0; let cleaned = 0; const events = [];
  defineComponent({ properties: { step: { type: Number, value: 1 } }, setup(props) {
    setupCount++;
    const [count, setCount] = createSignal(0);
    onAttached(() => { events.push('attached'); }); onReady(() => { events.push('ready'); });
    onShow(() => { events.push('show'); }); onHide(() => { events.push('hide'); });
    onDetached(() => { events.push('detached'); }); onCleanup(() => { cleaned++; });
    return { data: { count, doubledStep: () => props.step * 2 },
      methods: { increment: () => { setCount(n => n + props.step); } } };
  } });
  const native = componentDefinition;
  const { instance, patches } = host({ properties: { step: 2 } });
  native.lifetimes.attached.call(instance); flush();
  assert.deepEqual(patches[0], { count: 0, doubledStep: 4 });
  instance.properties.step = 3; notifyObservers(native, instance, ['step']); flush();
  instance.increment(); flush();
  assert.equal(instance.data.count, 3); assert.equal(instance.data.doubledStep, 6);
  native.lifetimes.ready.call(instance); native.pageLifetimes.show.call(instance);
  native.pageLifetimes.hide.call(instance); native.lifetimes.detached.call(instance);
  assert.equal(setupCount, 1); assert.equal(cleaned, 1);
  assert.deepEqual(events, ['attached', 'ready', 'show', 'hide', 'detached']);
});

test('own component data does not invalidate property bindings', () => {
  let reads = 0;
  defineComponent({ properties: { value: Number }, setup: props => ({ data: { doubled: () => {
    reads++; return props.value * 2;
  } } }) });
  const native = componentDefinition;
  let updates = 0;
  const instance = { data: {}, properties: { value: 2 }, setData(patch, done) {
    updates++; Object.assign(this.data, patch); notifyObservers(native, this, Object.keys(patch)); done();
  } };
  native.lifetimes.attached.call(instance); flush();
  assert.equal(updates, 1);
  assert.equal(reads, 1);
  native.lifetimes.detached.call(instance);
});

test('property observers retain nested object and array writes even with identical references', () => {
  let reads = 0;
  defineComponent({ properties: { item: Object, rows: Array, flag: Boolean }, setup: props => ({
    data: { value: () => { reads++; return [props.item.amount, props.rows[0], props.flag]; } },
  }) });
  const native = componentDefinition;
  const { instance, patches } = host({ properties: { item: { amount: 1 }, rows: [2], flag: false } });
  notifyObservers(native, instance, ['item']); // Native notifications can precede attached.
  native.lifetimes.attached.call(instance); flush();
  instance.properties.item.amount = 3;
  instance.properties.rows[0] = 4;
  notifyObservers(native, instance, ['item.amount', 'rows[0]']); flush();
  assert.deepEqual(instance.data.value, [3, 4, false]);
  instance.properties.flag = true;
  notifyObservers(native, instance, ['flag']); flush();
  assert.deepEqual(instance.data.value, [3, 4, true]);
  assert.equal(reads, 3);
  native.lifetimes.detached.call(instance);
  instance.properties.item.amount = 5;
  notifyObservers(native, instance, ['item.amount']); flush();
  assert.equal(reads, 3); assert.equal(patches.length, 3);
});

test('components without properties do not subscribe to native data notifications', () => {
  let reads = 0;
  defineComponent({ setup: () => ({ data: { value: () => ++reads } }) });
  const native = componentDefinition, { instance } = host();
  assert.deepEqual(Object.keys(native.observers), []);
  native.lifetimes.attached.call(instance);
  notifyObservers(native, instance, ['value']); flush();
  assert.equal(reads, 1);
  native.lifetimes.detached.call(instance);
});

test('binding error is reported and a subsequent valid value recovers', () => {
  let set; const errors = [];
  const p = page(() => {
    const [value, write] = createSignal({ valid: true }); set = write;
    return { data: { value } };
  }, { onError: error => { errors.push(error); } });
  p.load(); flush();
  const circular = {}; circular.self = circular;
  set(circular); flush();
  assert.match(errors[0].message, /Circular/); assert.equal(p.patches.length, 1);
  set(undefined); flush(); assert.deepEqual(p.patches[1], { value: null });
  set({ shared: { x: 1 } }); flush(); p.unload();
});

test('native setData throw reports error and later updates recover', () => {
  let set; const errors = [];
  const p = page(() => {
    const [n, write] = createSignal(0); set = write; return { data: { n } };
  }, { onError: error => { errors.push(error); } });
  const original = p.instance.setData;
  p.instance.setData = () => { throw new Error('native failure'); };
  p.load(); flush(); assert.match(errors[0].message, /native failure/);
  p.instance.setData = original; set(1); flush();
  assert.deepEqual(p.patches, [{ n: 1 }]); p.unload();
});

test('bindings reject invalid accessors, unsafe keys and native method collisions', () => {
  for (const bindings of [
    { data: { count: 1 } }, { data: { 'user.name': () => 1 } },
    { methods: { setData() {} } }, { data: { tap: () => 1 }, methods: { tap() {} } },
    { methods: JSON.parse('{"__proto__":null}') },
  ]) {
    const p = page(() => bindings);
    assert.throws(p.load, TypeError);
  }
  assert.throws(() => onShow(() => {}), /synchronously/);
  assert.throws(useInstance, /synchronously/);
});

test('unowned event wrapper allows setters even when called by another owner', () => {
  const p = page(() => {
    const [value, set] = createSignal(0);
    return { data: { value }, methods: { tap: () => { set(1); } } };
  });
  p.load(); flush();
  const dispose = createRoot(d => { p.instance.tap(); return d; });
  dispose(); flush(); assert.equal(p.instance.data.value, 1); p.unload();
});

test('changing a scalar never reads an unrelated large binding again', () => {
  let set; let reads = 0; let bindingsRead = 0;
  const rows = Array.from({ length: 1000 }, (_, id) => ({ id, get label() { reads++; return 'coupon'; } }));
  const p = page(() => {
    const [flag, write] = createSignal(false); set = write;
    return { data: { flag, rows: () => { bindingsRead++; return rows; } } };
  });
  p.load(); flush();
  assert.equal(reads, 1000); assert.equal(bindingsRead, 1);
  set(true); flush();
  assert.equal(reads, 1000); assert.equal(bindingsRead, 1);
  assert.deepEqual(p.patches[1], { flag: true });
  p.unload();
});

test('delayed callbacks merge independent bindings and omit reversions to the acknowledged state', () => {
  let setA; let setB;
  const p = page(() => {
    const [a, writeA] = createSignal(0); setA = writeA;
    const [b, writeB] = createSignal(0); setB = writeB;
    return { data: { a, b } };
  }, {}, { delayed: true });
  p.load(); flush();
  setA(1); setB(1); flush(); setA(0); flush();
  const initialDone = p.callbacks.shift(); initialDone();
  assert.deepEqual(p.patches, [{ a: 0, b: 0 }, { b: 1 }]);
  setA(3); setB(2); flush(); setB(1); flush();
  initialDone(); // A duplicate old callback must not release the current request.
  assert.equal(p.patches.length, 2);
  p.callbacks.shift()();
  assert.deepEqual(p.patches[2], { a: 3 });
  p.callbacks.shift()();
  assert.deepEqual(p.instance.data, { a: 3, b: 1 });
  p.unload();
});

test('failed native submission retains other bindings for the next update', () => {
  let set; const errors = [];
  const p = page(() => {
    const [n, write] = createSignal(0); set = write;
    return { data: { n, title: () => 'retained' } };
  }, { onError: error => errors.push(error) });
  const nativeSetData = p.instance.setData;
  p.instance.setData = () => { throw new Error('native failure'); };
  p.load(); flush();
  assert.equal(errors.length, 1); assert.equal(p.patches.length, 0);
  p.instance.setData = nativeSetData;
  set(1); flush();
  assert.deepEqual(p.patches, [{ n: 1, title: 'retained' }]);
  p.unload();
});

test('a binding failure does not block valid independent bindings', () => {
  let setInvalid; let setCount; const errors = [];
  const p = page(() => {
    const [value, writeValue] = createSignal('valid'); setInvalid = writeValue;
    const [count, writeCount] = createSignal(0); setCount = writeCount;
    return { data: { value, count } };
  }, { onError: error => errors.push(error) });
  p.load(); flush();
  setInvalid(1n); setCount(1); flush();
  assert.equal(errors.length, 1);
  assert.deepEqual(p.patches[1], { count: 1 });
  setInvalid('recovered'); flush();
  assert.deepEqual(p.patches[2], { value: 'recovered' });
  p.unload();
});

test('store additions, deletions, array structure and nested accessors stay reactive', () => {
  let mutate; let setName;
  const p = page(() => {
    const [name, writeName] = createSignal('A'); setName = writeName;
    const [state, writeState] = createStore({ rows: [{ id: 1, value: undefined }], info: { old: true, get name() { return name(); } } });
    mutate = () => writeState(draft => {
      delete draft.info.old; draft.info.added = null;
      draft.rows[0].value = 2; draft.rows.push({ id: 2, value: 3 });
    });
    return { data: { rows: () => state.rows, info: () => state.info } };
  });
  p.load(); flush();
  const firstRows = p.instance.data.rows;
  mutate(); setName('B'); flush();
  assert.deepEqual(p.patches[1], { rows: [{ id: 1, value: 2 }, { id: 2, value: 3 }], info: { name: 'B', added: null } });
  assert.deepEqual(JSON.parse(JSON.stringify(firstRows)), [{ id: 1, value: null }]);
  setName('C'); flush(); assert.deepEqual(p.patches[2], { 'info.name': 'C' });
  p.unload();
});

test('plain objects containing nested stores and dynamic dependencies stay reactive', () => {
  let update; let select;
  const p = page(() => {
    const [left, setLeft] = createStore({ count: 0 });
    const [right, setRight] = createStore({ count: 10 });
    const [useLeft, setUseLeft] = createSignal(true); select = setUseLeft;
    update = (side, count) => (side === 'left' ? setLeft : setRight)(draft => { draft.count = count; });
    return { data: { wrapped: () => ({ selected: useLeft() ? left : right }) } };
  });
  p.load(); flush(); update('left', 1); flush();
  assert.deepEqual(p.patches[1], { 'wrapped.selected.count': 1 });
  select(false); flush(); update('left', 2); flush();
  assert.equal(p.patches.length, 3);
  update('right', 11); flush();
  assert.deepEqual(p.patches[3], { 'wrapped.selected.count': 11 });
  p.unload();
});

test('optimized snapshots still reject non-JSON values and unsafe keys', () => {
  const cycle = []; cycle.push(cycle);
  const invalid = [NaN, Infinity, 1n, () => {}, new Date(), new Map(), new Number(1), cycle,
    JSON.parse('{"constructor":1}'), { toJSON() { return 'hidden'; } }];
  for (const value of invalid) {
    const errors = [];
    const p = page(() => ({ data: { value: () => value } }), { onError: error => errors.push(error) });
    p.load(); flush();
    assert.equal(errors.length, 1, String(value)); assert.equal(p.patches.length, 0);
    p.unload();
  }
});

test('a late callback from a throwing native submission cannot acknowledge a newer request', () => {
  let set; let failedDone; const errors = [];
  const p = page(() => {
    const [n, write] = createSignal(0); set = write;
    return { data: { n, title: () => 'retained' } };
  }, { onError: error => errors.push(error) }, { delayed: true });
  const original = p.instance.setData;
  p.instance.setData = (_patch, done) => { failedDone = done; throw new Error('after callback registration'); };
  p.load(); flush();
  p.instance.setData = original;
  set(1); flush(); set(2); flush();
  failedDone();
  assert.equal(p.patches.length, 1);
  assert.deepEqual(p.patches[0], { n: 1, title: 'retained' });
  p.callbacks.shift()();
  assert.deepEqual(p.patches[1], { n: 2 });
  p.callbacks.shift()(); assert.equal(errors.length, 1);
  p.unload();
});

test('unload before the initial flush cancels all binding submissions', () => {
  let cleaned = 0;
  const p = page(() => {
    onCleanup(() => { cleaned++; });
    return { data: { count: () => 1, title: () => 'pending' } };
  });
  p.load(); p.unload(); flush();
  assert.equal(cleaned, 1); assert.equal(p.patches.length, 0);
});

test('recomputed structurally identical JSON does not submit another native update', () => {
  let set; let reads = 0;
  const p = page(() => {
    const [revision, write] = createSignal(0); set = write;
    return { data: { value: () => { revision(); reads++; return { rows: [1, null], label: 'same' }; } } };
  });
  p.load(); flush(); set(1); flush(); set(2); flush();
  assert.equal(reads, 3); assert.equal(p.patches.length, 1);
  p.unload();
});

test('component observers watch scalars at the top level and containers deeply', () => {
  let reads = 0;
  defineComponent({
    properties: {
      count: Number,
      label: { type: String, optionalTypes: [Number] },
      info: { type: Object, optionalTypes: [String] },
      entries: Array,
      any: { type: null },
    },
    setup: props => ({ data: { value: () => {
      reads++;
      return [props.count, props.label, props.info.amount, props.entries[0], props.any];
    } } }),
  });
  const native = componentDefinition;
  assert.deepEqual(Object.keys(native.observers).sort(), ['any.**', 'count', 'entries.**', 'info.**', 'label']);
  const { instance } = host({ properties: { count: 1, label: 2, info: { amount: 3 }, entries: [4], any: 5 } });
  native.lifetimes.attached.call(instance); flush();
  assert.deepEqual(instance.data.value, [1, 2, 3, 4, 5]);
  instance.properties.count = 10;
  notifyObservers(native, instance, ['count']); flush();
  assert.equal(instance.data.value[0], 10);
  const before = reads;
  notifyObservers(native, instance, ['count.nested']); flush();
  assert.equal(reads, before, 'A nested path does not notify a scalar property');
  instance.properties.info.amount = 30;
  notifyObservers(native, instance, ['info.amount']); flush();
  assert.equal(instance.data.value[2], 30);
  instance.properties.entries[0] = 40;
  notifyObservers(native, instance, ['entries[0]']); flush();
  assert.equal(instance.data.value[3], 40);
  instance.properties.label = 20;
  notifyObservers(native, instance, ['label']); flush();
  assert.equal(instance.data.value[1], 20);
  native.lifetimes.detached.call(instance);
});
