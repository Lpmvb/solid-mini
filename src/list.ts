import {
  createEffect, createRoot, createSignal, getObserver, getOwner, onCleanup, runWithOwner, untrack,
  type Accessor,
} from '@solidjs/signals';
import type { Bridge, Channel } from './bridge.js';
import { observeBinding, trackDeep } from './binding.js';
import { createListBinding, type ListBinding } from './list-binding.js';
import { isPathKey, snapshot, unsafeNames, type ValueSnapshot } from './json.js';

export type { ListBinding } from './list-binding.js';
export { checkList, connectList } from './list-binding.js';

export type ListKey = string | number;
type ReadonlyRow<T> = T extends object ? { readonly [P in keyof T]: ReadonlyRow<T[P]> } : T;
export interface ListOptions<T, K extends keyof T & string> {
  key: K;
  /** Top-level displayed fields; key is included automatically. */
  fields: readonly (keyof T & string)[];
}
export interface ListState<T extends object, K extends keyof T & string> extends ListBinding {
  rows: Accessor<readonly ReadonlyRow<T>[]>;
  /** Functional patches compose even before Solid flushes. Keys cannot change. */
  update(key: T[K] & ListKey, patch: Partial<Omit<T, K>> | ((row: ReadonlyRow<T>) => Partial<Omit<T, K>>)): boolean;
  replace(rows: readonly T[]): void;
  append(...rows: T[]): void;
  remove(key: T[K] & ListKey): boolean;
}
type Row = Record<string, unknown>;
type FieldSlot = { read: Accessor<unknown>; write: (value: unknown) => void };
interface RowChange { full: boolean; delta: Row; mirror: Row; committed: Row; signals: Map<string, FieldSlot> }
interface OwnedRows {
  pending: Map<object, RowChange>;
  tick: Accessor<number>;
  arm: { current: boolean };
  connected: boolean;
  wake(row: object, change: RowChange): void;
}
interface Definition {
  source: Accessor<readonly object[]>;
  key: string;
  fields: readonly string[];
  /** Present when createList owns the rows and reports each write itself. */
  ownedRows?: OwnedRows;
}
const definitions = new WeakMap<ListBinding, Definition>();
const rawRows = new WeakMap<object, Row>();
const scalarOf = (value: unknown): boolean => value === null || value === undefined
  || typeof value === 'string' || typeof value === 'boolean'
  || (typeof value === 'number' && Number.isFinite(value));

function isolate(row: Row): Row {
  const copy: Row = {};
  for (const key of Object.keys(row)) {
    const value = row[key];
    copy[key] = scalarOf(value) ? value ?? null : snapshot(value);
  }
  return copy;
}
/** Reads come from the row. A write is kept aside, so a read-only patch does not clone the row. */
function patchView(mirror: Row): Row {
  let copy: Row | undefined;
  return new Proxy(mirror, {
    get(target, key) {
      if (copy && typeof key === 'string' && Object.prototype.hasOwnProperty.call(copy, key)) return copy[key];
      return target[key as keyof Row];
    },
    set(_target, key, value) {
      if (typeof key !== 'string') return false;
      copy ??= {};
      copy[key] = value;
      return true;
    },
    ownKeys(target) {
      return copy ? [...new Set([...Reflect.ownKeys(target), ...Reflect.ownKeys(copy)])] : Reflect.ownKeys(target);
    },
    getOwnPropertyDescriptor(target, key) {
      if (copy && typeof key === 'string' && Object.prototype.hasOwnProperty.call(copy, key)) {
        return { configurable: true, enumerable: true, writable: true, value: copy[key] };
      }
      const desc = Reflect.getOwnPropertyDescriptor(target, key);
      if (desc && !desc.configurable) desc.configurable = true;
      return desc;
    },
  }) as Row;
}
function copyPatch(value: object): Row {
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return snapshot(value) as Row;
  const delta: Row = {};
  for (const key of Object.keys(value)) {
    if (unsafeNames.has(key)) throw new TypeError(`Unsafe data key: ${key}`);
    const item = (value as Row)[key];
    delta[key] = scalarOf(item) ? item ?? null : snapshot(item);
  }
  return delta;
}
function trackRow(committed: Row): { proxy: Row; signals: Map<string, FieldSlot> } {
  const signals = new Map<string, FieldSlot>();
  const proxy = new Proxy(committed, {
    get(target, key) {
      if (typeof key === 'string' && getObserver()) {
        let slot = signals.get(key);
        if (!slot) {
          const [read, write] = runWithOwner(null, () => createSignal(target[key]));
          slot = { read, write };
          signals.set(key, slot);
        }
        slot.read();
      }
      return target[key as keyof Row];
    },
    set() { return true; },
  }) as Row;
  rawRows.set(proxy, committed);
  return { proxy, signals };
}
function publishChange(change: RowChange) {
  const { full, delta, mirror, committed, signals } = change;
  if (full) {
    for (const key of Object.keys(committed)) if (!Object.prototype.hasOwnProperty.call(mirror, key)) {
      delete committed[key];
      signals.get(key)?.write(undefined);
    }
    for (const key of Object.keys(mirror)) {
      if (Object.is(committed[key], mirror[key])) continue;
      committed[key] = mirror[key];
      signals.get(key)?.write(mirror[key]);
    }
    return;
  }
  for (const key of Object.keys(delta)) {
    if (Object.is(committed[key], delta[key])) continue;
    committed[key] = delta[key];
    signals.get(key)?.write(delta[key]);
  }
}

function rowKey(row: object, key: string): ListKey {
  if (!row || typeof row !== 'object' || Array.isArray(row)) throw new TypeError('List rows must be objects');
  const proto = Object.getPrototypeOf(row);
  if (proto !== Object.prototype && proto !== null) throw new TypeError('List rows must be plain objects');
  const value = (rawRows.get(row) ?? (row as Row))[key];
  if (typeof value !== 'string' && !(typeof value === 'number' && Number.isFinite(value))) {
    throw new TypeError(`List key ${key} must be a string or finite number`);
  }
  return value as ListKey;
}

/** Project an existing reactive list. State organization remains the caller's. */
export function bindList<T extends object, K extends keyof T & string>(
  source: Accessor<readonly T[]>, options: ListOptions<T, K>,
): ListBinding {
  if (typeof source !== 'function') throw new TypeError('List source must be an accessor');
  if (typeof options.key !== 'string' || unsafeNames.has(options.key)) throw new TypeError('Invalid list key');
  if (!Array.isArray(options.fields) || options.fields.some(field => typeof field !== 'string' || unsafeNames.has(field))) {
    throw new TypeError('Invalid list fields');
  }
  const definition = { source, key: options.key, fields: [...new Set([options.key, ...options.fields])] };
  const binding = createListBinding((name, bridge, report, immediate) =>
    connectDefinition(name, definition, bridge, report, immediate));
  definitions.set(binding, definition);
  return binding;
}

/** Own each row and its key lookup. Business code never manages setters or indices. */
export function createList<T extends object, K extends keyof T & string>(
  initial: readonly T[], options: ListOptions<T, K>,
): ListState<T, K> {
  type RecordState = { key: ListKey; row: T; mirror: Row; committed: Row; signals: Map<string, FieldSlot> };
  let records: RecordState[] = [];
  let byKey = new Map<ListKey, RecordState>();
  const binding = bindList<T, K>(() => [], options);
  const definition = definitions.get(binding)!;
  const keyField = definition.key;
  const pending = new Map<object, RowChange>();
  const arm = { current: false };
  const [tick, setTick] = createSignal(0);
  const ownedRows: OwnedRows = {
    pending, tick, arm, connected: false,
    wake(row, change) {
      const prev = pending.get(row);
      if (!prev || change.full) pending.set(row, change.full ? { ...change, delta: change.mirror } : change);
      else Object.assign(prev.delta, change.delta);
      if (!arm.current) { arm.current = true; setTick(n => n + 1); }
    },
  };
  definition.ownedRows = ownedRows;
  if (getOwner()) createEffect(tick, {
    effect() {
      arm.current = false;
      if (ownedRows.connected) return;
      for (const change of pending.values()) publishChange(change);
      pending.clear();
    },
    error(error) { throw error; },
  });
  function checked(values: readonly T[], existing = new Set<ListKey>()) {
    if (!Array.isArray(values)) throw new TypeError('List source must be an array');
    return Array.from(values, value => {
      const row = snapshot(value) as T;
      const key = rowKey(row, keyField);
      if (existing.has(key)) throw new TypeError(`Duplicate list key: ${String(key)}`);
      existing.add(key);
      return { key, row };
    });
  }
  function make(key: ListKey, value: T): RecordState {
    const mirror = value as unknown as Row;
    const committed = isolate(mirror);
    const { proxy, signals } = trackRow(committed);
    return { key, row: proxy as T, mirror, committed, signals };
  }
  function syncMirror(mirror: Row, row: Row) {
    for (const name of Object.keys(mirror)) if (!Object.prototype.hasOwnProperty.call(row, name)) delete mirror[name];
    for (const name of Object.keys(row)) mirror[name] = row[name];
  }
  function publish() { setRows(Object.freeze(records.map(record => record.row))); }
  function replace(values: readonly T[]) {
    // Validate everything before changing membership.
    const incoming = checked(values);
    const next = incoming.map(({ key, row }) => byKey.get(key) ?? make(key, row));
    incoming.forEach(({ row }, i) => {
      if (!byKey.has(next[i].key)) return;
      const record = next[i];
      syncMirror(record.mirror, row as unknown as Row);
      ownedRows.wake(record.row, {
        full: true, delta: record.mirror, mirror: record.mirror, committed: record.committed, signals: record.signals,
      });
    });
    records = next;
    byKey = new Map(next.map(record => [record.key, record]));
    publish();
  }
  records = checked(initial).map(({ key, row }) => make(key, row));
  byKey = new Map(records.map(record => [record.key, record]));
  const [rows, setRows] = createSignal<readonly T[]>(Object.freeze(records.map(record => record.row)));
  definition.source = rows;
  return Object.assign(binding, {
    rows: rows as unknown as Accessor<readonly ReadonlyRow<T>[]>,
    update(key: T[K] & ListKey, patch: Partial<Omit<T, K>> | ((row: ReadonlyRow<T>) => Partial<Omit<T, K>>)) {
      const record = byKey.get(key);
      if (!record) return false;
      // A functional patch sees pending writes. Validate the patch before changing the row.
      const value = typeof patch === 'function' ? patch(patchView(record.mirror) as ReadonlyRow<T>) : patch;
      if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('List update must return an object patch');
      const delta = copyPatch(value);
      if (Object.prototype.hasOwnProperty.call(delta, keyField) && delta[keyField] !== key) {
        throw new TypeError('List update cannot change its key; use replace');
      }
      Object.assign(record.mirror, delta);
      ownedRows.wake(record.row, {
        full: false, delta, mirror: record.mirror, committed: record.committed, signals: record.signals,
      });
      return true;
    },
    replace,
    append(...values: T[]) {
      const incoming = checked(values, new Set(byKey.keys())).map(({ key, row }) => make(key, row));
      if (!incoming.length) return;
      records = records.concat(incoming);
      for (const record of incoming) byKey.set(record.key, record);
      publish();
    },
    remove(key: T[K] & ListKey) {
      if (!byKey.delete(key)) return false;
      records = records.filter(record => record.key !== key);
      publish();
      return true;
    },
  });
}

/** Each list owns a channel; structure changes invalidate every old child path. */
function connectDefinition(name: string | (() => string), definition: Definition, bridge: Bridge, report: (error: unknown) => void,
  immediate = false): void {
  const { source, key, fields } = definition;
  const owner = getOwner();
  type Values = ValueSnapshot[];
  type Entry = { row: object; key: ListKey; index: number; initial: boolean; values?: Values; dispose(): void };
  let entries: Entry[] = [];
  let byKey = new Map<ListKey, Entry>();
  let dirty = new Set<Entry>();
  let version = 0;
  let acknowledgedVersion = -1;
  let acknowledged = new Map<Entry, Values>();
  let fallback: Values[] | undefined;
  let valid = true;
  let active = true;
  let invalidRows = 0;
  let waitingRows = 0;
  const pathSafe = fields.every(isPathKey);
  const ownedRows = definition.ownedRows;
  if (ownedRows) ownedRows.connected = true;
  const byRow = new WeakMap<object, Entry>();
  const fieldAt = new Map(fields.map((field, index) => [field, index]));
  const nullValue: ValueSnapshot = { data: null, encoded: '' };
  // Scalars compare by value. Objects still use their JSON text.
  const packValue = (value: unknown): ValueSnapshot => {
    if (value === undefined || value === null) return nullValue;
    if (typeof value === 'string' || typeof value === 'boolean') return { data: value, encoded: '' };
    if (typeof value === 'number' && Number.isFinite(value)) return { data: value, encoded: '' };
    const data = snapshot(value);
    return { data, encoded: JSON.stringify(data) };
  };
  const changedValue = (next: ValueSnapshot, prev: ValueSnapshot | undefined): boolean => {
    if (!prev || next.encoded !== prev.encoded) return true;
    if (next.encoded !== '') return false;
    return !(Object.is(next.data, prev.data) || (next.data === 0 && prev.data === 0));
  };
  const packRow = (row: object): Values => {
    const values = new Array<ValueSnapshot>(fields.length);
    const source = rawRows.get(row) ?? (row as Row);
    for (let i = 0; i < fields.length; i++) values[i] = packValue(source[fields[i]!]);
    return values;
  };
  const readFields = (row: object): Values => fields.map(field => packValue(trackDeep((row as Row)[field])));
  const object = (values: Values): Row => {
    const row: Row = {};
    for (let i = 0; i < fields.length; i++) row[fields[i]!] = values[i].data;
    return row;
  };
  const channel: Channel = {
    waiting: () => active && valid && waitingRows > 0,
    prepare() {
      if (!active || !valid) return;
      const path = typeof name === 'function' ? name() : name;
      if (version !== acknowledgedVersion) {
        if (invalidRows) return;
        const sentVersion = version;
        const sent = entries.map(entry => [entry, entry.values!] as const);
        const data = (fallback ?? sent.map(([, values]) => values)).map(object);
        dirty.clear();
        return {
          patch: { [path]: data },
          acknowledge() { acknowledgedVersion = sentVersion; acknowledged = new Map(sent); },
          failed() { acknowledgedVersion = -1; },
        };
      }
      const patch: Record<string, unknown> = Object.create(null);
      const sent = new Map<Entry, Values>();
      for (const entry of dirty) {
        if (!entry.values) continue;
        const before = acknowledged.get(entry);
        for (let i = 0; i < fields.length; i++) {
          if (changedValue(entry.values[i], before?.[i])) {
            patch[`${path}[${entry.index}].${fields[i]}`] = entry.values[i].data;
            sent.set(entry, entry.values);
          }
        }
      }
      dirty.clear();
      if (!sent.size) return;
      return {
        patch,
        acknowledge() { for (const [entry, values] of sent) acknowledged.set(entry, values); },
        // Native might have applied data before throwing. A full retry repairs it.
        failed() { acknowledgedVersion = -1; },
      };
    },
  };
  function applyDelta(entry: Entry, change: RowChange): boolean {
    const current = entry.values;
    if (!current) return false;
    let values = current;
    let touched = false;
    const writeAt = (index: number, value: unknown) => {
      const next = packValue(value);
      if (!changedValue(next, values[index])) return;
      if (!touched) { values = current.slice(); touched = true; }
      values[index] = next;
    };
    if (change.full) for (let i = 0; i < fields.length; i++) writeAt(i, change.mirror[fields[i]!]);
    else for (const field of Object.keys(change.delta)) {
      const index = fieldAt.get(field);
      if (index !== undefined) writeAt(index, change.delta[field]);
    }
    if (!touched) return false;
    entry.values = values;
    dirty.add(entry);
    return true;
  }
  function applyPending(final: boolean): boolean {
    if (!ownedRows?.pending.size) return false;
    const queued = [...ownedRows.pending];
    ownedRows.pending.clear();
    ownedRows.arm.current = false;
    let changed = false;
    for (const [proxy, change] of queued) {
      const entry = byRow.get(proxy);
      if (!entry?.values) {
        if (!final) ownedRows.pending.set(proxy, change);
        continue;
      }
      publishChange(change);
      if (applyDelta(entry, change)) changed = true;
    }
    return changed;
  }
  let sawStructure = false;
  if (ownedRows) createEffect(ownedRows.tick, {
    effect() { if (active && applyPending(false)) bridge.submit(channel); },
    error: report,
  });
  function clear() {
    for (const entry of entries) entry.dispose();
    entries = [];
    byKey.clear();
    dirty.clear();
    invalidRows = 0;
    waitingRows = 0;
  }
  onCleanup(() => {
    active = false;
    if (ownedRows) ownedRows.connected = false;
    clear();
    acknowledged.clear();
  });
  observeBinding(() => {
    const rows = source();
    if (!Array.isArray(rows)) throw new TypeError('List source must be an array');
    const seen = new Set<ListKey>();
    let duplicate = false;
    const structure = Array.from(rows, row => {
      const id = rowKey(row, key);
      if (seen.has(id)) duplicate = true;
      seen.add(id);
      return { row, key: id };
    });
    return { structure, full: duplicate || !pathSafe ? Array.from(rows, readFields) : undefined };
  }, ({ structure, full }) => {
    valid = true;
    if (full) {
      clear(); fallback = full; version++;
    } else {
      let changed = !!fallback || entries.length !== structure.length;
      fallback = undefined;
      const next = structure.map(({ row, key: id }, index) => {
        let entry = byKey.get(id);
        if (!entry || entry.row !== row) {
          if (ownedRows) {
            const target: Entry = {
              row, key: id, index, initial: false, values: untrack(() => packRow(row)),
              dispose() { byRow.delete(row); },
            };
            byRow.set(row, target);
            entry = target;
          } else {
            entry = { row, key: id, index, initial: true, dispose() {} };
            const target = entry;
            invalidRows++;
            waitingRows++;
            runWithOwner(owner, () => createRoot(dispose => {
              target.dispose = dispose;
              observeBinding(() => readFields(row), values => {
                if (target.initial) { target.initial = false; waitingRows--; }
                if (!target.values) invalidRows--;
                target.values = values;
                dirty.add(target);
                bridge.submit(channel);
              }, error => {
                if (target.initial) { target.initial = false; waitingRows--; }
                if (target.values) invalidRows++;
                target.values = undefined;
                dirty.delete(target);
                report(error);
              }, immediate);
            }));
          }
        }
        if (entries[index] !== entry) changed = true;
        entry.index = index;
        return entry;
      });
      const kept = new Set(next);
      for (const entry of entries) if (!kept.has(entry)) {
        if (!entry.values) invalidRows--;
        if (entry.initial) waitingRows--;
        entry.dispose(); dirty.delete(entry);
      }
      entries = next;
      byKey = new Map(entries.map(entry => [entry.key, entry]));
      if (changed) version++;
      if (ownedRows && (!immediate || sawStructure)) applyPending(true);
      sawStructure = true;
    }
    bridge.submit(channel);
  }, error => { valid = false; report(error); }, immediate);
}
