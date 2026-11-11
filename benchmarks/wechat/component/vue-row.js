import { rowWitness } from './witness.mjs';
import { computed, defineComponent } from '@vue-mini/core';

const states = new WeakMap();

// Keep Vue Mini's initialization and update scheduler intact. The wrapper only
// counts native submissions and queries the same owned-view WXML as Solid.
defineComponent({
  options: { addGlobalClass: true },
  properties: { row: { type: Object, value: null }, meta: { type: Object, value: null },
    hot: { type: Object, value: null }, amount: { type: Number, value: 0 },
    scalar: { type: Boolean, value: false } },
  data: { revision: 0, value: null },
  lifetimes: {
    created() {
      const host = this;
      const scope = (getApp().__componentScopes ??= new Map()).get('page');
      if (!scope) throw new Error('Vue component arm requires the page scope');
      const instances = { calls: 0, pending: 0, peak: 0, lastCallback: 0,
        witness: () => rowWitness(host) };
      const state = { active: true, instances, scope };
      states.set(host, state);
      scope.instances.add(instances);
      const setData = host.setData;
      host.setData = function(patch, callback) {
        instances.calls++; instances.pending++;
        instances.peak = Math.max(instances.peak, instances.pending);
        let completed = false;
        try {
          return setData.call(this, patch, () => {
            if (!state.active || completed) return;
            completed = true;
            instances.pending--; instances.lastCallback = Date.now();
            callback?.();
          });
        } catch (error) {
          if (!completed) { completed = true; instances.pending--; }
          throw error;
        }
      };
    },
    detached() {
      const state = states.get(this);
      if (!state) return;
      state.active = false;
      state.scope.instances.delete(state.instances);
      states.delete(this);
    },
  },
  setup(props) {
    // Native props delivery can replace an equal metadata object on a keyed
    // move. Keep the computed result stable when its complete row is equal.
    const value = computed(previous => {
      const next = props.row ??
        { ...props.meta, amount: props.scalar ? props.amount : props.hot?.amount };
      const keys = Object.keys(next);
      return previous && keys.length === Object.keys(previous).length &&
        keys.every(key => Object.is(next[key], previous[key])) ? previous : next;
    });
    return { revision: 0, value };
  },
});
