import { installWindowPage } from './wechat-window-driver.mjs';
import { withColumnCostTrace } from './wechat-column-cost-driver.mjs';
import { rowsOf, propPath } from './shared/component-rows.mjs';

// Pages that render each row through a custom component must publish the row
// props the component reads, so every submission that changes a rendered row
// carries the props path next to the page's own column patch. The page keeps
// both representations, which is what makes the boundary a real boundary: a
// page-level callback alone would not prove the component view converged.
export function registerComponentColumnPage(axis) {
  const { shape, window: windowed } = axis;
  const states = new WeakMap();
  const rangeStart = state => Math.min(state.start, Math.max(0, state.rows.length - 30));
  const rangeOf = state => ({ windowStart: rangeStart(state),
    windowEnd: state.visible ? Math.min(state.rows.length, rangeStart(state) + 30) : rangeStart(state),
    windowTotal: state.rows.length, windowSize: 30, windowVisible: state.visible });
  const rendered = state => !state.visible ? []
    : windowed ? state.rows.slice(rangeStart(state), rangeStart(state) + 30) : state.rows;
  const columns = rows => shape === 'flat' ? { listData: rows.map(row => ({ ...row })) }
    : { listData: rows.map(({ amount, ...meta }) => meta), listDataAmount: rows.map(row => row.amount) };
  // A windowed page holds only its visible slice, so its columns follow the
  // window; a non-windowed page keeps every column entry, exactly like the
  // page-level baselines. The model stays complete in both cases.
  const replace = state => ({ ...columns(windowed ? rendered(state) : state.rows),
    componentRows: rowsOf(axis, state.rows, state.start, state.visible), ...rangeOf(state) });
  Page({
    data: {},
    onLoad() { states.set(this, { rows: [], start: 0, visible: true }); },
    windowInstall(rows) {
      Object.assign(states.get(this), { rows, start: 0, visible: true });
      this.setData(replace(states.get(this)));
    },
    windowAct(operation) {
      const state = states.get(this);
      if (!state) return false;
      if (operation.type === 'update') {
        const index = state.rows.findIndex(row => row.id === operation.key);
        if (index < 0) throw new Error('Component key missing');
        const at = windowed ? index - rangeStart(state) : index;
        const patch = {};
        for (const [field, value] of Object.entries(operation.patch)) {
          if (!['amount', 'city'].includes(field)) throw new Error('Unsupported component field');
          state.rows[index][field] = value;
          // Only a windowed page binds a slice, so only there is a row outside
          // the window (or any row while hidden) model-only. A non-windowed
          // page publishes the column for every row, like the baselines.
          if (windowed && (!state.visible || at < 0 || at >= rendered(state).length)) continue;
          patch[field === 'amount' && shape !== 'flat'
            ? `listDataAmount[${at}]` : `listData[${at}].${field}`] = value;
          patch[propPath(shape, axis.props, at, field)] = value;
        }
        if (!Object.keys(patch).length) return false;
        this.setData(patch);
      } else if (operation.type === 'range' || operation.type === 'visible') {
        if (operation.type === 'range') state.start = operation.start;
        else state.visible = operation.visible;
        // A windowed page re-binds its slice; a non-windowed page only moves
        // range metadata, leaving its columns and props array byte-identical to
        // the page-level baselines.
        this.setData(windowed ? replace(state) : rangeOf(state));
      } else {
        if (operation.type === 'move') {
          const from = state.rows.findIndex(row => row.id === operation.key);
          if (from < 0) throw new Error('Component move key missing');
          state.rows.splice(operation.to, 0, state.rows.splice(from, 1)[0]);
        } else if (operation.type === 'remove') {
          const index = state.rows.findIndex(row => row.id === operation.key);
          if (index < 0) throw new Error('Component remove key missing');
          state.rows.splice(index, 1);
        // windowMeasure already normalizes the operation into this realm.
        } else if (operation.type === 'append') state.rows.push(...operation.rows);
        else if (operation.type === 'clear') state.rows.length = 0;
        else throw new Error('Unsupported component operation');
        this.setData(replace(state));
      }
    },
    windowModel() { return states.get(this)?.rows ?? []; },
    windowStats() {
      const state = states.get(this);
      return state ? { boundRows: state.rows.length } : null;
    },
    onUnload() { states.delete(this); },
  });
}

// The page scope owns the component accounting for one page. Instances
// register into `instances`; when one detaches its counters move into a
// retired tally, so a step that destroys components (hiding the list, or a
// structural change that recreates every row) reports the calls it made
// instead of a negative delta. Pending stays a live-instance sum: a detached
// component can no longer acknowledge, and the SDK tears its queue down.
function componentScope() {
  const members = new Set();
  const retired = { calls: 0, lastCallback: 0 };
  return {
    instances: {
      add: instance => members.add(instance),
      delete(instance) {
        if (!members.delete(instance)) return false;
        retired.calls += instance.calls;
        retired.lastCallback = Math.max(retired.lastCallback, instance.lastCallback);
        return true;
      },
      get size() { return members.size; },
      [Symbol.iterator]: () => members[Symbol.iterator](),
    },
    retired,
  };
}

// The simulator confirms the page callback and each component's own setData on
// the same task queue, so a step is only accepted once every component instance
// registered with the page scope has settled.
export function installComponentPage(register, arm, options = {}) {
  // The budget keeps a genuine hang from spinning forever, but a diagnostic
  // must be able to raise it: without that, every long step reads as a stuck
  // one and "still progressing" cannot be told apart from "dead".
  const settleBudgetMs = options.settleBudgetMs ?? 45000;
  if (!Number.isFinite(settleBudgetMs) || settleBudgetMs <= 0) {
    throw new TypeError('settleBudgetMs must be a positive number of milliseconds');
  }
  const originalPage = Page;
  Page = definition => {
    const load = definition.onLoad, settle = definition.windowSettle, measure = definition.windowMeasure;
    definition.onLoad = function(...args) {
      const scopes = getApp().__componentScopes ??= new Map();
      if (!scopes.has('page')) scopes.set('page', componentScope());
      this.__componentInstances = scopes.get('page').instances;
      this.__componentStats = () => {
        const scope = scopes.get('page');
        let calls = scope.retired.calls, pending = 0, peak = 0;
        let lastCallback = scope.retired.lastCallback;
        for (const instance of scope.instances) {
          calls += instance.calls;
          pending += instance.pending;
          peak = Math.max(peak, instance.peak);
          lastCallback = Math.max(lastCallback, instance.lastCallback);
        }
        return { calls, pending, peak, lastCallback, instances: scope.instances.size };
      };
      return load.apply(this, args);
    };
    definition.windowSettle = async function() {
      // The page barrier has its own budget, but it restarts on every call, so
      // an unsettled component boundary would spin here without one.
      const started = this.__window.now();
      for (;;) {
        await settle.apply(this, arguments);
        if (!this.__componentStats().pending) return;
        if (this.__window.now() - started > settleBudgetMs) {
          throw new Error(`Component callback barrier timed out after ${settleBudgetMs} ms`);
        }
      }
    };
    definition.windowMeasure = async function(...args) {
      await this.windowSettle();
      const before = this.__componentStats();
      const startedAt = this.__window.now();
      const traced = await measure.apply(this, args);
      // The page barrier only knows about page callbacks, so the component
      // confirmations are awaited here before the step is reported settled.
      await this.windowSettle();
      const after = this.__componentStats();
      const componentCalls = after.calls - before.calls;
      return { ...traced, componentCalls, componentPeak: after.peak,
        componentCallbackMs: componentCalls ? after.lastCallback - startedAt : null,
        componentInstances: after.instances,
        componentPending: after.pending };
    };
    // Read the props the page actually holds, not a private mirror: the
    // component boundary must be witnessed from page data.
    definition.windowComponentRows = function() { return this.data.componentRows ?? []; };
    // The page witness is a separate delivery from the measure-time trace, so
    // it re-reads the live aggregate: a component that wrote again after the
    // barrier accepted the step would show up here instead of hiding behind the
    // trace taken inside windowMeasure.
    const snapshot = definition.windowSnapshot;
    definition.windowSnapshot = async function(...args) {
      delete this.__componentWitnessFailure;
      const witness = await snapshot.apply(this, args);
      // A page-level selector query cannot see into a custom component's tree,
      // so each instance measures its own row and the page orders the results
      // by the props array it actually renders. Hiding the list drops every
      // component while a non-windowed page keeps its props array, so the
      // rendered set is the props array only while the branch is visible.
      const props = this.data.componentRows ?? [];
      const rendered = this.data.windowVisible === false ? [] : props;
      const measured = await Promise.all([...this.__componentInstances]
        .map(instance => instance.witness()));
      // Retain the counterexample before throwing: the host cannot retrieve a
      // rejected windowSnapshot RPC's intermediate native query results.
      this.__componentWitnessFailure = { rendered, measured };
      if (measured.length !== rendered.length) {
        throw new Error(`Component row witness count ${measured.length} !== ${rendered.length}`);
      }
      const byId = new Map(measured.map(entry => [entry.row?.dataset?.id, entry]));
      if (byId.size !== measured.length || byId.has(undefined)) {
        throw new Error(`Component row witness ids invalid: ${byId.size} unique for ${measured.length} rows`);
      }
      const nativeIds = measured.map(entry => entry.identity?.nativeId).filter(id => id !== undefined);
      if (new Set(nativeIds).size !== nativeIds.length) {
        throw new Error('Component native node identities collide; inspect __componentWitnessFailure');
      }
      if (measured.some(entry => entry.identity && entry.identity.expectedId !== entry.row?.dataset?.id)) {
        throw new Error('Component query identity differs from its props; inspect __componentWitnessFailure');
      }
      const ordered = rendered.map(entry => {
        const id = (entry.row ?? entry.meta ?? entry.hot)?.id;
        const found = byId.get(id);
        if (!found) throw new Error(`Component row witness missing for row ${id}`);
        return found;
      });
      delete this.__componentWitnessFailure;
      return { ...witness, rows: ordered.map(entry => entry.row),
        high: ordered.map(entry => entry.high).filter(Boolean),
        low: ordered.map(entry => entry.low).filter(Boolean),
        componentIdentity: { witnesses: measured.length, nativeIds: nativeIds.length,
          uniqueNativeIds: new Set(nativeIds).size },
        componentPending: this.__componentStats().pending };
    };
    // The cost timing segments are stacked inside the component decoration, so
    // the component barrier and the submission it measures stay one step.
    return originalPage(withColumnCostTrace(definition));
  };
  try { installWindowPage(register, arm, options); } finally { Page = originalPage; }
}
