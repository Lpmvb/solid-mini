import { createSignal, For, Show } from 'solid-js';
import { createList } from '../src/list.js';
import type { MiniEvent } from '../src/runtime.js';
import type { NativeAttributes } from 'solid-mini/jsx-runtime';

declare module 'solid-mini/jsx-runtime' {
  namespace JSX {
    interface IntrinsicElements { 'typed-counter': NativeAttributes<{ value: number }> }
  }
}
const native = <typed-counter value={1} onValueChange={(event: MiniEvent) => event.detail} />;
// @ts-expect-error registered native properties keep their declared type
const badNativeProperty = <typed-counter value="wrong" />;
// @ts-expect-error a custom event handler must be a function
const badNativeEvent = <typed-counter value={1} onValueChange="change" />;

function Child(props: { value: number }) { return <text>{props.value}</text>; }
export function Page() {
  const [value, setValue] = createSignal(0);
  return <view>
    <button disabled={false} onTap={(event: MiniEvent) => setValue(n => n + 1)}>{value()}</button>
    <Show when={value()}><Child value={value()} /></Show>
  </view>;
}
// @ts-expect-error props remain statically typed
const badProp = <Child value="wrong" />;
// @ts-expect-error event handlers are functions
const badEvent = <button onTap="increment" />;
// @ts-expect-error a browser DOM tag is not a WeChat primitive
const browserElement = <div />;

export function Lists() {
  const list = createList([{ id: 'a', label: 'A' }], { key: 'id', fields: ['label'] });
  return <view>
    <For each={list.rows()}>{(row, index) => <text data-index={index()}>{row.label}</text>}</For>
    <For each={list.rows()} keyed={row => row.id}>{(row, index) => <text>{row().label}{index()}</text>}</For>
    <For each={list.rows()} keyed={false}>{(row, index) => <text>{row().label}{index}</text>}</For>
  </view>;
}
