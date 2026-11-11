import { rowWitness } from './witness.mjs';
const states = new WeakMap();

const instanceOf = host => {
  let instances = states.get(host);
  if (!instances) {
    instances = { calls: 0, pending: 0, peak: 0, lastCallback: 0,
      // The row lives in this component's own WXML, and a page-level selector
      // query cannot reach inside a custom component's tree. Each instance
      // measures its own view so the page witness reads what the component
      // actually rendered instead of the props the page handed over.
      witness: () => rowWitness(host) };
    states.set(host, instances);
  }
  return instances;
};

// A page-level callback does not prove a component view converged: each
// component owns its own setData and acknowledgment. Every instance registers
// a counter with the active page scope so the shared page witness can await the
// component boundary instead of trusting the page callback alone.
Component({
  options: { addGlobalClass: true },
  properties: { row: { type: Object, value: null }, meta: { type: Object, value: null },
    hot: { type: Object, value: null }, amount: { type: Number, value: 0 },
    scalar: { type: Boolean, value: false } },
  data: { revision: 0 },
  // `**` also fires for this component's own data writes, so an observer that
  // acknowledges through setData would retrigger itself forever. The boundary
  // watches exactly the properties the page hands over.
  observers: { 'row, meta, hot, amount, scalar'() {
    const instances = instanceOf(this);
    const revision = instances.calls + 1;
    this.setData({ revision }, () => {
      instances.pending--; instances.lastCallback = Date.now();
    });
    instances.calls++; instances.pending++;
    instances.peak = Math.max(instances.peak, instances.pending);
  } },
  lifetimes: {
    attached() {
      const instances = instanceOf(this);
      const scope = (getApp().__componentScopes ??= new Map()).get('page');
      if (!scope) throw new Error('Component arm requires the page scope');
      instances.scope = scope;
      scope.instances.add(instances);
    },
    detached() {
      const instances = states.get(this);
      instances?.scope?.instances.delete(instances);
      states.delete(this);
    },
  },
});
