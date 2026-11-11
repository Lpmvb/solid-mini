import { createSignal, onCleanup } from 'solid-js';
import { useInstance } from 'solid-mini';

export default function Coupon(props: { info: Record<string, any> }) {
  const host = useInstance();
  const [selected, setSelected] = createSignal(false);
  const toggleSelect = () => { if (props.info.valid) setSelected(value => !value); };
  host.toggleSelect = toggleSelect;
  host.__standardSelected = selected;
  onCleanup(() => { delete host.toggleSelect; delete host.__standardSelected; });
  return <view class={`coupon ${selected() ? 'selected' : ''} ${props.info.valid ? '' : 'invalid'}`} onTap={toggleSelect}>
    <view class="desc">
      <view class="main"> {props.info.type}券 </view>
      <view class="sub"> 有效期至 {props.info.date} </view>
      <view class="amount"><view class="unit">¥</view><view class="num">{props.info.amount}</view></view>
    </view>
    <view class="bottom">
      <view class="limit">
        <view v-if="info.valid"> {props.info.city}，{props.info.limit}时段可用 </view>
        <view v-else=""> 目前不可用 </view>
      </view>
      <view class="detail">查看详情</view>
    </view>
  </view>;
}
