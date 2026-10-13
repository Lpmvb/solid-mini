import { defineComponent, createSignal, createMemo } from 'solid-mini';

defineComponent({
  properties: { step: { type: Number, value: 1 } },
  setup(props) {
    const [value, setValue] = createSignal(0);
    const hint = createMemo(() => `每次增加 ${props.step}`);
    return {
      data: { value, hint },
      methods: { increment() { setValue(n => n + props.step); } },
    };
  },
});
