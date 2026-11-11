import assert from 'node:assert/strict';
import { coupons } from './workloads.mjs';

// The public arm keeps one row object per record; split arms read the amount
// column by row index. Both templates expose the same class and summary ids.
export const columnArms = [
  { name: 'public-loop', split: false, template: 'columns-rows.wxml' },
  { name: 'column-sparse', split: true, template: 'columns-split.wxml' },
  { name: 'column-columns', split: true, template: 'columns-split.wxml' },
  { name: 'column-whole', split: true, template: 'columns-split.wxml' },
];

const sizes = [100, 1000];
export const columnCases = sizes.flatMap(n => [
  ...[1, n / 10, n / 2, n].map(count => ({ id: `n${n}-hot-${count}`, n, type: 'hot', count })),
  ...[1, n].map(count => ({ id: `n${n}-metadata-${count}`, n, type: 'metadata', count })),
  ...['append', 'remove', 'move', 'clear'].map(type => ({ id: `n${n}-${type}`, n, type })),
]);

export const columnFixture = n => coupons(n);

export function columnOperation({ type, count, n }) {
  if (type === 'append') return { type, rows: coupons(10, false, n) };
  if (type === 'hot' || type === 'metadata') return { type, count };
  if (['remove', 'move', 'clear'].includes(type)) return { type };
  throw new TypeError(`Unknown column operation ${type}`);
}

/** Apply the documented business operation to a flat row model. */
export function applyColumnOperation(rows, operation) {
  switch (operation.type) {
    case 'hot': for (let i = 0; i < operation.count; i++) rows[i].amount++; break;
    case 'metadata': for (let i = 0; i < operation.count; i++) rows[i].city += '!'; break;
    case 'append': rows.push(...structuredClone(operation.rows)); break;
    case 'remove': rows.shift(); break;
    case 'clear': rows.length = 0; break;
    case 'move': if (rows.length) rows.push(rows.shift()); break;
    default: throw new TypeError(`Unknown column operation ${operation.type}`);
  }
  return rows;
}

/** Expected patch key shape of this arm for a non-structural operation. */
export function columnPatchShape(arm, scenario) {
  const structural = !['hot', 'metadata'].includes(scenario.type);
  if (structural) return arm.split ? ['listData', 'listDataAmount'] : ['listData'];
  // The whole arm resends both parts for every operation it is asked to perform.
  if (arm.name === 'column-whole') return ['listData', 'listDataAmount'];
  if (!arm.split) return scenario.type === 'hot'
    ? Array.from({ length: scenario.count }, (_, i) => `listData[${i}].amount`)
    : Array.from({ length: scenario.count }, (_, i) => `listData[${i}].city`);
  const metadata = Array.from({ length: scenario.count }, (_, i) => `listData[${i}].city`);
  if (arm.name === 'column-columns' && scenario.type === 'hot') return ['listDataAmount'];
  if (scenario.type === 'hot') return Array.from({ length: scenario.count }, (_, i) => `listDataAmount[${i}]`);
  return metadata;
}

export function checkPatchShape(arm, scenario, patches) {
  const expected = columnPatchShape(arm, scenario).sort();
  assert.equal(patches.length, 1, 'One native submission per operation');
  const keys = Object.keys(JSON.parse(patches[0])).sort();
  assert.deepEqual(keys, expected, `${arm.name}/${scenario.id} patch keys`);
}
