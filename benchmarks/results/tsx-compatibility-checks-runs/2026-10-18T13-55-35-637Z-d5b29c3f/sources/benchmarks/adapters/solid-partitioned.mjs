import { createRoot, createStore, createSignal, runWithOwner } from '@solidjs/signals';
import { createRecordProjection } from '../experimental/record-projection.mjs';
const schema = ['id', 'type', 'city', 'limit', 'amount', 'valid', 'date'];

// Same fixed-schema projection, with independent row stores rather than a
// page-sized store tree. Explicit row setters, not a generic mutable array.
function createModel(host) {
  let active = true; let disposeModel; let projection; let generation = 0;
  let lists; let writers; let show2; let setShow2;
  return {
    resetBenchmark(value) {
      projection?.dispose(); disposeModel?.();
      const current = ++generation;
      runWithOwner(null, () => createRoot(dispose => {
        disposeModel = dispose; lists = {}; writers = {};
        for (const name of ['listData', 'listData2']) {
          const stores = value[name].map(row => createStore(row));
          lists[name] = stores.map(([row]) => row); writers[name] = stores.map(([, write]) => write);
        }
        [show2, setShow2] = createSignal(value.show2);
      }));
      host.setData(value, () => {
        if (!active || current !== generation) return;
        projection = createRecordProjection(host, lists, { show2 }, schema);
      });
    },
    applyBenchmark(operation) {
      if (!active) return;
      if (operation.type === 'one') writers.listData[0]?.(draft => { draft.amount++; });
      else if (operation.type === 'all') for (const write of writers.listData) write(draft => { draft.amount++; });
      else if (operation.type === 'tab') setShow2(value => !value);
      else throw new Error('Fixed-size partitioned row model only');
    },
    projectionStats() { return projection?.stats(); },
    onUnload() { active = false; generation++; projection?.dispose(); disposeModel?.(); },
  };
}
export function registerPage() {
  const models = new WeakMap();
  Page({ data: { listData: [], listData2: [], show2: false },
    onLoad() { models.set(this, createModel(this)); },
    resetBenchmark(value) { models.get(this).resetBenchmark(value); },
    applyBenchmark(operation) { models.get(this).applyBenchmark(operation); },
    projectionStats() { return models.get(this).projectionStats(); },
    onUnload() { models.get(this)?.onUnload(); models.delete(this); },
  });
}
