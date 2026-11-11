import { createRoot, createStore, onSettled, runWithOwner } from '@solidjs/signals';
import { createRecordProjection } from '../experimental/record-projection.mjs';
import { mutate } from '../shared/workloads.mjs';
const schema = ['id', 'type', 'city', 'limit', 'amount', 'valid', 'date'];

export function registerPage() {
  let active; let state; let setState; let disposeModel; let projection; let generation = 0;
  Page({ data: { listData: [], listData2: [], show2: false },
    onLoad() {
      active = true;
      runWithOwner(null, () => createRoot(dispose => {
        disposeModel = dispose;
        [state, setState] = createStore({ listData: [], listData2: [], show2: false });
      }));
    },
    resetBenchmark(value) {
      projection?.dispose(); projection = undefined;
      const current = ++generation;
      setState(draft => { Object.assign(draft, value); });
      // Fixture installation is outside measured updates. Fixed lists only;
      // append/delete/reorder require a structural projection not implemented here.
      runWithOwner(null, () => onSettled(() => {
        if (!active || current !== generation) return;
        this.setData(value, () => {
          if (!active || current !== generation) return;
          projection = createRecordProjection(this, { listData: state.listData, listData2: state.listData2 },
            { show2: () => state.show2 }, schema);
        });
      }));
    },
    applyBenchmark(operation) {
      if (!active) return;
      if (!['one', 'all', 'tab'].includes(operation.type)) throw new Error('Fixed-shape experimental projection only');
      setState(draft => { mutate(draft, operation); });
    },
    projectionStats() { return projection?.stats(); },
    onUnload() { active = false; generation++; projection?.dispose(); disposeModel?.(); },
  });
}
