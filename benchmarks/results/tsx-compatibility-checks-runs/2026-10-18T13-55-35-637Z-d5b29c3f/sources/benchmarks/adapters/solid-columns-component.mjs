import { defineComponent, createSignal } from '../../src/index.ts';
export function registerComponent() {
  defineComponent({ properties: { info: Object, amount: Number }, setup(props) {
    const [selected, setSelected] = createSignal(false);
    return { data: { selected }, methods: { toggleSelect() { if (props.info.valid) setSelected(value => !value); } } };
  } });
}
