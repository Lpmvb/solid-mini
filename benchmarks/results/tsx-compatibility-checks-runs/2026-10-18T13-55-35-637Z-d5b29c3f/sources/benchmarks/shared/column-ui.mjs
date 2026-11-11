import assert from 'node:assert/strict';
import { columnFixture } from './column-cases.mjs';
import { applyColumnPatch, canonicalColumnView } from './column-view.mjs';

export const uiFixture = n => columnFixture(n).map((row, i) => ({ ...row, amount: i % 2 ? 20 : 19 }));
export const columnClickCases = ['move', 'remove', 'append'];
export const columnUiCases = n => [
  { type: 'hot', count: 1 }, { type: 'hot', count: n },
  { type: 'metadata', count: 1 }, { type: 'metadata', count: n },
  ...[...new Set(columnClickCases), 'clear'].map(type => ({ type })),
];
export const initialColumnUiView = (rows, split) => split
  ? { listData: rows.map(({ amount, ...meta }) => structuredClone(meta)), listDataAmount: rows.map(row => row.amount) }
  : { listData: structuredClone(rows) };

export function checkColumnUi(snapshot, expected) {
  assert.deepEqual(snapshot.model, expected, 'Rendered model');
  assert.equal(snapshot.pending, 0);
  assert.equal(snapshot.summary?.dataset.count, expected.length);
  assert.equal(snapshot.rows.length, expected.length);
  for (let i = 0; i < expected.length; i++) {
    assert(snapshot.rows[i].width > 0 && snapshot.rows[i].height > 0, `Row ${i} layout`);
    assert.deepEqual(snapshot.rows[i].dataset, expected[i], `Row ${i} dataset`);
  }
  for (const [branch, predicate] of [['high', row => row.amount >= 20], ['low', row => row.amount < 20]]) {
    const rows = expected.filter(predicate);
    assert.equal(snapshot[branch].length, rows.length, `${branch} count`);
    for (let i = 0; i < rows.length; i++) {
      const node = snapshot[branch][i];
      assert.deepEqual(node.dataset, { id: rows[i].id, amount: rows[i].amount }, `${branch} ${i}`);
      assert(node.width > 0 && node.height > 0, `${branch} ${i} layout`);
    }
  }
}

export function checkColumnClick(arm, before, after, key) {
  const expected = structuredClone(before.model);
  const index = expected.findIndex(row => row.id === key);
  assert(index >= 0, 'Clicked key exists');
  const previous = expected[index].amount;
  expected[index].amount = previous >= 20 ? 19 : 20;
  checkColumnUi(after, expected);
  assert.equal(after.events.length, 1, 'Exactly one real tap');
  assert.equal(after.events[0].key, key, 'currentTarget key');
  assert.equal(after.events[0].type, 'tap');
  assert.equal(after.events[0].accepted, true);
  assert.deepEqual(after.events[0].dataset, before.model[index], 'Dataset before mutation');
  assert.equal(after.trace.calls, 1);
  assert.equal(after.trace.peak, 1);
  assert.equal(after.trace.pending, 0);
  assert.equal(after.trace.bytes, after.trace.patches.reduce((n, json) => n + Buffer.byteLength(json), 0));
  const replay = initialColumnUiView(before.model, arm.split);
  for (const json of after.trace.patches) applyColumnPatch(replay, JSON.parse(json));
  assert.deepEqual(canonicalColumnView(replay, arm.split), expected, 'Tap patch replay');
  const keys = Object.keys(JSON.parse(after.trace.patches[0])).sort();
  const shape = arm.name === 'column-whole' ? ['listData', 'listDataAmount']
    : arm.name === 'column-columns' ? ['listDataAmount']
    : arm.split ? [`listDataAmount[${index}]`] : [`listData[${index}].amount`];
  assert.deepEqual(keys, shape.sort(), 'Tap patch uses current key position');
  return { key, index, amountBefore: previous, amountAfter: expected[index].amount };
}
