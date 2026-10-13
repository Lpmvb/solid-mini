export function registerColumnLayoutPage(shape) {
  const states = new WeakMap();
  Page({
    data: {},
    onLoad() { states.set(this, { rows: [], start: 0, visible: true }); },
    windowInstall(rows) {
      Object.assign(states.get(this), { rows, start: 0, visible: true });
      this.layoutReplace();
    },
    layoutRange() {
      const state = states.get(this);
      const start = Math.min(state.start, Math.max(0, state.rows.length - 30));
      return { windowStart: start, windowEnd: state.visible ? Math.min(state.rows.length, start + 30) : start,
        windowTotal: state.rows.length, windowSize: 30, windowVisible: state.visible };
    },
    layoutReplace() {
      const { rows } = states.get(this);
      this.setData({ listData: shape === 'flat' ? rows : rows.map(({ amount, ...meta }) => meta),
        ...(shape === 'flat' ? {} : { listDataAmount: rows.map(row => shape === 'object'
          ? { id: row.id, amount: row.amount } : row.amount) }), ...this.layoutRange() });
    },
    windowAct(operation) {
      const state = states.get(this);
      if (!state) return false;
      if (operation.type === 'update') {
        const index = state.rows.findIndex(row => row.id === operation.key);
        if (index < 0) throw new Error('Layout key missing');
        const patch = {};
        for (const [field, value] of Object.entries(operation.patch)) {
          if (!['amount', 'city'].includes(field)) throw new Error('Unsupported layout field');
          state.rows[index][field] = value;
          patch[field === 'amount' && shape !== 'flat'
            ? `listDataAmount[${index}]${shape === 'object' ? '.amount' : ''}`
            : `listData[${index}].${field}`] = value;
        }
        this.setData(patch);
      } else if (operation.type === 'range' || operation.type === 'visible') {
        if (operation.type === 'range') state.start = operation.start;
        else state.visible = operation.visible;
        this.setData(this.layoutRange());
      } else {
        if (operation.type === 'move') {
          const from = state.rows.findIndex(row => row.id === operation.key);
          if (from < 0) throw new Error('Layout move key missing');
          state.rows.splice(operation.to, 0, state.rows.splice(from, 1)[0]);
        } else if (operation.type === 'remove') {
          const index = state.rows.findIndex(row => row.id === operation.key);
          if (index < 0) throw new Error('Layout remove key missing');
          state.rows.splice(index, 1);
        } else if (operation.type === 'append') state.rows.push(...operation.rows);
        else if (operation.type === 'clear') state.rows.length = 0;
        else throw new Error('Unsupported layout operation');
        this.layoutReplace();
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
