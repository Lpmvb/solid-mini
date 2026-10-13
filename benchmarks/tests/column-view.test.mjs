import test from 'node:test';
import assert from 'node:assert/strict';
import { applyColumnPatch, canonicalColumnView } from '../shared/column-view.mjs';

test('replay reconstructs hot and metadata changes across structural replacement', () => {
  const view = {};
  applyColumnPatch(view, { listData: [{ id: 7, city: 'a' }], listDataAmount: [3] });
  applyColumnPatch(view, { 'listData[0].city': 'b', 'listDataAmount[0]': 4 });
  assert.deepEqual(canonicalColumnView(view, true), [{ id: 7, city: 'b', amount: 4 }]);
  applyColumnPatch(view, { listData: [], listDataAmount: [] });
  assert.deepEqual(canonicalColumnView(view, true), []);
});

test('replay rejects wrong paths, missing slots and inconsistent split views', () => {
  const view = { listData: [{ id: 1 }], listDataAmount: [1] };
  for (const path of ['other[0]', 'listDataAmount[1]', 'listDataAmount[0].amount',
    'listData[0]', 'listData[0].constructor', 'listDataAmount[01]']) {
    assert.throws(() => applyColumnPatch(structuredClone(view), { [path]: 9 }));
  }
  assert.throws(() => canonicalColumnView({ ...view, listDataAmount: [] }, true), /length/);
  assert.throws(() => canonicalColumnView({ listData: [{ id: 1, amount: 9 }], listDataAmount: [1] }, true), /duplicated/);
  assert.throws(() => canonicalColumnView({ listData: [{ id: 1 }, { id: 1 }], listDataAmount: [1, 2] }, true), /Duplicate/);
});
