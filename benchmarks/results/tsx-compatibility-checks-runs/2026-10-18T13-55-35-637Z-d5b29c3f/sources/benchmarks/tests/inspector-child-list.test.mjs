import assert from 'node:assert/strict';
import test from 'node:test';
import { wrapInspectorChildListChanged } from '../experimental/inspector-child-list.mjs';

const node = (name, virtual = false) => ({ name, virtual, childNodes: [] });
const attach = (parent, children) => {
  parent.childNodes = children;
  children.forEach((child, parentIndex) => Object.assign(child, { parentNode: parent, parentIndex }));
  return parent;
};
const logical = n => n.hidden ? [] : n.virtual ? n.childNodes.flatMap(logical) : [n];
const children = parent => [...(parent.shadow ? [parent.shadow] : []), ...parent.childNodes.flatMap(logical)];
function fixture(parent) {
  const events = [], pending = [], ids = new Map();
  let nextId = 1, fallback = 0;
  const id = value => { if (!ids.has(value)) ids.set(value, nextId++); return ids.get(value); };
  id(parent); children(parent).forEach(id);
  const tree = { nodeIdMap: ids, options: { childInsertedSendDepth: 2 },
    mode: 'shadow-skip-virtual', sent: true, expanded: true, getMode() { return this.mode; },
    isAlreadySent: () => tree.sent, isChildNodeAlreadySent: () => tree.expanded,
    treeViewer: {
      getParent(value) { let p = value.shadow ? value.getHostNode() : value.parentNode;
        while (p?.virtual) p = p.parentNode; return p; },
      isShadowRoot: value => !!value.shadow,
      shouldSkipVirtual: value => !!value.virtual,
      findLogicalChildren: value => logical(value),
      isGeneralComponent: value => !!value.shadow,
      getInnerComponentName: () => null,
    },
    emitCDPMessage(name, value) { events.push({ name, ...value }); },
    _getCDPNode(value, parentId, depth) {
      assert.equal(depth, 2);
      const promise = Promise.resolve({ nodeId: id(value), parentId, name: value.name });
      pending.push(promise); return promise;
    },
  };
  const original = (parent, added, removed) => {
    fallback++;
    if (!tree.sent) return;
    if (!tree.expanded) { tree.emitCDPMessage('childNodeCountUpdated', { nodeId: id(parent), childNodeCount: children(parent).length }); return; }
    removed?.forEach(value => tree.emitCDPMessage('childNodeRemoved', { parentNodeId: id(parent), nodeId: id(value) }));
    const order = children(parent);
    added?.forEach(value => {
      const at = order.indexOf(value), previousNodeId = at > 0 ? ids.get(order[at - 1]) : 0;
      tree._getCDPNode(value, id(parent), 2).then(n => tree.emitCDPMessage('childNodeInserted', {
        parentNodeId: id(parent), previousNodeId, node: n }));
    });
  };
  const changed = wrapInspectorChildListChanged(tree, original);
  return { tree, events, id, changed, fallback: () => fallback,
    async flush() { await Promise.all(pending); pending.length = 0; return events.splice(0); } };
}

test('nested virtual predecessors, empty wrappers, prepends and new batch IDs preserve exact order', async () => {
  const a = node('a'), b = node('b'), parent = attach(node('root'), [attach(node('wa', true), [a]), node('empty', true)]);
  const f = fixture(parent), c = node('c');
  attach(parent, [...parent.childNodes, attach(node('nested', true), [attach(node('wb', true), [b]), c])]);
  f.changed(parent, [b, c]);
  assert.deepEqual(await f.flush(), [
    { name: 'childNodeInserted', parentNodeId: f.id(parent), previousNodeId: f.id(a), node: { nodeId: f.id(b), parentId: f.id(parent), name: 'b' } },
    { name: 'childNodeInserted', parentNodeId: f.id(parent), previousNodeId: f.id(b), node: { nodeId: f.id(c), parentId: f.id(parent), name: 'c' } },
  ]);
  const first = node('first'); attach(parent, [first, ...parent.childNodes]); f.changed(parent, [first]);
  assert.equal((await f.flush())[0].previousNodeId, 0); assert.equal(f.fallback(), 0);
});

test('moves and removal-only notifications retain order without enumerating the whole parent', async () => {
  const a = node('a'), b = node('b'), c = node('c'), parent = attach(node('root'), [a, b, c]), f = fixture(parent);
  attach(parent, [c, a, b]); f.changed(parent, [c], [c]);
  const moved = await f.flush();
  assert.equal(moved[0].name, 'childNodeRemoved'); assert.equal(moved[0].nodeId, f.id(c));
  assert.equal(moved[1].previousNodeId, 0);
  attach(parent, [c, b]); f.changed(parent, undefined, [a]);
  assert.deepEqual(await f.flush(), [{ name: 'childNodeRemoved', parentNodeId: f.id(parent), nodeId: f.id(a) }]);
  assert.equal(f.fallback(), 0);
});

test('a component shadow root precedes its light children and is itself the first child', async () => {
  const parent = attach(node('component'), []), shadow = Object.assign(node('shadow'), { shadow: true, getHostNode: () => parent });
  parent.shadow = shadow; parent.getShadowRoot = () => shadow;
  const f = fixture(parent), a = node('light'); attach(parent, [a]);
  f.changed(parent, [a]); assert.equal((await f.flush())[0].previousNodeId, f.id(shadow));
  f.changed(parent, [shadow]); assert.equal((await f.flush())[0].previousNodeId, 0);
  assert.equal(f.fallback(), 0);
});

test('collapsed and unknown nodes and other modes delegate to the original callback', async () => {
  const a = node('a'), parent = attach(node('root'), [a]), f = fixture(parent);
  f.tree.expanded = false; f.changed(parent, [a]);
  assert.deepEqual(await f.flush(), [{ name: 'childNodeCountUpdated', nodeId: f.id(parent), childNodeCount: 1 }]);
  f.tree.sent = false; f.changed(parent, [a]); assert.deepEqual(await f.flush(), []);
  f.tree.sent = true; f.tree.expanded = true; f.tree.mode = 'composed'; f.changed(parent, [a]);
  assert.equal((await f.flush())[0].name, 'childNodeInserted'); assert.equal(f.fallback(), 3);
});

test('one unsupported batch member falls back before any removals or insertions are emitted', async () => {
  const old = node('old'), parent = attach(node('root'), [old]), f = fixture(parent), a = node('a'), b = node('b');
  attach(parent, [a, b]); b.parentIndex = 200;
  f.changed(parent, [a, b], [old]);
  const events = await f.flush(); assert.equal(events.length, 3);
  assert.equal(events[0].name, 'childNodeRemoved'); assert.equal(events[1].node.name, 'a');
  assert.equal(events[2].node.name, 'b'); assert.equal(f.fallback(), 1);
});

test('deterministic inserts, removals and moves agree with an independent flattened-tree oracle', async () => {
  const parent = attach(node('root'), []), f = fixture(parent);
  let seed = 1701, serial = 0;
  const random = max => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed % max; };
  for (let turn = 0; turn < 500; turn++) {
    const before = children(parent), added = [], removed = [];
    const order = [...parent.childNodes];
    if (!order.length || random(3) === 0) {
      const value = node(`new-${serial++}`), wrapper = attach(node('virtual', true), [value]);
      order.splice(random(order.length + 1), 0, wrapper); added.push(value);
    } else {
      const [wrapper] = order.splice(random(order.length), 1), value = wrapper.childNodes[0]; removed.push(value);
      if (random(2)) { order.splice(random(order.length + 1), 0, wrapper); added.push(value); }
    }
    attach(parent, order); const after = children(parent), parentId = f.id(parent);
    assert(before.every(value => f.tree.nodeIdMap.has(value)));
    const expected = removed.map(value => ({ name: 'childNodeRemoved', parentNodeId: parentId, nodeId: f.id(value) }));
    for (const value of added) {
      const at = after.indexOf(value), previousNodeId = at ? f.id(after[at - 1]) : 0;
      expected.push({ name: 'childNodeInserted', parentNodeId: parentId, previousNodeId,
        node: { nodeId: f.id(value), parentId, name: value.name } });
    }
    f.changed(parent, added, removed); assert.deepEqual(await f.flush(), expected, `turn ${turn}`);
  }
  assert.equal(f.fallback(), 0);
});
