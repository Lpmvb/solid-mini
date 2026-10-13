import { createRoot, createSignal, onCleanup } from '@solidjs/signals';
import { createList, bindList, connectList } from '../../src/list.ts';
import { createBridge } from '../../src/bridge.ts';
import { snapshot } from '../../src/json.ts';
import { createColumnList } from '../experimental/column-list.mjs';
import { createWindowList } from '../experimental/window-list.mjs';

export const windowArms = ['create-list', 'bind-list', 'column-list', 'window-list'];
const fields = ['type', 'city', 'limit', 'amount', 'valid', 'date'];

// Full-list controls keep all rows bound while the viewport moves or is hidden.
// They share one bridge for range metadata and rows, including installation.
export function createWindowComparison(arm, host, rows, size = 30, cleaned = () => {}) {
  if (!windowArms.includes(arm)) throw new TypeError('Unknown window comparison arm');
  let active = true, disposeRoot, model, bridge, current, write;
  let total = rows.length, requestedStart = 0, visible = true;
  let version = 0, acknowledged = -1, failed = false;
  const start = () => Math.min(requestedStart, Math.max(0, total - size));
  const metadata = () => ({ windowStart: start(), windowEnd: visible ? Math.min(total, start() + size) : start(),
    windowTotal: total, windowSize: size, windowVisible: visible });
  const rangeChannel = {
    prepare() {
      if (!active || (!failed && acknowledged === version)) return;
      const sent = version;
      failed = false;
      return { patch: metadata(), acknowledge() { acknowledged = sent; }, failed() { failed = true; } };
    },
  };
  const rangeChanged = () => { version++; bridge.submit(rangeChannel); };
  createRoot(dispose => {
    disposeRoot = dispose;
    onCleanup(cleaned);
    if (arm === 'window-list') {
      model = createWindowList(host, { rows, key: 'id', fields, size });
      onCleanup(() => model.dispose());
      return;
    }
    bridge = createBridge(host, error => { throw error; });
    onCleanup(() => bridge.stop());
    if (arm === 'column-list') {
      model = createColumnList(host, { rows, key: 'id',
        columns: ['amount'], metadata: fields.filter(field => field !== 'amount') },
      { strategy: 'sparse', bridge });
    } else if (arm === 'create-list') {
      model = createList(rows, { key: 'id', fields });
      connectList('listData', model, bridge, error => { throw error; });
    } else {
      current = rows;
      const [read, set] = createSignal(current);
      write = next => { current = next; set(next); };
      connectList('listData', bindList(read, { key: 'id', fields }), bridge, error => { throw error; });
    }
    bridge.submit(rangeChannel);
  });
  return {
    rows() { return arm === 'bind-list' ? snapshot(current) : snapshot(model.rows()); },
    setWindow(from) {
      if (!active) return;
      if (arm === 'window-list') return model.setWindow(from);
      if (requestedStart === from) return;
      requestedStart = from; rangeChanged();
    },
    setVisible(next) {
      if (!active) return;
      if (arm === 'window-list') return model.setVisible(next);
      if (visible === next) return;
      visible = next; rangeChanged();
    },
    update(id, patch) {
      if (!active) return false;
      if (arm !== 'bind-list') return model.update(id, patch);
      const index = current.findIndex(row => row.id === id);
      if (index < 0) return false;
      const next = current.slice();
      next[index] = { ...next[index], ...patch };
      write(next);
      return true;
    },
    move(id, to) {
      if (!active) return false;
      if (arm === 'column-list' || arm === 'window-list') return model.move(id, to);
      const next = arm === 'bind-list' ? current.slice() : [...model.rows()];
      const from = next.findIndex(row => row.id === id);
      if (from < 0) return false;
      next.splice(to, 0, next.splice(from, 1)[0]);
      if (arm === 'bind-list') write(next); else model.replace(next);
      return true;
    },
    remove(id) {
      if (!active) return false;
      let removed;
      if (arm === 'bind-list') {
        const next = current.filter(row => row.id !== id);
        removed = next.length < current.length;
        if (removed) write(next);
      } else removed = model.remove(id);
      if (removed && arm !== 'window-list') { total--; rangeChanged(); }
      return removed;
    },
    append(...additions) {
      if (!active) return;
      if (arm === 'bind-list') write([...current, ...additions]); else model.append(...additions);
      if (arm !== 'window-list') { total += additions.length; rangeChanged(); }
    },
    clear() {
      if (!active) return;
      if (arm === 'window-list' || arm === 'column-list') model.clear();
      else if (arm === 'bind-list') write([]); else model.replace([]);
      if (arm !== 'window-list') { total = 0; rangeChanged(); }
    },
    stats() {
      return arm === 'window-list' ? model.stats() : {
        active, visible: active && visible, start: start(), total, size,
        boundRows: active ? total : 0,
      };
    },
    dispose() {
      if (!active) return;
      active = false; disposeRoot(); current = undefined;
    },
  };
}
