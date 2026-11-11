import { rowWitness } from './witness.mjs';
import { defineComponent, bindList, onCleanup, useInstance } from '../../../src/index.ts';

// Exercise the public runtime, keeping the controls' props, payload and WXML.
export function registerPublicRow(lists = false) {
defineComponent({
  options: { addGlobalClass: true },
  properties: { row: { type: Object, value: null }, meta: { type: Object, value: null },
    hot: { type: Object, value: null }, amount: { type: Number, value: 0 },
    scalar: { type: Boolean, value: false } },
  setup(props) {
    const host = useInstance();
    const scope = (getApp().__componentScopes ??= new Map()).get('page');
    if (!scope) throw new Error('Public component arm requires the page scope');
    const instances = { calls: 0, pending: 0, peak: 0, lastCallback: 0,
      witness: () => rowWitness(host) };
    let active = true;
    const setData = host.setData;
    const counted = host.setData = function(patch, callback) {
      instances.calls++; instances.pending++;
      instances.peak = Math.max(instances.peak, instances.pending);
      let completed = false;
      try {
        return setData.call(this, patch, () => {
          if (!active || completed) return;
          completed = true;
          instances.pending--; instances.lastCallback = Date.now();
          callback?.();
        });
      } catch (error) {
        if (!completed) { completed = true; instances.pending--; }
        throw error;
      }
    };
    scope.instances.add(instances);
    onCleanup(() => {
      active = false;
      scope.instances.delete(instances);
      if (host.setData === counted) host.setData = setData;
    });
    const value = () => props.row ??
      { ...props.meta, amount: props.scalar ? props.amount : props.hot?.amount };
    return lists
      ? { data: { revision: () => 0 }, lists: { items: bindList(() => [value()],
          { key: 'id', fields: ['id', 'type', 'city', 'limit', 'amount', 'valid', 'date'] }) } }
      : { data: { revision: () => 0, value } };
  },
});
}
