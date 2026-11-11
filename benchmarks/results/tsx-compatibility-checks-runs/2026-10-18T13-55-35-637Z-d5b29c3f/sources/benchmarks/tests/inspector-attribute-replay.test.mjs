import assert from 'node:assert/strict';
import test from 'node:test';
import { createInspectorAttributeReplay } from '../shared/inspector-attribute-replay.mjs';

const seed = (extra = {}) => ({ sequence: 0, generation: 0, type: 'nodeSeed', nodeId: 7,
  identity: 1, cacheable: true, attributes: ['id', 'a'], ...extra });
const attribute = (extra = {}) => ({ sequence: 1, generation: 0, type: 'attributeModified', nodeId: 7,
  identity: 1, name: 'id', value: 'a', known: true, present: true, previous: 'a',
  classification: 'unchanged', suppressed: true, ...extra });
const unknown = extra => attribute({ known: false, present: false, previous: null, classification: 'unknown', suppressed: false, ...extra });
const replay = () => createInspectorAttributeReplay({ version: 2, filter: true });

test('archived invalidations revoke trust without trusting a recorded previous value', () => {
  const audit = replay();
  audit.replay([seed(), attribute(), { type: 'cacheReset', sequence: 2, generation: 1, reason: 'sdk-reset' },
    unknown({ sequence: 3, generation: 1, value: 'b' })]);
  assert.equal(audit.state().omitted, 1); assert.equal(audit.state().resets, 1);
  assert.throws(() => audit.replay([attribute({ sequence: 4, generation: 1 })]));
});

test('forged suppression, identity reuse and alias IDs are rejected independently', () => {
  for (const event of [attribute({ value: 'b' }), attribute({ identity: 2 }), attribute({ previous: 'forged' }), attribute({ nodeId: 8 })])
    assert.throws(() => replay().replay([seed(), event]));
  assert.throws(() => replay().replay([seed(), seed({ nodeId: 8 }), attribute()]));
});

test('subtree forgetting requires the matching owner and unknown events are forwarded', () => {
  const audit = replay();
  audit.replay([seed(), { type: 'cacheForget', sequence: 1, generation: 0, nodeId: 7, identity: 1 }, unknown({ sequence: 2 })]);
  assert.equal(audit.state().forgotten, 1);
  assert.throws(() => replay().replay([seed(), { type: 'cacheForget', sequence: 1, generation: 0, nodeId: 7, identity: 2 }]));
});

test('virtual or malformed seeds never establish cache trust', () => {
  for (const initial of [seed({ identity: null, cacheable: false }), seed({ cacheable: false, attributes: ['id'] })]) {
    const audit = replay();
    audit.replay([initial, unknown({ identity: initial.identity })]);
    assert.equal(audit.state().omitted, 0);
    assert.throws(() => replay().replay([initial, attribute({ identity: initial.identity })]));
  }
});

test('late document seed skips must carry the actual current generation and reason', () => {
  const reset = { type: 'cacheReset', sequence: 0, generation: 1, reason: 'get-document' };
  replay().replay([reset, { type: 'documentSeedSkipped', sequence: 0, generation: 1, requestedGeneration: 1, reason: 'mutation-during-read' }]);
  assert.throws(() => replay().replay([reset, { type: 'documentSeedSkipped', sequence: 0, generation: 1, requestedGeneration: 1, reason: 'generation-changed' }]));
  assert.throws(() => replay().replay([{ ...reset, generation: 2 }]));
});

test('attribute names including __proto__ have ordinary counters and version one archives still replay', () => {
  const audit = replay(), name = '__proto__';
  const result = audit.replay([seed({ attributes: [name, 'a'] }), attribute({ name })]);
  assert.equal(result.byName[name].unchanged, 1);
  const old = createInspectorAttributeReplay({ filter: true });
  old.replay([seed(), attribute()]); assert.equal(old.state().omitted, 1);
});
