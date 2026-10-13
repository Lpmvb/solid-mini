// Explicit one-field native baseline. This is not a generic diff engine.
import { mutate } from '../shared/workloads.mjs';
export function registerPage() {
  Page({ data: { listData: [], listData2: [], show2: false },
    resetBenchmark(value) { this.setData(value); },
    applyBenchmark(operation) {
      if (operation.type !== 'one') throw new Error('Native path baseline supports only one-item edits');
      mutate(this.data, operation);
      if (this.data.listData[0]) this.setData({ 'listData[0].amount': this.data.listData[0].amount });
    },
  });
}
