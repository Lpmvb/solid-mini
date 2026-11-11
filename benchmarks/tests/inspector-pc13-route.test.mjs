import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { installInspectorPC13Route } from '../experimental/inspector-pc13-route.mjs';

function fixture(behavior = () => {}) {
  const calls = [];
  const list = Array.from({ length: 6 }, (_, slot) => new Proxy(function (...args) {
    calls.push({ slot, receiver: this, args }); return behavior(slot, this, args);
  }, {}));
  const originals = list.slice(), service = { _cmdListeners: new Map([['51', list], ['16', []], ['0', []]]) };
  const install = (options = {}) => installInspectorPC13Route(service, { enabled: true, listeners: originals, publisherSlot: 4, ...options });
  return { calls, list, originals, service, install };
}
const payload = () => ({ command: 'PC13', data: {} });
const meta = () => ({ from: 'app', fromShortName: 'app' });
const dispatch = (f, p = payload(), m = meta()) => { for (const fn of f.list.slice()) fn(p, m); };

test('default disabled does not inspect or mutate a service', () => {
  for (const enabled of [undefined, false, 'true', 'false', 1]) {
    const handle = installInspectorPC13Route(new Proxy({}, { get() { throw Error('read'); } }), { enabled });
    assert.deepEqual(handle.state(), { installed: false, enabled: false, restored: true, reason: 'disabled' });
    assert.deepEqual(handle.deactivate(), handle.state());
  }
});

test('missing, stale, sparse and frozen binding references never enable routing', () => {
  for (const options of [{ listeners: undefined }, { publisherSlot: undefined }, { publisherSlot: 6 },
    { listeners: Array(6) }, { listeners: Array.from({ length: 6 }, () => () => {}) }]) {
    const f = fixture(), handle = f.install(options); assert.equal(handle.state().installed, false); assert.deepEqual(f.list, f.originals);
  }
  const f = fixture(); Object.freeze(f.list);
  assert.equal(f.install().state().installed, false); assert.deepEqual(f.list, f.originals);
  for (const service of [undefined, {}, { _cmdListeners: {} }]) {
    assert.equal(installInspectorPC13Route(service, { enabled: true }).state().installed, false);
  }
});

test('only the explicitly observed publisher runs, with exact arguments, return value and receiver', () => {
  const marker = {}, f = fixture(() => marker), h = f.install(), p = payload(), m = meta();
  for (const [slot, fn] of f.list.entries()) assert.equal(fn(p, m), slot === 4 ? marker : undefined);
  assert.equal(f.calls.length, 1); assert.deepEqual(f.calls[0], { slot: 4, receiver: undefined, args: [p, m] });
  assert.equal(h.state().skipped, 5); assert.equal(h.state().originalCalls, 1);
  assert.equal(h.deactivate().restored, true); assert.deepEqual(f.list, f.originals);
});

test('all other commands forward to all six and do not retain payloads or event history', () => {
  const f = fixture(), h = f.install();
  const data = { get unread() { throw Error('Must not traverse'); }, toJSON() { throw Error('Must not serialize'); } };
  for (let i = 0; i < 1000; i++) dispatch(f, { command: i % 2 ? 'PC9' : 'PC13', data });
  assert.equal(f.calls.length, 3500); assert.equal(h.state().enabled, true); assert.equal(h.state().failures, 0);
  assert.equal(h.state().calls, 6000); assert(JSON.stringify(h.state()).length < 256);
  assert(Object.values(h.state()).every(value => value === null || typeof value !== 'object'));
  h.deactivate();
});

test('foreign realms, accessors, unknown shapes and receiver changes deactivate and forward unchanged', () => {
  for (const p of [vm.runInNewContext('({command:"PC13",data:{}})'), { get command() { throw Error('getter'); }, data: {} },
    { ...payload(), future: 1 }, Object.assign(Object.create(null), payload()), { ...payload(), [Symbol()]: 1 }]) {
    const f = fixture(), h = f.install(); dispatch(f, p);
    assert.equal(f.calls.length, 6); assert(f.calls.every(c => c.args[0] === p));
    assert.equal(h.state().reason, 'unsupported-call'); assert.equal(h.state().restored, true);
  }
  for (const args of [[payload()], [payload(), meta(), 1], [payload(), {}]]) {
    const f = fixture(), h = f.install(); f.list[0](...args);
    assert.equal(f.calls.length, 1); assert.deepEqual(f.calls[0].args, args); assert.equal(h.state().restored, true);
  }
  const receiver = {}, f = fixture(), h = f.install(); f.list[0].call(receiver, payload(), meta());
  assert.equal(f.calls[0].receiver, receiver); assert.equal(h.state().restored, true);
});

test('installed SDK no-data pull commands keep routing active; unknown no-data messages still stop it', () => {
  for (const command of ['PC2', 'PC3']) {
    const f = fixture(), h = f.install(), p = { command };
    dispatch(f, p); assert.equal(f.calls.length, 6);
    assert(f.calls.every(c => c.args[0] === p && !Object.hasOwn(c.args[0], 'data')));
    assert.equal(h.state().enabled, true); assert.equal(h.state().skipped, 0);
    dispatch(f); assert.equal(f.calls.length, 7); assert.equal(h.state().skipped, 5); h.deactivate();
  }
  for (const command of ['PC13', 'PC99']) {
    const f = fixture(), h = f.install(); dispatch(f, { command });
    assert.equal(f.calls.length, 6); assert.equal(h.state().reason, 'unsupported-call');
    assert.equal(h.state().restored, true);
  }
});

test('guard exceptions forward the same call and uninstall without an unread-event deadlock', () => {
  const f = fixture(), h = f.install(), p = new Proxy({}, { getPrototypeOf() { throw Error('guard'); } });
  dispatch(f, p); assert.equal(f.calls.length, 6); assert.equal(h.state().failures, 1);
  assert.equal(h.state().reason, 'guard-failed'); assert.equal(h.state().restored, true);
});

test('original exceptions keep identity, disable routing and restore before the next dispatch', () => {
  const failure = {}, f = fixture(() => { throw failure; }), h = f.install();
  const publisher = f.list[4]; assert.throws(() => publisher(payload(), meta()), error => error === failure);
  assert.equal(h.state().reason, 'callback-failed'); assert.equal(h.state().restored, true);
  assert.deepEqual(f.list, f.originals);
});

test('deactivation inside an original waits for return; retained wrappers become forwarding references', () => {
  let h; const f = fixture(() => {
    const state = h.deactivate(); assert.equal(state.enabled, false); assert.equal(state.restored, false);
    assert.equal(state.activeCalls, 1); assert.equal(state.pendingRestore, true);
  }); h = f.install(); const retained = f.list[4]; retained(payload(), meta());
  assert.equal(h.state().restored, true); const before = h.state();
  // Stop requesting deactivation inside the callback on subsequent direct calls.
  const second = fixture(), handle = second.install(), old = second.list.slice(); handle.deactivate();
  for (const fn of old) fn(payload(), meta()); assert.equal(second.calls.length, 6); assert.equal(handle.state().calls, 0);
  assert.equal(h.state().calls, before.calls);
});

test('ownership loss disables routing without overwriting foreign callbacks, tables or descriptors', () => {
  for (const mutate of [f => { f.list[1] = () => {}; }, f => { f.service._cmdListeners = new Map(f.service._cmdListeners); },
    f => { f.service._cmdListeners.set('extra', []); }, f => { Object.defineProperty(f.list, '0', { enumerable: false }); }]) {
    const f = fixture(), h = f.install(), retained = f.list[0]; mutate(f);
    const descriptors = Object.getOwnPropertyDescriptors(f.list), table = f.service._cmdListeners;
    retained(payload(), meta()); assert.equal(f.calls.length, 1); assert.equal(h.state().enabled, false);
    assert.equal(h.state().restored, false); assert.equal(h.state().reason, 'ownership-changed');
    assert.deepEqual(Object.getOwnPropertyDescriptors(f.list), descriptors); assert.equal(f.service._cmdListeners, table);
    h.deactivate(); assert.deepEqual(Object.getOwnPropertyDescriptors(f.list), descriptors);
  }
});

test('serialized candidate runs in the target realm and restores exact non-enumerable slot descriptors', () => {
  const context = vm.createContext({ installSource: String(installInspectorPC13Route) });
  const result = vm.runInContext(`(()=>{const install=eval('('+installSource+')');let forwarded=0;
    const list=Array.from({length:6},()=>new Proxy(function(){forwarded++},{}));
    Object.defineProperty(list,'3',{enumerable:false});const before=Object.getOwnPropertyDescriptors(list);
    const service={_cmdListeners:new Map([['51',list]])};const h=install(service,{enabled:true,listeners:list.slice(),publisherSlot:1});
    for(const fn of list)fn({command:'PC13',data:{}},{from:'app',fromShortName:'app'});
    const stopped=h.deactivate();return{forwarded,stopped,exact:Object.keys(before).every(k=>
      Reflect.ownKeys(before[k]).every(p=>Object.getOwnPropertyDescriptor(list,k)[p]===before[k][p]))}})()`, context);
  assert.equal(result.forwarded, 1); assert.equal(result.stopped.restored, true); assert.equal(result.exact, true);
});

test('cleanup is idempotent and binding capture never consumes a custom unbounded iterator', () => {
  const f = fixture(); f.originals[Symbol.iterator] = () => { throw Error('Do not iterate binding input'); };
  const h = f.install(); dispatch(f); assert.equal(f.calls.length, 1);
  const first = h.deactivate(); assert.equal(first.restored, true); assert.equal(first.pendingRestore, false);
  assert.deepEqual(h.deactivate(), first); assert.deepEqual(h.state(), first);
});
