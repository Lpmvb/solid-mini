import assert from 'node:assert/strict';
import test from 'node:test';
import { replayInspectorComponentIdentity } from '../inspector-component-identity.mjs';

const expected = [{ id: 10, amount: 7 }, { id: 11, amount: 9 }];
function fixture() {
  return {
    logical: [71, 72].map((nativeId, i) => ({ nativeId, backendId: nativeId, expectedId: expected[i].id, reverseMatches: true })),
    view: [71, 72].map((nativeId, i) => ({ nativeId, dataset: expected[i], reverseMatches: true, width: 390, height: 32 })),
    hosts: 2, uniqueNativeIds: 2,
  };
}
test('archived identity permits fresh mappings and empty hidden views', () => {
  assert.deepEqual(replayInspectorComponentIdentity(fixture(), expected), { hosts: 2, uniqueNativeIds: 2 });
  assert.deepEqual(replayInspectorComponentIdentity({ logical: [], view: [], hosts: 0, uniqueNativeIds: 0 }, []),
    { hosts: 0, uniqueNativeIds: 0 });
});
for (const [name, mutate] of [
  ['duplicate logical IDs', d => { d.logical[1].nativeId = 71; d.logical[1].backendId = 71; }],
  ['duplicate view IDs', d => { d.view[1].nativeId = 71; }],
  ['wrong business owner', d => { d.logical[0].expectedId = 11; }],
  ['missing logical owner', d => { d.view[0].nativeId = 99; }],
  ['logical reverse mapping', d => { d.logical[0].reverseMatches = false; }],
  ['view reverse mapping', d => { d.view[0].reverseMatches = false; }],
  ['wrong DOM order', d => { d.view.reverse(); }],
  ['missing host', d => { d.logical.pop(); }],
  ['false summary', d => { d.hosts = 0; }],
  ['invalid geometry', d => { d.view[0].width = Infinity; }],
]) test(`archived identity rejects ${name} despite matching summary`, () => {
  const data = fixture(); mutate(data);
  assert.throws(() => replayInspectorComponentIdentity(data, expected));
});
