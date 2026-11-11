import assert from 'node:assert/strict';
import test from 'node:test';
import { installInspectorAttributeProbe } from '../inspector-attribute-probe.mjs';

function inspector(emitCDPMessage) {
  const nodes = new Map([1, 2, 9, 99].map(id => [id, {}]));
  return { emitCDPMessage, getNodeById: id => nodes.get(id), getMode: () => 'shadow-skip-virtual',
    async getDocument() { return { nodeId: 1 }; }, _reset() {} };
}

test('attribute probe forwards messages and distinguishes unchanged, changed and unknown payloads', () => {
  const received = [], tree = inspector(function(...args) { received.push(args); return this; });
  const descriptor = Object.getOwnPropertyDescriptor(tree, 'emitCDPMessage');
  const probe = installInspectorAttributeProbe(tree);
  probe.seed({ nodeId: 1, children: [{ nodeId: 2, attributes: ['data-id', 'a'] }] });
  const callback = probe.wrap(function(node, name) {
    assert.equal(this, tree);
    return this.emitCDPMessage('attributeModified', { nodeId: node, name, value: 'a' });
  });
  assert.equal(callback.call(tree, 2, 'data-id'), tree);
  tree.emitCDPMessage('attributeModified', { nodeId: 2, name: 'data-id', value: 'b' });
  tree.emitCDPMessage('attributeRemoved', { nodeId: 2, name: 'data-id' });
  tree.emitCDPMessage('attributeRemoved', { nodeId: 2, name: 'data-id' });
  tree.emitCDPMessage('attributeModified', { nodeId: 99, name: 'class', value: 'x' });
  tree.emitCDPMessage('attributeModified', { nodeId: 99, name: 'class', value: 'x' });
  tree.emitCDPMessage('childNodeInserted', { node: { nodeId: 99, attributes: ['class', 'x'] } });
  tree.emitCDPMessage('attributeModified', { nodeId: 99, name: 'class', value: 'x' });
  assert.equal(received.length, 8);
  assert.deepEqual(probe.takeEvents().filter(event => event.type !== 'nodeSeed').map(event => event.classification),
    ['unchanged', 'changed', 'changed', 'unchanged', 'unknown', 'unknown', 'unchanged']);
  assert.equal(probe.state().callbacks.calls, 1);
  assert.equal(probe.state().emissions.attributes, 7);
  assert.equal(probe.restore().restored, true);
  assert.deepEqual(Object.getOwnPropertyDescriptor(tree, 'emitCDPMessage'), descriptor);
});

test('explicit filtering forwards changes and unknown nodes while retaining independent seed/event replay data', () => {
  const received = [], tree = inspector(function(...args) { received.push(args); });
  const probe = installInspectorAttributeProbe(tree, true);
  probe.seed({ nodeId: 1, attributes: ['__proto__', 'safe', 'data-value', '1'] });
  tree.emitCDPMessage('attributeModified', { nodeId: 1, name: 'data-value', value: '1' });
  tree.emitCDPMessage('attributeModified', { nodeId: 1, name: 'data-value', value: '2' });
  tree.emitCDPMessage('attributeModified', { nodeId: 1, name: '__proto__', value: 'safe' });
  tree.emitCDPMessage('attributeModified', { nodeId: 9, name: 'id', value: 'a' });
  tree.emitCDPMessage('attributeModified', { nodeId: 9, name: 'id', value: 'a' });
  tree.emitCDPMessage('attributeRemoved', { nodeId: 1, name: 'data-value' });
  tree.emitCDPMessage('attributeRemoved', { nodeId: 1, name: 'data-value' });
  const events = probe.takeEvents();
  assert.equal(events[0].type, 'nodeSeed');
  assert.deepEqual(events.slice(1).map(event => event.suppressed), [true, false, true, false, false, false, true]);
  assert.equal(received.length, 4);
  assert.equal(probe.state().emissions.filtered, 3);
  assert.equal(probe.state().emissions.unknown, 2);
  assert.equal(probe.restore().restored, true);
});

test('attribute probe retains failed dispatches and refuses to overwrite another owner', () => {
  const error = Error('listener failure'), tree = inspector(() => { throw error; });
  const probe = installInspectorAttributeProbe(tree);
  assert.throws(() => probe.wrap(() => tree.emitCDPMessage('attributeModified',
    { nodeId: 2, name: 'id', value: 'x' }))(), value => value === error);
  assert.equal(probe.state().callbacks.calls, 1);
  assert.equal(probe.state().failures, 1);
  const events = probe.takeEvents();
  assert.equal(events.length, 2);
  assert.equal(events[0].type, 'attributeModified');
  assert.equal(events[1].type, 'cacheReset');
  assert.equal(events[1].reason, 'dispatch-failed');
  assert.throws(() => probe.restore(), /delivery/);
  tree.emitCDPMessage = () => {};
  assert.equal(probe.state().owned, false);
  assert.throws(() => probe.restore(), /ownership/);
});
