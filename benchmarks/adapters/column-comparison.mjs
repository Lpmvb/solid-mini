import { definePage, createList, bindList, createSignal } from '../../src/index.ts';
import { createColumnList } from '../experimental/column-list.mjs';

const metadata = ['type', 'city', 'limit', 'valid', 'date'];
const schema = { key: 'id', fields: [...metadata, 'amount'] };

// All arms accept the same business operation; column arms own the split view.
export function registerPage(arm) {
  if (!['public-loop', 'public-whole', 'column-sparse', 'column-columns', 'column-whole'].includes(arm)) {
    throw new TypeError('Unknown column comparison arm');
  }
  if (arm.startsWith('column-')) {
    const models = new WeakMap();
    Page({
      data: {},
      onLoad() { models.set(this, {}); },
      resetBenchmark(rows) {
        const state = models.get(this);
        if (!state) return;
        state.list?.dispose();
        state.keys = rows.map(row => row.id);
        state.list = createColumnList(this, { rows, key: 'id', columns: ['amount'], metadata },
          { strategy: arm.slice('column-'.length) });
      },
      applyBenchmark(operation) {
        const state = models.get(this);
        if (!state?.list) return;
        const list = state.list;
        switch (operation.type) {
          case 'hot':
          case 'metadata': {
            const field = operation.type === 'hot' ? 'amount' : 'city';
            list.batch(state.keys.slice(0, operation.count).map(key => ({
              key, patch: row => ({ [field]: field === 'amount' ? row.amount + 1 : row.city + '!' }),
            })));
            break;
          }
          case 'append':
            list.append(...operation.rows);
            state.keys.push(...operation.rows.map(row => row.id));
            break;
          case 'remove': list.remove(state.keys.shift()); break;
          case 'clear': list.clear(); state.keys = []; break;
          case 'move':
            if (state.keys.length) {
              list.move(state.keys[0], state.keys.length - 1);
              state.keys.push(state.keys.shift());
            }
            break;
          default: throw new Error(`Unknown operation ${operation.type}`);
        }
      },
      tapBenchmark(key) {
        const state = models.get(this);
        if (!state?.list || !state.keys.includes(key)) return false;
        state.list.update(key, row => ({ amount: row.amount >= 20 ? 19 : 20 }));
        return true;
      },
      projectionStats() { return models.get(this)?.list.stats(); },
      onUnload() {
        models.get(this)?.list?.dispose();
        models.delete(this);
      },
    });
    return;
  }
  definePage(() => {
    const list = arm === 'public-loop' ? createList([], schema) : undefined;
    const [read, setRows] = createSignal([]);
    let current = [], keys = [];
    return {
      lists: { listData: list ?? bindList(read, schema) },
      methods: {
        tapBenchmark(key) {
          if (!keys.includes(key)) return false;
          if (list) list.update(key, row => ({ amount: row.amount >= 20 ? 19 : 20 }));
          else {
            current = current.map(row => row.id === key
              ? { ...row, amount: row.amount >= 20 ? 19 : 20 } : row);
            setRows(current);
          }
          return true;
        },
        resetBenchmark(rows) {
          keys = rows.map(row => row.id);
          if (list) list.replace(rows);
          else {
            current = rows.map(row => ({ ...row }));
            setRows(current);
          }
        },
        applyBenchmark(operation) {
          if (list) {
            switch (operation.type) {
              case 'hot':
              case 'metadata': {
                const field = operation.type === 'hot' ? 'amount' : 'city';
                for (const key of keys.slice(0, operation.count)) {
                  list.update(key, row => ({ [field]: field === 'amount' ? row.amount + 1 : row.city + '!' }));
                }
                return;
              }
              case 'append':
                list.append(...operation.rows);
                keys.push(...operation.rows.map(row => row.id));
                return;
              case 'remove': list.remove(keys.shift()); return;
              case 'clear': list.replace([]); keys = []; return;
              case 'move': {
                const rows = [...list.rows()];
                if (!rows.length) return;
                rows.push(rows.shift());
                list.replace(rows);
                keys.push(keys.shift());
                return;
              }
              default: throw new Error(`Unknown operation ${operation.type}`);
            }
          }
          switch (operation.type) {
            case 'hot':
            case 'metadata': {
              const field = operation.type === 'hot' ? 'amount' : 'city';
              current = current.map((row, index) => index < operation.count
                ? { ...row, [field]: field === 'amount' ? row.amount + 1 : row.city + '!' } : row);
              break;
            }
            case 'append': current = [...current, ...operation.rows]; break;
            case 'remove': current = current.slice(1); break;
            case 'clear': current = []; break;
            case 'move': if (current.length) current = [...current.slice(1), current[0]]; break;
            default: throw new Error(`Unknown operation ${operation.type}`);
          }
          setRows(current);
        },
      },
    };
  }, { onError(error) { throw error; } });
}
