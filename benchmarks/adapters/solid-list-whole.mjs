// Dense strategy C: a genuine whole-table patch through bindList and fresh row objects.
// Any row-identity change makes the binding fall back to sending the entire list.
import { definePage, createSignal, bindList } from '../../src/index.ts';
import { coupons } from '../shared/workloads.mjs';
const schema = { key: 'id', fields: ['type', 'city', 'limit', 'amount', 'valid', 'date'] };
export function registerPage() {
  definePage(() => {
    const [rows, setRows] = createSignal([]);
    let current = [];
    return { lists: { listData: bindList(rows, schema) }, methods: {
      resetBenchmark(value) { current = coupons(value.listData.length); setRows(current); },
      applyBenchmark(operation) {
        if (operation.type !== 'dense') throw new Error(`Unknown operation: ${operation.type}`);
        const count = Math.min(operation.count, current.length);
        // Fresh objects only for changed rows; unchanged rows keep their identity.
        current = current.map((row, index) => index < count ? { ...row, amount: row.amount + 1 } : row);
        setRows(current);
      },
    } };
  }, { onError(error) { throw error; } });
}
