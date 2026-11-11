import { installWindowPage } from './wechat-window-driver.mjs';

export function registerNativeCostPage(split) {
  const states = new WeakMap();
  Page({
    data: {},
    onLoad() { states.set(this, { rows: [], start: 0, visible: true }); },
    windowInstall(rows) {
      const state = states.get(this);
      Object.assign(state, { rows, start: 0, visible: true });
      const listData = split ? rows.map(({ amount, ...meta }) => meta) : rows;
      this.setData({ listData, ...(split ? { listDataAmount: rows.map(row => row.amount) } : {}),
        ...this.costRange() });
    },
    costRange() {
      const state = states.get(this);
      return { windowStart: state.start, windowEnd: state.visible
        ? Math.min(state.rows.length, state.start + 30) : state.start,
      windowTotal: state.rows.length, windowSize: 30, windowVisible: state.visible };
    },
    windowAct(operation) {
      const state = states.get(this);
      if (!state) return false;
      if (operation.type === 'update') {
        const index = state.rows.findIndex(row => row.id === operation.key);
        if (index < 0) throw new Error('Native cost fixture key missing');
        Object.assign(state.rows[index], operation.patch);
        this.setData({ [split ? `listDataAmount[${index}]` : `listData[${index}].amount`]:
          state.rows[index].amount });
      } else if (operation.type === 'range' || operation.type === 'visible') {
        if (operation.type === 'range') state.start = operation.start;
        else state.visible = operation.visible;
        this.setData(this.costRange());
      } else throw new Error('Unsupported native cost operation');
    },
    windowModel() { return states.get(this)?.rows ?? []; },
    windowStats() {
      const state = states.get(this);
      return state ? { boundRows: state.rows.length } : null;
    },
    onUnload() { states.delete(this); },
  });
}

// All arms use the same trace/barrier. The inner wrapper remains responsible
// for JSON witnesses and pending counts; this wrapper splits timing boundaries.
// It is exported on its own so a page that adds another boundary (the custom
// component page) can stack the same timing segments on top of it.
export function withColumnCostTrace(definition) {
  const load = definition.onLoad, measure = definition.windowMeasure, trace = definition.windowTrace;
  definition.onLoad = function(...args) {
    load.apply(this, args);
    this.__costSubmissions = [];
    const original = this.setData;
    this.setData = function(patch, callback) {
      const record = { started: this.__window.now() };
      this.__costSubmissions.push(record);
      const returned = original.call(this, patch, (...values) => {
        record.callback = this.__window.lastCallback;
        callback?.apply(this, values);
      });
      record.returned = this.__window.now();
      return returned;
    };
  };
  definition.windowMeasure = async function(...args) {
    await this.windowSettle();
    this.__costSubmissions = [];
    return measure.apply(this, args);
  };
  definition.windowTrace = function(started, synchronousMs) {
    return { ...trace.call(this, started, synchronousMs),
      submissions: this.__costSubmissions.map(item => ({
        submitDelayMs: item.started - started,
        returnMs: item.returned - item.started,
        nativeMs: item.callback - item.started,
      })) };
  };
  return definition;
}

export function installColumnCostPage(register, arm, options = {}) {
  const originalPage = Page;
  Page = definition => originalPage(withColumnCostTrace(definition));
  try { installWindowPage(register, arm, options); } finally { Page = originalPage; }
}
