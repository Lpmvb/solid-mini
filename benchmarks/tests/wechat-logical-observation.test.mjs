import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { createLogicalObservationControl } from '../wechat-logical-observation.mjs';

function fixture(enabled = true) {
  const calls = [], roots = [{}, {}];
  const tree = { _enableObservation: enabled, roots, _rootObservers: enabled ? [...roots] : [],
    getMode: () => 'logical',
    disableObservation() { calls.push('disable'); this._enableObservation = false; this._rootObservers = []; },
    enableObservation() { calls.push('enable'); this._enableObservation = true; this._rootObservers = [...roots]; },
  };
  const page = { __wxWebviewId__: 42, route: 'pages/test/index' };
  const context = vm.createContext({ __glassEaselAdapter__: { getAppServiceEngine: () => ({ getCurrentPages: () => [page] }) },
    __inspectee__: { _inspectee: { adapters: {
    DOM: { enabled: true, tree }, Exparser: { enabled: false, tree },
  } } } });
  const fixture = { pid: 123, route: 'pages/test/index', build: 'sealed', calls, tree, page, context, rows: 0 };
  const invoke = async (_kind, _version, service, method, ...args) => {
    assert.equal(service, 'IWebviewManagerServiceMain'); calls.push(method);
    if (method === 'getProcessId') { assert.equal(args[0], 9); return fixture.pid; }
    assert.equal(method, 'sendDebuggerCommand'); assert.equal(args[1], 'Runtime.evaluate');
    if (args[0] === 10) return { result: { value: fixture.rows } };
    assert.equal(args[0], 9);
    assert.equal(args[2].contextId, 12); assert.equal(args[2].awaitPromise, undefined);
    try { return { result: { value: vm.runInContext(args[2].expression, context) } }; }
    catch (error) { return { exceptionDetails: { text: error.message } }; }
  };
  const mini = { evaluate: async (fn, ...args) => vm.runInNewContext(`(${fn.toString()})(...args)`, {
    args, top: { __global__: { __messager__: { invoke } } },
    getApp: () => ({ __benchmarkBuild: fixture.build }), getCurrentPages: () => [{ route: fixture.route }],
  }) };
  fixture.makeControl = options => createLogicalObservationControl(mini, {
    app: { id: 9 }, view: { id: 10 }, context: { id: 12 }, current: { build: 'sealed', route: fixture.route },
    logical: { framework: 'glass-easel', pageId: 42 }, nativeView: { framework: 'glass-easel', rows: 0 },
  }, 'sealed', options);
  fixture.control = fixture.makeControl();
  return fixture;
}

test('logical control preserves adapter flags and restores either original observation state', async () => {
  for (const enabled of [true, false]) {
    const f = fixture(enabled); await f.control.begin();
    assert.equal(f.tree._enableObservation, false); await f.control.checkpoint({ n: 5000 });
    await f.control.restore({ settled: true }); assert.equal(f.tree._enableObservation, enabled);
    assert.equal(f.control.record.state, 'restored'); assert.equal(f.control.record.initial.dom, true);
    assert.equal(f.control.record.restored.exparser, false);
  }
});

test('unsettled work, replaced processes and changed routes prohibit restoration', async () => {
  for (const cause of ['unsettled', 'pid', 'route']) {
    const f = fixture(); await f.control.begin(); const before = f.calls.filter(c => c === 'enable').length;
    if (cause === 'pid') f.pid++;
    if (cause === 'route') f.route = 'another/page';
    await assert.rejects(f.control.restore({ settled: cause !== 'unsettled' }));
    assert.equal(f.calls.filter(c => c === 'enable').length, before); assert.equal(f.tree._enableObservation, false);
    const requests = f.calls.length; f.control.defer(cause); assert.equal(f.calls.length, requests);
    assert.equal(f.control.record.state, 'deferred');
  }
});

test('an exited target is rejected before inspector evaluation or mutation', async () => {
  const f = fixture(); f.pid = 0;
  await assert.rejects(f.control.begin(), /AppService has exited/);
  assert(!f.calls.includes('sendDebuggerCommand')); assert(!f.calls.includes('disable'));
});

test('concurrent owners and same-route page replacements cannot override the owning controller', async () => {
  const f = fixture(); await f.control.begin();
  await assert.rejects(f.makeControl().begin(), /Logical observation evaluation failed/);
  assert.equal(f.tree._enableObservation, false);
  f.page.__wxWebviewId__ = 43;
  await assert.rejects(f.control.restore({ settled: true }));
  assert.equal(f.tree._enableObservation, false);
});

test('checkpoint failure locks restoration before changing a foreign observation state', async () => {
  const f = fixture(); await f.control.begin(); f.tree.enableObservation();
  await assert.rejects(f.control.checkpoint('drift'));
  const calls = f.calls.length; await assert.rejects(f.control.restore({ settled: true }));
  assert.equal(f.calls.length, calls); assert.equal(f.tree._enableObservation, true);
});

test('baseline persistence failure prevents claiming or disabling the inspector', async () => {
  const f = fixture(); const c = f.makeControl({ persist: async () => { throw Error('disk full'); } });
  await assert.rejects(c.begin(), /disk full/); assert.equal(f.tree._enableObservation, true);
  assert.equal(f.context.__solidMiniLogicalObservation, undefined);
});

test('a stale empty-view capture cannot permit disabling a currently populated view', async () => {
  const f = fixture(); f.rows = 1; await assert.rejects(f.control.begin(), /currently empty view/);
  assert.equal(f.tree._enableObservation, true); assert.equal(f.context.__solidMiniLogicalObservation, undefined);
});
