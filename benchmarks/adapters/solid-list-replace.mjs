// Dense strategy B through the public list API: build the next array and replace() the table.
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
        listData.replace(rows.map((row, index) => index < count ? { ...row, amount: row.amount + 1 } : row));
      },
    } };
  }, { onError(error) { throw error; } });
}
