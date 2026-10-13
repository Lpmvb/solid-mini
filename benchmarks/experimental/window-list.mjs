// Benchmark-only fixed-row window. Bundle this module; do not export from src.
import { createRoot } from '@solidjs/signals';
import { createList, connectList } from '../../src/list.ts';
import { createBridge } from '../../src/bridge.ts';
import { snapshot, checkKey } from '../../src/json.ts';

const plain = value => value && typeof value === 'object' && !Array.isArray(value)
  && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const validKey = value => typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value));

/** Own the full business model; create row stores and binding effects only in the visible window. */
export function createWindowList(host, declaration, options = {}) {
  const { rows, key = 'id', fields, size = 30 } = declaration ?? {};
  if (!host || typeof host.setData !== 'function') throw new TypeError('Window list needs a host');
  if (typeof key !== 'string' || !Array.isArray(fields) || fields.some(field => typeof field !== 'string')) {
    throw new TypeError('Invalid window schema');
  }
  for (const field of [key, ...fields]) checkKey(field);
  const allowed = new Set([key, ...fields]);
  const schema = { key, fields: [...allowed] };
  const integer = (value, minimum, label) => {
    if (!Number.isSafeInteger(value) || value < minimum) throw new TypeError(`Invalid ${label}`);
    return value;
  };
  let count = integer(size, 1, 'window size');
  let requestedStart = integer(options.start ?? 0, 0, 'window start');
  if (options.visible !== undefined && typeof options.visible !== 'boolean') throw new TypeError('Invalid window visibility');
  let visible = options.visible ?? true;
  let active = true, list, disposeRoot, rowChannel;
  let rowsPending = false;
  let boundKeys = new Set();
  const report = options.report ?? (error => { throw error; });
  if (typeof report !== 'function') throw new TypeError('Invalid window reporter');
  const bridge = createBridge(host, report);
  const metrics = { rootsCreated: 0, rootsDisposed: 0, offscreenUpdates: 0, visibleUpdates: 0, windowChanges: 0 };
  function checked(input, existing = new Set()) {
    if (!Array.isArray(input)) throw new TypeError('Window rows must be an array');
    return Array.from(input, row => {
      if (!plain(row)) throw new TypeError('Window rows must be plain objects');
      const copy = snapshot(row), id = copy[key];
      if (!validKey(id) || existing.has(id)) throw new TypeError('Invalid or duplicate window key');
      for (const field of Object.keys(copy)) if (!allowed.has(field)) throw new TypeError(`Undeclared window field ${field}`);
      existing.add(id);
      return copy;
    });
  }
  let model;
  // Validate before creating subscriptions or scheduling an initial frame.
  try { model = checked(rows); } catch (error) { bridge.stop(); throw error; }
  let byKey = new Map(model.map(row => [row[key], row]));
  let positions = new Map(model.map((row, index) => [row[key], index]));
  const start = () => Math.min(requestedStart, Math.max(0, model.length - count));
  const end = () => visible ? Math.min(model.length, start() + count) : start();
  const windowRows = () => visible ? model.slice(start(), end()) : [];
  let metaVersion = 0, metaAcknowledged = -1, metaFailed = false;
  const channel = {
    // The range and rows must reach the native view in the same frame. A new
    // source effect can join a later Solid continuation than this metadata.
    waiting: () => active && visible && (rowsPending || rowChannel?.waiting?.()),
    prepare() {
      if (!active) return;
      const rowFrame = visible ? rowChannel?.prepare() : undefined;
      const sendMeta = metaAcknowledged !== metaVersion || metaFailed;
      if (!rowFrame && !sendMeta) return;
      const sentVersion = metaVersion;
      const patch = { ...rowFrame?.patch };
      if (sendMeta) Object.assign(patch, { windowStart: start(), windowEnd: end(), windowTotal: model.length,
        windowSize: count, windowVisible: visible });
      if (sendMeta && !visible) patch.listData = [];
      metaFailed = false;
      return { patch,
        acknowledge() {
          rowFrame?.acknowledge();
          if (sendMeta) metaAcknowledged = sentVersion;
        },
        failed() {
          rowFrame?.failed();
          if (sendMeta) metaFailed = true;
        } };
    },
  };
  const rowBridge = { submit(child) {
    rowChannel = child;
    rowsPending = false;
    bridge.submit(channel);
  } };
  function detach() {
    if (!disposeRoot) return;
    disposeRoot(); disposeRoot = undefined; list = undefined; rowChannel = undefined;
    rowsPending = false;
    boundKeys.clear();
    metrics.rootsDisposed++;
  }
  function refresh() {
    const view = windowRows();
    metaVersion++;
    if (!visible) detach();
    else {
      rowsPending = true;
      if (!list) createRoot(dispose => {
        disposeRoot = dispose;
        list = createList(view, schema);
        connectList('listData', list, rowBridge, report);
        metrics.rootsCreated++;
      });
      else list.replace(view);
      boundKeys = new Set(view.map(row => row[key]));
    }
    bridge.submit(channel);
  }
  function replaceModel(next) {
    model = next;
    byKey = new Map(model.map(row => [row[key], row]));
    positions = new Map(model.map((row, index) => [row[key], index]));
    refresh();
  }
  refresh();
  return {
    setWindow(from, nextSize = count) {
      if (!active) return;
      integer(from, 0, 'window start'); integer(nextSize, 1, 'window size');
      if (from === requestedStart && nextSize === count) return;
      requestedStart = from; count = nextSize;
      metrics.windowChanges++;
      refresh();
    },
    setVisible(next) {
      if (!active) return;
      if (typeof next !== 'boolean') throw new TypeError('Invalid window visibility');
      if (visible === next) return;
      visible = next;
      refresh();
    },
    update(id, patch) {
      if (!active || !byKey.has(id)) return false;
      const row = byKey.get(id);
      const delta = typeof patch === 'function' ? patch(snapshot(row)) : patch;
      if (!plain(delta)) throw new TypeError('Window patch must be a plain object');
      const copy = snapshot(delta);
      if (Object.hasOwn(copy, key) && copy[key] !== id) throw new TypeError('Window patch cannot change key');
      for (const field of Object.keys(copy)) if (!allowed.has(field)) throw new TypeError(`Undeclared window field ${field}`);
      const next = { ...row, ...copy };
      // Validation precedes both the model write and the reactive write.
      if (boundKeys.has(id)) {
        list.update(id, copy);
        metrics.visibleUpdates++;
      } else metrics.offscreenUpdates++;
      byKey.set(id, next);
      model[positions.get(id)] = next;
      // Even an offscreen write is a new update that can retry a failed metadata
      // submission, without republishing an unchanged healthy view.
      bridge.submit(channel);
      return true;
    },
    replace(next) { if (active) replaceModel(checked(next)); },
    append(...next) {
      if (!active || !next.length) return;
      const additions = checked(next, new Set(byKey.keys()));
      replaceModel([...model, ...additions]);
    },
    remove(id) {
      if (!active || !byKey.has(id)) return false;
      replaceModel(model.filter(row => row[key] !== id));
      return true;
    },
    move(id, to) {
      if (!active || !byKey.has(id)) return false;
      integer(to, 0, 'move target');
      if (to >= model.length) throw new TypeError('Window move target out of range');
      const from = positions.get(id);
      if (from === to) return true;
      const next = model.slice();
      next.splice(to, 0, next.splice(from, 1)[0]);
      replaceModel(next);
      return true;
    },
    clear() { if (active && model.length) replaceModel([]); },
    rows() { return snapshot(model); },
    view() { return snapshot(windowRows()); },
    stats() { return { ...metrics, active, visible: active && visible, start: start(), end: end(),
      total: model.length, size: count, boundRows: boundKeys.size }; },
    dispose() {
      if (!active) return;
      active = false; detach(); bridge.stop();
      model = []; byKey.clear(); positions.clear();
    },
  };
}
