import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { createWeChatDebugRecordControl } from '../shared/wechat-debug-records.mjs';

function fixture({ rows = [], enabled = true, pid = 123, url = 'http://fixture/__pageframe__/pages/control/index', failDiscard = false } = {}) {
  const calls = [], root = { parent: null };
  const tree = { roots: [root], nodeIdMap: new Map([[root, 1]]), idNodeMap: new Map([[1, { node: root }]]),
    pseudoNodeIdMap: new Map(),
    treeViewer: { getParent: node => node.parent }, getMode: () => 'composed',
    deleteNode(node) {
      this.idNodeMap.delete(this.nodeIdMap.get(node)); this.nodeIdMap.delete(node);
      for (const id of Object.values(this.pseudoNodeIdMap.get(node) ?? {})) this.idNodeMap.delete(id);
      this.pseudoNodeIdMap.delete(node);
    } };
  const adapter = { enabled, tree, async disable() { this.enabled = false; },
    async enable() { this.enabled = true; }, async getDocument() { calls.push('getDocument'); } };
  const context = vm.createContext({ document: { querySelectorAll: () => rows },
    globalThis: { __inspectee__: { _inspectee: { adapters: { DOM: adapter } } } } });
  const invoke = async (_channel, _id, service, method, ...args) => {
    calls.push([service, method, ...args.slice(0, 2)]);
    if (service === 'IProxyService') return [{ id: 7, url }];
    if (method === 'getProcessId') return pid;
    if (method === 'attachDebugger') return;
    assert.equal(method, 'sendDebuggerCommand'); assert.equal(args[0], 7);
    const [, command, params] = args;
    if (command === 'Runtime.evaluate') return { result: { value: await vm.runInContext(params.expression, context) } };
    if (command === 'Runtime.discardConsoleEntries') { if (failDiscard) throw new Error('Disposal unavailable'); return {}; }
    if (command === 'Runtime.getHeapUsage') return { usedSize: 100 };
    if (command === 'Memory.getDOMCounters') return { nodes: rows.length + 1 };
    assert.fail(`Unexpected debugger command: ${command}`);
  };
  const realm = vm.createContext({ top: { __global__: { __messager__: { invoke } } },
    location: { origin: 'http://fixture' }, getApp: () => ({ __benchmarkBuild: 'build' }),
    getCurrentPages: () => [{ route: 'pages/control/index' }] });
  const mini = { evaluate: (fn, ...args) => { realm.args = args; return vm.runInContext(`(${fn})(...args)`, realm); } };
  return { mini, calls, adapter, rows, tree };
}

test('debug record control preserves rendered rows and restores the previous observer state', async () => {
  for (const enabled of [true, false]) {
    const f = fixture({ enabled }), control = createWeChatDebugRecordControl(f.mini, 'build');
    await control.begin(); assert.equal(f.adapter.enabled, false);
    const row = { id: 'business-row' }; f.rows.push(row);
    await control.discard(); await control.checkpoint('after-business-work');
    assert.equal(f.rows[0], row); assert.equal(control.record.checkpoints[0].inspector.rows, 1);
    assert.equal(control.record.discards, 2);
    await control.restore(); await control.restore();
    assert.equal(f.adapter.enabled, enabled); assert.equal(control.record.state, 'restored');
    assert.equal(f.calls.filter(call => call === 'getDocument').length, enabled ? 1 : 0);
    assert(!f.calls.some(call => Array.isArray(call) && call.includes('HeapProfiler.collectGarbage')));
  }
});

test('a populated, wrong or exited view is refused before changing observation', async () => {
  for (const [options, message] of [[{ rows: [{}] }, /empty page/], [{ url: 'http://other/page' }, /one current page/], [{ pid: 0 }, /renderer has exited/]]) {
    const f = fixture(options), control = createWeChatDebugRecordControl(f.mini, 'build');
    await assert.rejects(control.begin(), message); await control.restore();
    assert.equal(f.adapter.enabled, true); assert.equal(control.record.discards, 0);
  }
});

test('failed disposal remains an error and observation can still be restored', async () => {
  const f = fixture({ failDiscard: true }), control = createWeChatDebugRecordControl(f.mini, 'build');
  await assert.rejects(control.begin(), /Disposal unavailable/);
  assert.equal(f.adapter.enabled, false); await control.restore(); assert.equal(f.adapter.enabled, true);
});

test('query-created connected indexes survive; only detached debug indexes are released', async () => {
  const f = fixture(), control = createWeChatDebugRecordControl(f.mini, 'build');
  await control.begin();
  const row = { parent: f.tree.roots[0], business: 'untouched' };
  const text = { parent: row }, detached = { parent: null };
  for (const [node, id] of [[row, 2], [text, 3], [detached, 4]]) {
    f.tree.nodeIdMap.set(node, id); f.tree.idNodeMap.set(id, { node });
  }
  await assert.rejects(control.checkpoint('before-disposal'), /disconnected nodes/);
  assert(f.tree.nodeIdMap.has(detached));
  await control.discard(); await control.checkpoint('after-disposal');
  assert.equal(f.tree.nodeIdMap.get(row), 2); assert.equal(f.tree.idNodeMap.get(3).node, text);
  assert(!f.tree.nodeIdMap.has(detached)); assert(!f.tree.idNodeMap.has(4));
  assert.equal(row.business, 'untouched'); assert.equal(text.parent, row);
  assert.deepEqual(control.record.releases.map(r => r.removed), [0, 1]);
  await control.restore();
});

test('inconsistent inspector maps are rejected before any debug index deletion', async () => {
  const f = fixture(), control = createWeChatDebugRecordControl(f.mini, 'build');
  await control.begin(); const detached = { parent: null };
  f.tree.nodeIdMap.set(detached, 2); f.tree.idNodeMap.set(2, { node: f.tree.roots[0] });
  await assert.rejects(control.discard(), /Inspector index mismatch/);
  assert(f.tree.nodeIdMap.has(detached)); await control.restore();
});

test('pseudo indexes use the actual SDK wrapper shape and preserve connected entries', async () => {
  const f = fixture(), control = createWeChatDebugRecordControl(f.mini, 'build');
  await control.begin();
  const live = f.tree.roots[0], detached = { parent: null };
  const liveEntry = { node: live, pseudoType: 'before' }, deadEntry = { node: detached, pseudoType: 'after' };
  f.tree.pseudoNodeIdMap.set(live, { before: 2 }); f.tree.idNodeMap.set(2, liveEntry);
  f.tree.pseudoNodeIdMap.set(detached, { after: 3 }); f.tree.idNodeMap.set(3, deadEntry);
  await control.discard(); await control.checkpoint('pseudo-disposal');
  assert.equal(f.tree.idNodeMap.get(2), liveEntry); assert.equal(f.tree.pseudoNodeIdMap.get(live).before, 2);
  assert(!f.tree.idNodeMap.has(3)); assert(!f.tree.pseudoNodeIdMap.has(detached));
  assert.equal(control.record.releases[1].removed, 0);
  assert.equal(control.record.releases[1].removedNodes, 1);
  assert.equal(control.record.releases[1].reverseRemoved, 1);
  await control.restore();
});
