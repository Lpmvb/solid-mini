import { definePage, defineComponent, ref } from '@vue-mini/core';
import { mutate } from '../shared/workloads.mjs';
export function registerPage() {
  definePage(() => {
    const listData = ref([]); const listData2 = ref([]); const show2 = ref(false);
    const state = {};
    for (const [key, source] of Object.entries({ listData, listData2, show2 })) {
      Object.defineProperty(state, key, { get: () => source.value, set: value => { source.value = value; } });
    }
    return { listData, listData2, show2,
      resetBenchmark(value) { Object.assign(state, value); },
      applyBenchmark(operation) { mutate(state, operation); },
    };
  });
}
export function registerComponent() {
  defineComponent({ properties: { info: Object }, setup(props) {
    const selected = ref(false);
    return { selected, toggleSelect() { if (props.info.valid) selected.value = !selected.value; } };
  } });
}
