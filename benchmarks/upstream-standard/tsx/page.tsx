import { For, Show, onCleanup } from 'solid-js';
import { createStore, useInstance } from 'solid-mini';
import { buildData } from './data.mjs';

export default function Coupons() {
  const host = useInstance();
  const [state, set] = createStore({ listData: [], listData2: [], show2: false });
  const actions = {
    add() { set(s => { s.listData = s.listData.concat(buildData(100)); }); },
    addLot() { set(s => { s.listData = s.listData.concat(buildData(1000)); }); },
    add2Lot() { set(s => { s.listData2 = s.listData2.concat(buildData(1000, true)); }); },
    add2Lot2() { set(s => { s.listData2 = s.listData2.concat(buildData(5000, true)); }); },
    deleteAll() { set(s => { s.listData = []; }); },
    deleteOne() { set(s => { s.listData.shift(); }); },
    update() { set(s => { if (s.listData[0]) s.listData[0].amount++; }); },
    updateAll() { set(s => { s.listData.forEach(row => row.amount++); }); },
    toggleList() { set(s => { s.show2 = !s.show2; }); },
    reLaunch() { wx.reLaunch({ url: '/pages/solid-tsx/index' }); },
    reLaunch2() { wx.reLaunch({ url: '/pages/solid-tsx-static/index' }); },
    __standardModel: () => state,
  };
  Object.assign(host, actions);
  onCleanup(() => { for (const name of Object.keys(actions)) delete host[name]; });
  return <view>
    <view class="controls">
      <button onTap={actions.add}>新增可用券(100)</button>
      <button onTap={actions.deleteAll}>删除可用券(all)</button>
      <button onTap={actions.addLot}>新增可用券(1000)</button>
      <button onTap={actions.update}>更新可用券(1)</button>
      <button onTap={actions.updateAll}>更新可用券(all)</button>
      <button onTap={actions.deleteOne}>删除可用券(1)</button>
      <button onTap={actions.add2Lot}>新增不可用券(1000)</button>
      <button onTap={actions.add2Lot2}>新增不可用券(5000)</button>
      <button onTap={actions.toggleList}>切换到{state.show2 ? '可用券' : '不可用券'}</button>
      <button onTap={actions.reLaunch}>刷新页面</button>
      <button onTap={actions.reLaunch2}>进入静态测试</button>
    </view>
    <Show when={!state.show2} fallback={<view class="couponList">
      <view class="title">不可用券列表({state.listData2.length})</view>
      <For each={state.listData2} keyed={row => row.id}>{row => <coupon-card info={row()} />}</For>
    </view>}>
      <view class="couponList">
        <view class="title">可用券列表({state.listData.length})</view>
        <For each={state.listData} keyed={row => row.id}>{row => <coupon-card info={row()} />}</For>
      </view>
    </Show>
  </view>;
}
