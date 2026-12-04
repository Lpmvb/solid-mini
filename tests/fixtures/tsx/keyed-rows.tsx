import { createSignal, For } from 'solid-js';

const probe = globalThis.__test ??= { mounts: [], cleanups: [], shows: [], writes: {} };

export default function Page() {
  const [rows, setRows] = createSignal<any>([{ id: 1, label: 'a' }]);
  const [plain, setPlain] = createSignal([{ id: 1 }]);
  Object.assign(probe, { set: (next: any) => setRows(next), setPlain: (next: any) => setPlain(next) });
  return <view id="list">
    <For each={rows()} keyed={row => row.id}>{row => <view info={row()} />}</For>
    <For each={plain()} keyed={row => row.id}>{row => <view info={row()} class="two" />}</For>
    <For each={plain()} keyed={row => row.id}>{row => <view>{row().label}</view>}</For>
  </view>;
}
