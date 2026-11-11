import { bindList, createList, createSignal, definePage } from '../../src/index.ts';
import { coupons } from '../shared/workloads.mjs';

const schema = { key: 'id', fields: ['type', 'city', 'limit', 'amount', 'valid', 'date'] };
export function registerStartupPage(arm, defaultRows) {
  definePage(query => {
    const rows = coupons(Number(query.rows ?? defaultRows));
    if (arm === 'createList') return { lists: { listData: createList(rows, schema) } };
    const [read] = createSignal(rows);
    if (arm === 'bindList') return { lists: { listData: bindList(read, schema) } };
    if (arm === 'data') return { data: { listData: read } };
    throw new Error(`Unknown startup arm: ${arm}`);
  }, { onError(error) { throw error; } });
}
