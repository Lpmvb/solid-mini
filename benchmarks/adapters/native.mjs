import { mutate } from '../shared/workloads.mjs';
export function registerPage() {
  Page({ data: { listData: [], listData2: [], show2: false },
    resetBenchmark(value) { this.setData(value); },
    applyBenchmark(operation) {
      const key = mutate(this.data, operation);
      if (key) this.setData({ [key]: this.data[key] });
    },
  });
}
export function registerComponent() {
  Component({ properties: { info: Object }, data: { selected: false }, methods: {
    toggleSelect() { if (this.properties.info.valid) this.setData({ selected: !this.data.selected }); },
  } });
}
