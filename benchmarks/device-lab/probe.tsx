import { createSignal } from 'solid-js';
export default function Probe() {
  const [value, setValue] = createSignal('');
  const [voidValue, setVoidValue] = createSignal('');
  const app = getApp();
  app.probeTSX = { reset: () => { setValue(''); setVoidValue(''); }, value, voidValue };
  return <view>
    <text>TSX value / onInput</text>
    <input id="tsx" class="field" value={value()} adjust-position={false}
      onInput={e => { app.event('tsx', e); return setValue(String((e.detail as any).value)); }}
      onBlur={e => app.event('tsx', e)} onConfirm={e => app.event('tsx', e)} />
    <text>TSX explicit void</text>
    <input id="tsx-void" class="field" value={voidValue()} adjust-position={false}
      onInput={e => { app.event('tsx-void', e); setVoidValue(String((e.detail as any).value)); }}
      onBlur={e => app.event('tsx-void', e)} onConfirm={e => app.event('tsx-void', e)} />
  </view>;
}
