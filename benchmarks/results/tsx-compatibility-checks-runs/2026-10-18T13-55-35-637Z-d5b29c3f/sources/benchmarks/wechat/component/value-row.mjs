import { rowWitness } from './witness.mjs';
export function registerValueRow(defer = false) {
const states = new WeakMap();

function stateOf(host) {
  let state = states.get(host);
  if (state) return state;
  const instances = { calls: 0, pending: 0, peak: 0, lastCallback: 0,
    witness: () => rowWitness(host) };
  const drain = () => {
    if (!state.active || instances.pending || !state.latest) return;
    const value = state.latest;
    state.latest = null;
    instances.calls++; instances.pending++;
    instances.peak = Math.max(instances.peak, instances.pending);
    let completed = false;
    try {
      host.setData({ revision: state.revision++, value }, () => {
        if (!state.active || completed) return;
        completed = true;
        instances.pending--; instances.lastCallback = Date.now();
        drain();
      });
    } catch (error) {
      if (!completed) { completed = true; instances.pending--; }
      throw error;
    }
  };
  state = { revision: 0, active: true, latest: null, fingerprint: undefined,
    instances, submit() {
      if (!state.active) return;
      const { row, meta, hot, amount, scalar } = host.properties;
      const value = row ?? { ...meta, amount: scalar ? amount : hot?.amount };
      const fingerprint = JSON.stringify(value);
      if (fingerprint === state.fingerprint) return;
      state.fingerprint = fingerprint;
      state.latest = value;
      if (defer) deferCommit(host, drain);
      else drain();
    } };
  states.set(host, state);
  return state;
}

// Same owned view and payload as framework-row.js, using an ordinary property
// observer and a single native request fence, without Solid or createBridge.
Component({
  options: { addGlobalClass: true },
  properties: { row: { type: Object, value: null }, meta: { type: Object, value: null },
    hot: { type: Object, value: null }, amount: { type: Number, value: 0 },
    scalar: { type: Boolean, value: false } },
  data: { revision: 0, value: null },
  observers: { 'row, meta, hot, amount, scalar'() { stateOf(this).submit(); } },
  lifetimes: {
    attached() {
      const state = stateOf(this);
      const scope = (getApp().__componentScopes ??= new Map()).get('page');
      if (!scope) throw new Error('Native value component requires the page scope');
      state.scope = scope;
      scope.instances.add(state.instances);
      state.submit();
    },
    detached() {
      const state = states.get(this);
      if (!state) return;
      state.active = false;
      state.scope?.instances.delete(state.instances);
      states.delete(this);
    },
  },
});

}
import { deferCommit } from './deferred-commit.mjs';

