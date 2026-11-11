// Dense strategy A through the public list API: one update() call per changed row.
import { definePage, createList } from '../../src/index.ts';
const schema = { key: 'id', fields: ['type', 'city', 'limit', 'amount', 'valid', 'date'] };
export function registerPage() {
  definePage(() => {
    const listData = createList([], schema);
    return { lists: { listData }, methods: {
      resetBenchmark(value) { listData.replace(value.listData); },
      applyBenchmark(operation) {
        if (operation.type !== 'dense') throw new Error(`Unknown operation: ${operation.type}`);
        const rows = listData.rows();
        const count = Math.min(operation.count, rows.length);
        for (let i = 0; i < count; i++) listData.update(rows[i].id, row => ({ amount: row.amount + 1 }));
      },
    } };
  }, { onError(error) { throw error; } });
}
