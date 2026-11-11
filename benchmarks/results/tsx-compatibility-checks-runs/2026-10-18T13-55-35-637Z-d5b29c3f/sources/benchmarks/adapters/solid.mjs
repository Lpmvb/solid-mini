import { definePage, defineComponent, createStore, createSignal } from '../../src/index.ts';
import { mutate } from '../shared/workloads.mjs';
export function registerPage() {
  definePage(() => {
    const [state, setState] = createStore({ listData: [], listData2: [], show2: false });
    return { data: { listData: () => state.listData, listData2: () => state.listData2, show2: () => state.show2 }, methods: {
      resetBenchmark(value) { setState(draft => { Object.assign(draft, value); }); },
      applyBenchmark(operation) { if (operation.type !== 'noop') setState(draft => { mutate(draft, operation); }); },
    } };
  }, { onError(error) { throw error; } });
}
export function registerComponent() {
  defineComponent({ properties: { info: Object }, setup(props) {
    const [selected, setSelected] = createSignal(false);
    return { data: { selected }, methods: { toggleSelect() { if (props.info.valid) setSelected(value => !value); } } };
  } });
}
