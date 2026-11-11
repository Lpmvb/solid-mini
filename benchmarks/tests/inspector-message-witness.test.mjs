import assert from 'node:assert/strict';
import test from 'node:test';
import { installInspectorMessageWitness } from '../inspector-message-witness.mjs';

function fixture() {
  const parent = {}, a = {}, b = {}, listeners = [];
  let nextId = 10;
  const tree = { nodeIdMap: new Map([[parent, 1]]), treeViewer: {}, expanded: true,
    getMode: () => 'shadow-skip-virtual', isAlreadySent: () => true,
    isChildNodeAlreadySent() { return this.expanded; },
    addEventListener(fn) { listeners.push(fn); },
    removeEventListener(fn) { listeners.splice(listeners.indexOf(fn), 1); },
    emitCDPMessage(name, value) { listeners.forEach(fn => fn(name, value)); },
    async _getCDPNode(node) {
      if (!this.nodeIdMap.has(node)) this.nodeIdMap.set(node, nextId++);
      return { nodeId: this.nodeIdMap.get(node) };
    },
  };
  const witness = installInspectorMessageWitness(tree, () => [a, b]);
  return { tree, witness, parent, a, b, listeners };
}

test('message oracle preserves formatter identity and resolves new predecessor IDs at each call', async () => {
  const { tree, witness, parent, a, b, listeners } = fixture(), pending = [];
  witness.wrap(() => {
    for (const [node, previous] of [[a, null], [b, a]]) {
      const previousNodeId = previous ? tree.nodeIdMap.get(previous) : 0;
      pending.push(tree._getCDPNode(node, 1, 0).then(node =>
        tree.emitCDPMessage('childNodeInserted', { parentNodeId: 1, previousNodeId, node })));
    }
  })(parent, [a, b]);
  await Promise.all(pending);
  assert.deepEqual(witness.state(), { verified: 2, errors: 0, pending: 0, owned: true });
  assert.deepEqual(witness.takeEvents().map(event => event.expected.previousNodeId), [0, 10]);
  assert.equal(witness.takeEvents().length, 0);
  witness.wrap(() => tree.emitCDPMessage('childNodeRemoved', { parentNodeId: 1, nodeId: 10 }))(parent, [], [a]);
  tree.expanded = false;
  witness.wrap(() => tree.emitCDPMessage('childNodeCountUpdated', { nodeId: 1, childNodeCount: 2 }))(parent, [b]);
  assert.deepEqual(witness.restore(), { restored: true, verified: 4, errors: 0, pending: 0 });
  assert.equal(listeners.length, 0);
});

test('a corrupted predecessor is retained as a mismatch and prevents successful cleanup', async () => {
  const { tree, witness, parent, a } = fixture(); let pending;
  witness.wrap(() => {
    pending = tree._getCDPNode(a, 1, 0).then(node =>
      tree.emitCDPMessage('childNodeInserted', { parentNodeId: 1, previousNodeId: 999, node }));
  })(parent, [a]);
  await pending;
  assert.equal(witness.state().errors, 1);
  assert.equal(witness.takeEvents()[0].matches, false);
  assert.throws(() => witness.restore(), /validation failed/);
});

test('an undelivered message cannot be mistaken for a settled inspector', async () => {
  const { tree, witness, parent, a } = fixture(); let formatted;
  witness.wrap(() => { formatted = tree._getCDPNode(a, 1, 0); })(parent, [a]);
  const node = await formatted;
  assert.equal(witness.state().pending, 1);
  assert.throws(() => witness.restore(), /validation failed/);
  tree.emitCDPMessage('childNodeInserted', { parentNodeId: 1, previousNodeId: 0, node });
  assert.equal(witness.restore().verified, 1);
});
