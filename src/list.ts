import {
  createEffect, createRoot, createSignal, createStore, deep, getOwner, onCleanup, runWithOwner,
  type Accessor,
} from '@solidjs/signals';
import type { Bridge, Channel } from './bridge.js';
import { isPathKey, snapshot, unsafeNames, valueSnapshot, type ValueSnapshot } from './json.js';

export type ListKey = string | number;
type ReadonlyRow<T> = T extends object ? { readonly [P in keyof T]: ReadonlyRow<T[P]> } : T;
export interface ListOptions<T, K extends keyof T & string> {
  key: K;
  /** Top-level displayed fields; key is included automatically. */
  fields: readonly (keyof T & string)[];
}
const listBrand: unique symbol = Symbol('solid-mini.list');
export interface ListBinding { readonly [listBrand]: true }
export interface ListState<T extends object, K extends keyof T & string> extends ListBinding {
  rows: Accessor<readonly ReadonlyRow<T>[]>;
  /** Functional patches compose even before Solid flushes. Keys cannot change. */
  update(key: T[K] & ListKey, patch: Partial<Omit<T, K>> | ((row: ReadonlyRow<T>) => Partial<Omit<T, K>>)): boolean;
  replace(rows: readonly T[]): void;
  append(...rows: T[]): void;
  remove(key: T[K] & ListKey): boolean;
}
type Row = Record<string, unknown>;
interface Definition { source: Accessor<readonly object[]>; key: string; fields: readonly string[] }
const definitions = new WeakMap<ListBinding, Definition>();

function rowKey(row: object, key: string): ListKey {
  if (!row || typeof row !== 'object' || Array.isArray(row)) throw new TypeError('List rows must be objects');
  const proto = Object.getPrototypeOf(row);
  if (proto !== Object.prototype && proto !== null) throw new TypeError('List rows must be plain objects');
  const value = (row as Row)[key];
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
  const binding: ListBinding = { [listBrand]: true };
  definitions.set(binding, { source, key: options.key, fields: [...new Set([options.key, ...options.fields])] });
  return binding;
}

/** Own independent row stores and key lookup; business code never manages setters or indices. */
export function createList<T extends object, K extends keyof T & string>(
  initial: readonly T[], options: ListOptions<T, K>,
): ListState<T, K> {
  type RecordState = { key: ListKey; row: T; write: (fn: (draft: T) => T | void) => void };
  let records: RecordState[] = [];
  let byKey = new Map<ListKey, RecordState>();
  const binding = bindList<T, K>(() => [], options);
  const keyField = definitions.get(binding)!.key;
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
    const [row, write] = createStore<Row>(value as Row);
    return { key, row: row as T, write: fn => write(draft => fn(draft as T) as Row | void) };
  }
  function publish() { setRows(Object.freeze(records.map(record => record.row))); }
  function replace(values: readonly T[]) {
    // Validate everything before changing either stores or membership.
    const incoming = checked(values);
    const next = incoming.map(({ key, row }) => byKey.get(key) ?? make(key, row));
    incoming.forEach(({ row }, i) => { if (byKey.has(next[i].key)) next[i].write(() => row); });
    records = next;
    byKey = new Map(next.map(record => [record.key, record]));
    publish();
  }
  records = checked(initial).map(({ key, row }) => make(key, row));
  byKey = new Map(records.map(record => [record.key, record]));
  const [rows, setRows] = createSignal<readonly T[]>(Object.freeze(records.map(record => record.row)));
  definitions.get(binding)!.source = rows;
  return Object.assign(binding, {
    rows: rows as unknown as Accessor<readonly ReadonlyRow<T>[]>,
    update(key: T[K] & ListKey, patch: Partial<Omit<T, K>> | ((row: ReadonlyRow<T>) => Partial<Omit<T, K>>)) {
      const record = byKey.get(key);
      if (!record) return false;
      record.write(draft => {
        // A functional patch sees pending writes, but receives an isolated
        // snapshot. Validate the entire patch before mutating the actual draft.
        const value = typeof patch === 'function' ? patch(snapshot(draft) as ReadonlyRow<T>) : patch;
        if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('List update must return an object patch');
        const delta = snapshot(value) as Row;
        if (Object.prototype.hasOwnProperty.call(delta, keyField) && delta[keyField] !== key) {
          throw new TypeError('List update cannot change its key; use replace');
        }
        Object.assign(draft, delta);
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

export function checkList(binding: ListBinding): void {
  if (!definitions.has(binding)) throw new TypeError('lists bindings must come from createList or bindList');
}

/** Each list owns a channel; structure changes invalidate every old child path. */
export function connectList(name: string, binding: ListBinding, bridge: Bridge, report: (error: unknown) => void): void {
  const { source, key, fields } = definitions.get(binding)!;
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
  const readFields = (row: object): Values => fields.map(field => valueSnapshot(snapshot(deep((row as Row)[field]))));
  const object = (values: Values): Row => Object.fromEntries(fields.map((field, i) => [field, values[i].data]));
  const channel: Channel = {
    waiting: () => active && valid && waitingRows > 0,
    prepare() {
      if (!active || !valid) return;
      if (version !== acknowledgedVersion) {
        if (invalidRows) return;
        const sentVersion = version;
        const sent = entries.map(entry => [entry, entry.values!] as const);
        const data = (fallback ?? sent.map(([, values]) => values)).map(object);
        dirty.clear();
        return {
          patch: { [name]: data },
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
          if (entry.values[i].encoded !== before?.[i].encoded) {
            patch[`${name}[${entry.index}].${fields[i]}`] = entry.values[i].data;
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
  function clear() {
    for (const entry of entries) entry.dispose();
    entries = [];
    byKey.clear();
    dirty.clear();
    invalidRows = 0;
    waitingRows = 0;
  }
  onCleanup(() => { active = false; clear(); acknowledged.clear(); });
  createEffect(() => {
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
  }, {
    effect({ structure, full }) {
      valid = true;
      if (full) {
        clear(); fallback = full; version++;
      } else {
        let changed = !!fallback || entries.length !== structure.length;
        fallback = undefined;
        const next = structure.map(({ row, key: id }, index) => {
          let entry = byKey.get(id);
          if (!entry || entry.row !== row) {
            entry = { row, key: id, index, initial: true, dispose() {} };
            const target = entry;
            invalidRows++;
            waitingRows++;
            runWithOwner(owner, () => createRoot(dispose => {
              target.dispose = dispose;
              createEffect(() => readFields(row), {
                effect(values) {
                  if (target.initial) { target.initial = false; waitingRows--; }
                  if (!target.values) invalidRows--;
                  target.values = values;
                  dirty.add(target);
                  bridge.submit(channel);
                },
                error(error) {
                  if (target.initial) { target.initial = false; waitingRows--; }
                  if (target.values) invalidRows++;
                  target.values = undefined;
                  dirty.delete(target);
                  report(error);
                },
              });
            }));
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
      }
      bridge.submit(channel);
    },
    error(error) { valid = false; report(error); },
  });
}
