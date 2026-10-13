// Renderer validation for the public list API. The Node counterpart lives in
// solid-list.mjs and keeps its own hashed artifacts; this file only drives the
// declared-list page inside the WeChat simulator.
import { definePage, createList, createSignal } from '../../src/index.ts';
import { coupons } from '../shared/workloads.mjs';

const fields = ['id', 'type', 'city', 'limit', 'amount', 'valid', 'date'];

export function registerPage() {
  definePage(() => {
    const listData = createList([], { key: 'id', fields });
    const listData2 = createList([], { key: 'id', fields });
    const [show2, setShow2] = createSignal(false);
    return {
      lists: { listData, listData2 },
      data: { show2 },
      methods: {
        resetBenchmark(value) {
          listData.replace(value.listData);
          listData2.replace(value.listData2);
          setShow2(value.show2);
        },
        applyBenchmark(operation) {
          switch (operation.type) {
            case 'one': {
              const row = listData.rows()[0];
              if (row) listData.update(row.id, item => ({ amount: item.amount + 1 }));
              return;
            }
            case 'all':
              for (const row of listData.rows()) listData.update(row.id, item => ({ amount: item.amount + 1 }));
              return;
            case 'append':
              listData.append(...coupons(operation.count, false, listData.rows().length));
              return;
            case 'delete': {
              const row = listData.rows()[0];
              if (row) listData.remove(row.id);
              return;
            }
            case 'clear':
              listData.replace([]);
              return;
            case 'tab':
              setShow2(value => !value);
              return;
            case 'noop':
              return;
            default:
              throw new Error(`Unknown operation: ${operation.type}`);
          }
        },
      },
    };
  }, { onError(error) { throw error; } });
}
