import { coupons } from './workloads.mjs';

export const densityArms = [
  { name: 'public-loop', adapter: 'solid-list-loop' },
  { name: 'public-whole', adapter: 'solid-list-whole' },
  { name: 'batch-sparse', adapter: 'solid-batch-list', strategy: 'sparse' },
  { name: 'batch-whole', adapter: 'solid-batch-list', strategy: 'whole' },
];
export const densityCases = [100, 1000].flatMap(n =>
  [0, 128].flatMap(padding => [1, n / 10, n / 2, n].map(count => ({
    id: `n${n}-k${count}-pad${padding}`, n, count, padding,
  }))));
export function densityFixture({ n, padding }) {
  return coupons(n).map(row => ({ ...row, city: row.city + '\u57ce'.repeat(padding) }));
}
export function applyDensityPatch(rows, patch) {
  for (const [path, value] of Object.entries(patch)) {
    if (path === 'listData') { rows = value; continue; }
    const match = /^listData\[(\d+)\]\.(id|type|city|limit|amount|valid|date)$/.exec(path);
    if (!match || !rows[Number(match[1])]) throw new TypeError(`Invalid density patch ${path}`);
    rows[Number(match[1])][match[2]] = value;
  }
  return rows;
}
