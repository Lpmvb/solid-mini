import { definePage, createList, createSignal } from '../../src/index.ts';
import { coupons } from '../shared/workloads.mjs';
export { registerComponent } from './solid.mjs';
const schema = { key: 'id', fields: ['type', 'city', 'limit', 'amount', 'valid', 'date'] };

export function registerPage() {
  definePage(() => {
    const listData = createList([], schema);
    const listData2 = createList([], schema);
    const [show2, setShow2] = createSignal(false);
    let nextId = 0;
    return { lists: { listData, listData2 }, data: { show2 }, methods: {
      resetBenchmark(value) {
        listData.replace(value.listData); listData2.replace(value.listData2);
        nextId = value.listData.length; setShow2(value.show2);
      },
      applyBenchmark(operation) {
        if (operation.type === 'one') {
          const row = listData.rows()[0];
          if (row) listData.update(row.id, value => ({ amount: value.amount + 1 }));
        } else if (operation.type === 'all') {
          for (const row of listData.rows()) listData.update(row.id, value => ({ amount: value.amount + 1 }));
        } else if (operation.type === 'append') {
          listData.append(...coupons(operation.count, false, nextId)); nextId += operation.count;
        } else if (operation.type === 'delete') {
          const row = listData.rows()[0]; if (row) listData.remove(row.id);
        } else if (operation.type === 'clear') listData.replace([]);
        else if (operation.type === 'tab') setShow2(value => !value);
        else if (operation.type !== 'noop') throw new Error(`Unknown operation: ${operation.type}`);
      },
    } };
  }, { onError(error) { throw error; } });
}
