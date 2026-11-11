import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { installInspectorAttributeCache } from '../inspector-attribute-cache.mjs';

function fixture(extra = {}) {
  const nodes = new Map(), messages = [], events = [];
  for (let id = 1; id <= 10; id++) nodes.set(id, {});
  const tree = { mode: 'shadow-skip-virtual', getMode() { return this.mode; },
    getNodeById: id => nodes.get(id), emitCDPMessage(...args) { messages.push(args); return 17; },
    async getDocument() { return { nodeId: 1, attributes: ['id', 'a'] }; }, _reset() {}, ...extra };
  const originals = Object.fromEntries(['emitCDPMessage', 'getDocument', '_reset'].map(name => [name, Object.getOwnPropertyDescriptor(tree, name)]));
  const cache = installInspectorAttributeCache(tree, { filter: true, onEvent: event => events.push(event) });
  const attribute = (nodeId = 1, value = 'a') => tree.emitCDPMessage('attributeModified', { nodeId, name: 'id', value });
  return { nodes, tree, messages, events, originals, cache, attribute };
}

test('numeric ID reuse and alias IDs cannot borrow another node cache', () => {
  const { nodes, tree, cache, attribute, messages } = fixture();
  cache.seed({ nodeId: 1, attributes: ['id', 'a'] }); attribute();
  nodes.set(1, {}); assert.equal(attribute(), 17);
  cache.seed({ nodeId: 1, attributes: ['id', 'a'] }); attribute();
  nodes.set(2, nodes.get(1)); cache.seed({ nodeId: 2, attributes: ['id', 'a'] });
  assert.equal(attribute(), 17); tree.emitCDPMessage('attributeModified', { nodeId: 2, name: 'id', value: 'a' });
  assert.equal(messages.length, 2); assert.equal(cache.restore().restored, true);
});

test('subtree removal forgets cached descendants and insertion re-establishes actual payload state', () => {
  const { cache, tree, attribute, messages } = fixture();
  cache.seed({ nodeId: 1, children: [{ nodeId: 2, attributes: ['id', 'a'], children: [{ nodeId: 3, attributes: ['id', 'a'] }] }] });
  attribute(3); tree.emitCDPMessage('childNodeRemoved', { parentNodeId: 1, nodeId: 2 }); attribute(3);
  assert.equal(cache.state().knownUpperBound, 1);
  tree.emitCDPMessage('childNodeInserted', { parentNodeId: 1, node: { nodeId: 2, attributes: ['id', 'a'],
    children: [{ nodeId: 3, attributes: ['id', 'a'] }] } });
  attribute(3); tree.emitCDPMessage('childNodeRemoved', { parentNodeId: 1, nodeId: 2 });
  assert.equal(cache.state().knownUpperBound, 1);
  assert.equal(messages.filter(([name]) => name === 'attributeModified').length, 1);
  assert.equal(cache.state().forgotten, 4); cache.restore();
});

test('mapping removal before CDP notification still invalidates the captured subtree', () => {
  const { nodes, tree, cache, attribute, messages } = fixture();
  cache.seed({ nodeId: 1, children: [{ nodeId: 2, attributes: ['id', 'a'],
    children: [{ nodeId: 3, attributes: ['id', 'a'] }] }] });
  const child = nodes.get(2), descendant = nodes.get(3);
  nodes.delete(2); nodes.delete(3);
  tree.emitCDPMessage('childNodeRemoved', { parentNodeId: 1, nodeId: 2 });
  assert.equal(cache.state().knownUpperBound, 1);
  nodes.set(2, child); nodes.set(3, descendant); attribute(3);
  assert.equal(messages.filter(([name]) => name === 'attributeModified').length, 1);
  cache.restore();
});

test('a numeric ID returning to an older object cannot restore stale attribute trust', () => {
  const { nodes, cache, attribute, messages } = fixture();
  const original = nodes.get(1);
  cache.seed({ nodeId: 1, attributes: ['id', 'a'] });
  nodes.set(1, {}); attribute(1, 'b'); nodes.set(1, original); attribute(1, 'a');
  assert.equal(messages.length, 2); assert.equal(cache.state().knownUpperBound, 0);
  cache.restore();
});

test('partial child refresh, invalid attributes and missing native nodes always fall back safely', () => {
  const { cache, tree, attribute, messages, nodes } = fixture();
  cache.seed({ nodeId: 1, children: [{ nodeId: 2, attributes: ['id', 'a'] }] });
  tree.emitCDPMessage('setChildNodes', { parentId: 1, nodes: [{ nodeId: 3, attributes: ['id', 'a'] }] });
  attribute(2); attribute(3); cache.seed({ nodeId: 3, attributes: ['id'] }); attribute(3);
  nodes.delete(2); cache.seed({ nodeId: 2, attributes: ['id', 'a'] }); attribute(2);
  assert.equal(messages.filter(([name]) => name === 'attributeModified').length, 3); cache.restore();
});

test('document changes, SDK resets and mode changes invalidate the cache', async () => {
  const { cache, tree, attribute, messages, originals } = fixture();
  await tree.getDocument(); attribute();
  tree.emitCDPMessage('documentUpdated', {}); attribute();
  await tree.getDocument(); tree._reset(); attribute();
  await tree.getDocument(); tree.mode = 'composed'; attribute();
  assert.equal(messages.filter(([name]) => name === 'attributeModified').length, 3);
  assert.equal(cache.restore().knownUpperBound, 0);
  for (const [name, descriptor] of Object.entries(originals)) assert.deepEqual(Object.getOwnPropertyDescriptor(tree, name), descriptor);
});

test('late document reads cannot repopulate a newer generation or overwrite intervening mutations', async () => {
  const pending = [], { cache, tree, attribute, events, messages } = fixture({ getDocument() { return new Promise(resolve => pending.push(resolve)); } });
  const first = tree.getDocument(), second = tree.getDocument();
  assert.throws(() => cache.restore(), /unsettled/);
  pending[0]({ nodeId: 1, attributes: ['id', 'a'] }); await first;
  assert.equal(cache.state().knownUpperBound, 0);
  attribute(1, 'b'); pending[1]({ nodeId: 1, attributes: ['id', 'a'] }); await second;
  assert.equal(cache.state().knownUpperBound, 0); attribute();
  assert.equal(events.filter(event => event.type === 'documentSeedSkipped').length, 2);
  assert.equal(messages.length, 2); cache.restore();
});

test('failed document reads preserve rejection and methods with unclaimable descriptors stay untouched', async () => {
  const error = Error('read failed'), { tree, cache } = fixture({ async getDocument() { throw error; } });
  await assert.rejects(tree.getDocument(), value => value === error);
  assert.equal(cache.state().pendingDocuments, 0); cache.restore();
  Object.defineProperty(tree, '_reset', { configurable: false });
  const original = tree.emitCDPMessage;
  assert.throws(() => installInspectorAttributeCache(tree), /descriptors/);
  assert.equal(tree.emitCDPMessage, original);
});

test('an active cache does not retain a node after the SDK releases its mapping', () => {
  const output = execFileSync(process.execPath, ['--expose-gc', '--input-type=module', '-e', `
    import { installInspectorAttributeCache } from ${JSON.stringify(new URL('../inspector-attribute-cache.mjs', import.meta.url).href)};
    const nodes = new Map(), tree = { getMode: () => 'shadow-skip-virtual',
      getNodeById: id => nodes.get(id), emitCDPMessage() {}, getDocument() {}, _reset() {} };
    const cache = installInspectorAttributeCache(tree, { filter: true });
    let node = {}; nodes.set(1, node); const weak = new WeakRef(node);
    cache.seed({ nodeId: 1, attributes: ['id', 'a'] }); node = null; nodes.clear();
    let collected = false;
    for (let i = 0; i < 30; i++) {
      await new Promise(resolve => setImmediate(resolve)); globalThis.gc();
      if (!weak.deref()) { collected = true; break; }
    }
    if (!collected || !cache.state().active || !cache.state().owned) process.exitCode = 1;
    console.log(JSON.stringify({ collected, active: cache.state().active, restored: cache.restore().restored }));
  `], { encoding: 'utf8', timeout: 10000 });
  assert.deepEqual(JSON.parse(output), { collected: true, active: true, restored: true });
});

test('a partially failed listener dispatch revokes trust before any later suppression', () => {
  const error = Error('listener failed'), received = []; let fail = true;
  const { tree, cache, events } = fixture({ emitCDPMessage(name, value) {
    if (fail) { fail = false; throw error; } received.push({ name, value });
  } });
  cache.seed({ nodeId: 1, attributes: ['id', 'a'] });
  assert.throws(() => tree.emitCDPMessage('attributeModified', { nodeId: 1, name: 'id', value: 'b' }), value => value === error);
  assert.equal(cache.state().knownUpperBound, 0);
  tree.emitCDPMessage('attributeModified', { nodeId: 1, name: 'id', value: 'b' });
  assert.equal(received.length, 1);
  assert.equal(events.at(-1).classification, 'unknown');
  assert(events.some(event => event.type === 'cacheReset' && event.reason === 'dispatch-failed'));
  cache.restore();
});
