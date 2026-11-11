import { rowWitness } from './witness.mjs';
import { createEffect, createRoot, createSignal, flush } from '@solidjs/signals';
import { createBridge } from '../../../src/bridge.ts';

const states = new WeakMap();

// The framework integration arm: a real component whose row view is rendered
// from data solid-mini submits through the framework bridge, not from the
// page-bound properties. `value` is the component's own copy of the row, so a
// page callback alone still does not prove the row view converged.
export function registerFrameworkRow(syncInitial = false) {
Component({
  options: { addGlobalClass: true },
  properties: { row: { type: Object, value: null }, meta: { type: Object, value: null },
    hot: { type: Object, value: null }, amount: { type: Number, value: 0 },
    scalar: { type: Boolean, value: false } },
  data: { revision: 0, value: null },
  // Same boundary rule as the hand-written row: watch the handed-over
  // properties, never `**`, because the bridge writes this component's own
  // data and a `**` observer would retrigger itself forever.
  observers: { 'row, meta, hot, amount, scalar'() {
    const scope = states.get(this);
    if (scope) scope.write(scope.read() + 1);
  } },
  lifetimes: {
    attached() {
      const host = this;
      const [read, write] = createSignal(0);
      const instances = { calls: 0, pending: 0, peak: 0, lastCallback: 0,
        // Same reason as the hand-written row: the framework renders this
        // component's own WXML, so only a query scoped to the instance can see
        // the row the bridge actually wrote.
        witness: () => rowWitness(host) };
      const bridge = createBridge({
        ...(typeof host.groupSetData === 'function' && typeof host.getPageId === 'function'
          ? { groupSetData: host.groupSetData.bind(host), getPageId: host.getPageId.bind(host) } : {}),
        setData(patch, callback) {
        instances.calls++; instances.pending++;
        instances.peak = Math.max(instances.peak, instances.pending);
        let completed = false;
        try {
          return host.setData(patch, () => {
            if (completed) return;
            completed = true;
            instances.pending--; instances.lastCallback = Date.now();
            callback();
          });
        } catch (error) {
          if (!completed) { completed = true; instances.pending--; }
          throw error;
        }
      } }, error => { throw error; });
      let disposeRoot = () => {};
      const mount = () => createRoot(dispose => {
        disposeRoot = dispose;
        createEffect(read, {
          effect(revision) {
            const { row, meta, hot, amount, scalar } = host.properties;
            const value = row ?? { ...meta, amount: scalar ? amount : hot?.amount };
            bridge.submit({ prepare() {
              return { patch: { revision, value }, acknowledge() {}, failed() {} };
            } });
          },
          error(error) { throw error; },
        });
      });
      const scope = { read, write, instances, dispose() { bridge.stop(); disposeRoot(); } };
      states.set(host, scope);
      const active = (getApp().__componentScopes ??= new Map()).get('page');
      if (!active) throw new Error('Framework component arm requires the page scope');
      scope.componentScope = active;
      active.instances.add(instances);
      // Keep the first native write inside attached, like Vue Mini. Later
      // property changes retain the normal settle boundary.
      if (syncInitial) flush(mount);
      else mount();
    },
    detached() {
      const scope = states.get(this);
      if (!scope) return;
      states.delete(this);
      scope.componentScope?.instances.delete(scope.instances);
      scope.dispose();
    },
  },
});
}
