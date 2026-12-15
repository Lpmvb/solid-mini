import { createMemo, createRoot, type Accessor } from '@solidjs/signals';
import { createBridge, type Bridge, type Channel } from './bridge.js';
import type { MiniInstance } from './runtime.js';
import { checkKey, snapshot } from './json.js';
import { connectList, createList, type ListKey } from './list.js';

type Row = Record<string, unknown>;
const plain = (value: unknown): value is Row => !!value && typeof value === 'object' && !Array.isArray(value)
  && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const validKey = (value: unknown): value is ListKey => typeof value === 'string'
  || (typeof value === 'number' && Number.isFinite(value));

export interface WindowRange {
  start: number;
  end: number;
  padTop: number;
  padBottom: number;
}

/** Pixel window over `total` rows. The full list stays with the caller. */
export function visibleRange(total: number, scrollTop: number, itemHeight: number, viewport: number, overscan = 3): WindowRange {
  const count = Number.isFinite(total) && total > 0 ? Math.floor(total) : 0;
  const height = typeof itemHeight === 'number' && itemHeight > 0 && Number.isFinite(itemHeight) ? itemHeight : 1;
  const view = typeof viewport === 'number' && viewport > 0 && Number.isFinite(viewport) ? viewport : 0;
  const extra = typeof overscan === 'number' && overscan > 0 && Number.isFinite(overscan) ? Math.floor(overscan) : 0;
  const span = Math.max(1, Math.ceil(view / height) + extra * 2);
  const start = Math.max(0, Math.min(count, Math.floor(Math.max(0, scrollTop) / height) - extra));
  const end = Math.min(count, start + span);
  return { start, end, padTop: start * height, padBottom: Math.max(0, count - end) * height };
}

export interface VirtualWindow<T> {
  rows: Accessor<unknown[][]>;
  padTop: Accessor<number>;
  padBottom: Accessor<number>;
}

/**
 * Project only the scrolled window. `readChanges()` returns `null` for a structural
 * change and the indexes written since the previous read. Offscreen indexes keep the
 * previous row identities, so setData is not asked to send them.
 */
export function bindVirtualWindow<T extends object>(
  readItems: () => readonly T[],
  readChanges: (() => number[] | null) | undefined,
  scroll: Accessor<number>,
  options: { itemHeight: number; viewport: number; overscan?: number },
  project: (row: T) => unknown[],
): VirtualWindow<T> {
  let prevRows: unknown[][] = [];
  let prevStart = -1;
  let prevEnd = -1;
  const view = createMemo(() => {
    const changes = readChanges ? readChanges() : null;
    const items = readItems();
    const total = Array.isArray(items) ? items.length : 0;
    const range = visibleRange(total, scroll(), options.itemHeight, options.viewport, options.overscan ?? 3);
    const samePlace = prevStart === range.start && prevEnd === range.end && prevRows.length === range.end - range.start;
    if (changes && samePlace) {
      const visible = changes.filter(index => index >= range.start && index < range.end);
      if (!visible.length) return { rows: prevRows, padTop: range.padTop, padBottom: range.padBottom };
      const next = prevRows.slice();
      for (const index of visible) next[index - range.start] = project(items[index]!);
      prevRows = next;
      return { rows: next, padTop: range.padTop, padBottom: range.padBottom };
    }
    const rows = new Array<unknown[]>(range.end - range.start);
    for (let index = range.start; index < range.end; index++) rows[index - range.start] = project(items[index]!);
    prevRows = rows;
    prevStart = range.start;
    prevEnd = range.end;
    return { rows, padTop: range.padTop, padBottom: range.padBottom };
  });
  return { rows: () => view().rows, padTop: () => view().padTop, padBottom: () => view().padBottom };
}

export interface WindowDeclaration {
  rows: readonly Row[];
  key?: string;
  fields: readonly string[];
  size?: number;
}
export interface WindowOptions {
  start?: number;
  visible?: boolean;
  itemHeight?: number;
  report?: (error: unknown) => void;
}
export interface WindowStats {
  rootsCreated: number;
  rootsDisposed: number;
  offscreenUpdates: number;
  visibleUpdates: number;
  windowChanges: number;
  active: boolean;
  visible: boolean;
  start: number;
  end: number;
  total: number;
  size: number;
  boundRows: number;
}

/** Own every row. Subscribe and send only the visible window, plus its placeholder height when `itemHeight` is set. */
export function createWindowList(host: { setData(data: Record<string, unknown>, callback?: () => void): void },
  declaration: WindowDeclaration, options: WindowOptions = {}) {
  const { rows, key = 'id', fields, size = 30 } = declaration ?? {};
  if (!host || typeof host.setData !== 'function') throw new TypeError('Window list needs a host');
  if (typeof key !== 'string' || !Array.isArray(fields) || fields.some(field => typeof field !== 'string')) {
    throw new TypeError('Invalid window schema');
  }
  for (const field of [key, ...fields]) checkKey(field);
  const allowed = new Set([key, ...fields]);
  const schema = { key, fields: [...allowed] };
  const integer = (value: number, minimum: number, label: string) => {
    if (!Number.isSafeInteger(value) || value < minimum) throw new TypeError(`Invalid ${label}`);
    return value;
  };
  const itemHeight = options.itemHeight;
  if (itemHeight !== undefined && !(typeof itemHeight === 'number' && itemHeight > 0 && Number.isFinite(itemHeight))) {
    throw new TypeError('Invalid item height');
  }
  let count = integer(size, 1, 'window size');
  let requestedStart = integer(options.start ?? 0, 0, 'window start');
  if (options.visible !== undefined && typeof options.visible !== 'boolean') throw new TypeError('Invalid window visibility');
  let visible = options.visible ?? true;
  let active = true;
  let list: ReturnType<typeof createList<Row, string>> | undefined;
  let disposeRoot: (() => void) | undefined;
  let rowChannel: Channel | undefined;
  let rowsPending = false;
  let boundKeys = new Set<ListKey>();
  const report = options.report ?? ((error: unknown) => { throw error; });
  if (typeof report !== 'function') throw new TypeError('Invalid window reporter');
  const bridge = createBridge(host as MiniInstance, report);
  const metrics = { rootsCreated: 0, rootsDisposed: 0, offscreenUpdates: 0, visibleUpdates: 0, windowChanges: 0 };
  function checked(input: readonly Row[], occupied?: { has(key: ListKey): boolean }) {
    if (!Array.isArray(input)) throw new TypeError('Window rows must be an array');
    const batch = new Set<ListKey>();
    return Array.from(input, row => {
      if (!plain(row)) throw new TypeError('Window rows must be plain objects');
      const copy = snapshot(row) as Row;
      const id = copy[key];
      if (!validKey(id) || batch.has(id) || occupied?.has(id)) throw new TypeError('Invalid or duplicate window key');
      for (const field of Object.keys(copy)) if (!allowed.has(field)) throw new TypeError(`Undeclared window field ${field}`);
      batch.add(id);
      return copy;
    });
  }
  let model: Row[];
  try { model = checked(rows); } catch (error) { bridge.stop(); throw error; }
  let byKey = new Map(model.map(row => [row[key] as ListKey, row]));
  let positions = new Map(model.map((row, index) => [row[key] as ListKey, index]));
  const start = () => Math.min(requestedStart, Math.max(0, model.length - count));
  const end = () => visible ? Math.min(model.length, start() + count) : start();
  const windowRows = () => visible ? model.slice(start(), end()) : [];
  let metaVersion = 0, metaAcknowledged = -1, metaFailed = false;
  const channel: Channel = {
    waiting: () => active && visible && (rowsPending || !!rowChannel?.waiting?.()),
    prepare() {
      if (!active) return;
      const rowFrame = visible ? rowChannel?.prepare() : undefined;
      const sendMeta = metaAcknowledged !== metaVersion || metaFailed;
      if (!rowFrame && !sendMeta) return;
      const sentVersion = metaVersion;
      const patch: Record<string, unknown> = { ...rowFrame?.patch };
      if (sendMeta) Object.assign(patch, { windowStart: start(), windowEnd: end(), windowTotal: model.length,
        windowSize: count, windowVisible: visible });
      if (sendMeta && itemHeight) {
        patch.padTop = start() * itemHeight;
        patch.padBottom = Math.max(0, model.length - end()) * itemHeight;
      }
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
  const rowBridge = { submit(child: Channel) {
    rowChannel = child;
    rowsPending = false;
    bridge.submit(channel);
  } } as Bridge;
  function detach() {
    if (!disposeRoot) return;
    disposeRoot();
    disposeRoot = undefined;
    list = undefined;
    rowChannel = undefined;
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
        list = createList(view, { key, fields: schema.fields as never });
        connectList('listData', list, rowBridge, report);
        metrics.rootsCreated++;
      });
      else list.replace(view);
      boundKeys = new Set(view.map(row => row[key] as ListKey));
    }
    bridge.submit(channel);
  }
  function span(length: number) {
    const from = Math.min(requestedStart, Math.max(0, length - count));
    const to = visible ? Math.min(length, from + count) : from;
    return { from, to };
  }
  function commitModel(next: Row[], refreshRows: boolean) {
    model = next;
    byKey = new Map(model.map(row => [row[key] as ListKey, row]));
    positions = new Map(model.map((row, index) => [row[key] as ListKey, index]));
    if (refreshRows) refresh();
    else {
      metaVersion++;
      bridge.submit(channel);
    }
  }
  function replaceModel(next: Row[]) {
    commitModel(next, true);
  }
  refresh();
  return {
    setWindow(from: number, nextSize = count) {
      if (!active) return;
      integer(from, 0, 'window start'); integer(nextSize, 1, 'window size');
      if (from === requestedStart && nextSize === count) return;
      requestedStart = from; count = nextSize;
      metrics.windowChanges++;
      refresh();
    },
    setVisible(next: boolean) {
      if (!active) return;
      if (typeof next !== 'boolean') throw new TypeError('Invalid window visibility');
      if (visible === next) return;
      visible = next;
      refresh();
    },
    update(id: ListKey, patch: Row | ((row: Row) => Row)) {
      if (!active || !byKey.has(id)) return false;
      const row = byKey.get(id)!;
      const delta = typeof patch === 'function' ? patch(snapshot(row) as Row) : patch;
      if (!plain(delta)) throw new TypeError('Window patch must be a plain object');
      const copy = snapshot(delta) as Row;
      if (Object.prototype.hasOwnProperty.call(copy, key) && copy[key] !== id) throw new TypeError('Window patch cannot change key');
      for (const field of Object.keys(copy)) if (!allowed.has(field)) throw new TypeError(`Undeclared window field ${field}`);
      const next = { ...row, ...copy };
      if (boundKeys.has(id)) {
        list!.update(id, copy);
        metrics.visibleUpdates++;
      } else metrics.offscreenUpdates++;
      byKey.set(id, next);
      model[positions.get(id)!] = next;
      bridge.submit(channel);
      return true;
    },
    replace(next: readonly Row[]) { if (active) replaceModel(checked(next)); },
    append(...next: Row[]) {
      if (!active || !next.length) return;
      const additions = checked(next, byKey);
      const before = span(model.length);
      const after = span(model.length + additions.length);
      const outside = before.from === after.from && before.to === after.to;
      commitModel([...model, ...additions], !outside);
    },
    remove(id: ListKey) {
      if (!active || !byKey.has(id)) return false;
      const index = positions.get(id)!;
      const before = span(model.length);
      const after = span(model.length - 1);
      const outside = index >= before.to && before.from === after.from && before.to === after.to;
      commitModel(model.filter(row => row[key] !== id), !outside);
      return true;
    },
    move(id: ListKey, to: number) {
      if (!active || !byKey.has(id)) return false;
      integer(to, 0, 'move target');
      if (to >= model.length) throw new TypeError('Window move target out of range');
      const from = positions.get(id)!;
      if (from === to) return true;
      const next = model.slice();
      next.splice(to, 0, next.splice(from, 1)[0]!);
      replaceModel(next);
      return true;
    },
    clear() { if (active && model.length) replaceModel([]); },
    rows() { return snapshot(model) as Row[]; },
    view() { return snapshot(windowRows()) as Row[]; },
    stats(): WindowStats {
      return { ...metrics, active, visible: active && visible, start: start(), end: end(),
        total: model.length, size: count, boundRows: boundKeys.size };
    },
    dispose() {
      if (!active) return;
      active = false;
      detach();
      bridge.stop();
      model = [];
      byKey.clear();
      positions.clear();
    },
  };
}

/** Compiled `<VirtualFor>` is replaced before this runs. A direct call is a mistake. */
export function VirtualFor(): never {
  throw new Error('VirtualFor is compiled to native WXML');
}
