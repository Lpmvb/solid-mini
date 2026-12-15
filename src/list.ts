import {
  createEffect, createRoot, createSignal, getObserver, getOwner, onCleanup, runWithOwner, untrack,
  type Accessor,
} from '@solidjs/signals';
import type { Bridge, Channel } from './bridge.js';
import { observeBinding, trackDeep } from './binding.js';
import { createListBinding, type ListBinding } from './list-binding.js';
import { isPathKey, snapshot, unsafeNames } from './json.js';

export type { ListBinding } from './list-binding.js';
export { connectList } from './list-binding.js';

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
  /** One pass over every row. A returned patch is applied; `undefined` skips that row. */
  updateAll(patch: (row: ReadonlyRow<T>, index: number) => Partial<Omit<T, K>> | void): void;
  /** Current rows without subscribing. Sees pending mirror writes, not the committed view. */
  peekRows(): readonly ReadonlyRow<T>[];
  /** Committed rows. Tracks structural changes and hides writes until Solid flushes them. */
  committedRows(): readonly ReadonlyRow<T>[];
  /**
   * A cursor private to this caller. `null` means the whole list changed since the
   * cursor was created or last saw a structural edit; otherwise the indexes written
   * since this caller's previous read. Other cursors keep their own updates.
   */
  subscribeChanges(): () => number[] | null;
  /**
   * Same contract as `subscribeChanges`, keyed by the current owner so existing
   * callers do not share one destructive buffer.
   */
  takeChanges(): number[] | null;
  /** Alias of `updateAll`: one loop, one dirty tick, no per-row lookup. */
  batchUpdate(patch: (row: ReadonlyRow<T>, index: number) => Partial<Omit<T, K>> | void): void;
  replace(rows: readonly T[]): void;
  append(...rows: T[]): void;
  remove(key: T[K] & ListKey): boolean;
}
type Row = Record<string, unknown>;
type FieldSlot = { read: Accessor<unknown>; write: (value: unknown) => void };
interface RowChange { full: boolean; delta: Row; mirror: Row; committed: Row; signals?: Map<string, FieldSlot> }
interface OwnedRows {
  tick: Accessor<number>;
  arm: { current: boolean };
  connected: boolean;
  pull(visit: (row: object, change: RowChange) => void): void;
  requeue(row: object): void;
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
const signalsByRow = new WeakMap<object, Map<string, FieldSlot>>();
const scalarOf = (value: unknown): boolean => value === null || value === undefined
  || typeof value === 'string' || typeof value === 'boolean'
  || (typeof value === 'number' && Number.isFinite(value));
const sameScalar = (a: unknown, b: unknown) => Object.is(a, b) || (a === 0 && b === 0);
function jsonField(value: unknown): unknown {
  if (value === undefined || value === null) return null;
  if (typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new TypeError('Data bindings must contain JSON values');
    return value;
  }
  if (typeof value === 'object') return snapshot(value);
  throw new TypeError('Data bindings must contain JSON values');
}

function isolate(row: Row): Row {
  const copy: Row = {};
  for (const key of Object.keys(row)) {
    const value = row[key];
    copy[key] = scalarOf(value) ? value ?? null : snapshot(value);
  }
  return copy;
}
/** The update callback never receives the live mirror. A write throws in every build and cannot land. */
function rowView(mirror: Row): ReadonlyRow<object> {
  return new Proxy(mirror, {
    set() { throw new TypeError('List row is readonly in update; return a patch'); },
  }) as ReadonlyRow<object>;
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
  signalsByRow.set(committed, signals);
  return { proxy, signals };
}
function publishChange(change: RowChange) {
  const { full, delta, mirror, committed } = change;
  const signals = signalsByRow.get(committed);
  if (full) {
    for (const key of Object.keys(committed)) if (!Object.prototype.hasOwnProperty.call(mirror, key)) {
      delete committed[key];
      signals?.get(key)?.write(undefined);
    }
    for (const key of Object.keys(mirror)) {
      if (Object.is(committed[key], mirror[key])) continue;
      committed[key] = mirror[key];
      signals?.get(key)?.write(mirror[key]);
    }
    return;
  }
  for (const key of Object.keys(delta)) {
    if (Object.is(committed[key], delta[key])) continue;
    committed[key] = delta[key];
    signals?.get(key)?.write(delta[key]);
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
  type Slot = RowChange & { queued: boolean; applying: boolean };
  type RecordState = { key: ListKey; index: number; mirror: Row; committed: Row; slot?: Slot; proxy?: T };
  let records: RecordState[] = [];
  let byKey = new Map<ListKey, RecordState>();
  const byCommitted = new WeakMap<object, RecordState>();
  const binding = bindList<T, K>(() => [], options);
  const definition = definitions.get(binding)!;
  const keyField = definition.key;
  let queue: RecordState[] = [];
  let queueSpare: RecordState[] = [];
  const arm = { current: false };
  const [tick, setTick] = createSignal(0);
  const scratchKeys: string[] = [];
  const scratchVals: unknown[] = [];
  let scratchDepth = 0;
  function slotOf(record: RecordState): Slot {
    return record.slot ??= {
      full: false, delta: {}, mirror: record.mirror, committed: record.committed, queued: false, applying: false,
    };
  }
  function enqueue(record: RecordState, full: boolean) {
    const slot = slotOf(record);
    if (slot.applying) {
      slot.delta = {};
      slot.full = full;
    } else if (!slot.queued) {
      if (slot.delta !== slot.mirror) for (const name in slot.delta) delete slot.delta[name];
      else slot.delta = {};
      slot.full = full;
    } else if (full) slot.full = true;
    if (!slot.queued) { slot.queued = true; queue.push(record); }
    if (!arm.current) { arm.current = true; setTick(n => n + 1); }
  }
  const ownedRows: OwnedRows = {
    tick, arm, connected: false,
    pull(visit) {
      const batch = queue;
      queue = queueSpare;
      queueSpare = batch;
      arm.current = false;
      for (const record of batch) {
        const slot = record.slot!;
        const change: RowChange = { full: slot.full, delta: slot.delta, mirror: slot.mirror, committed: slot.committed };
        slot.queued = false;
        slot.applying = true;
        visit(record.committed, change);
        slot.applying = false;
      }
      batch.length = 0;
    },
    requeue(row) {
      const record = byCommitted.get(row);
      const slot = record?.slot;
      if (!record || !slot || slot.queued) return;
      slot.queued = true;
      queue.push(record);
    },
  };
  definition.ownedRows = ownedRows;
  if (getOwner()) createEffect(tick, {
    effect() {
      if (ownedRows.connected) return;
      ownedRows.pull((_row, change) => { publishChange(change); });
    },
    error(error) { throw error; },
  });
  function checked(values: readonly T[], occupied?: { has(key: ListKey): boolean }) {
    if (!Array.isArray(values)) throw new TypeError('List source must be an array');
    const batch = new Set<ListKey>();
    return Array.from(values, value => {
      const row = snapshot(value) as T;
      const key = rowKey(row, keyField);
      if (batch.has(key) || occupied?.has(key)) throw new TypeError(`Duplicate list key: ${String(key)}`);
      batch.add(key);
      return { key, row };
    });
  }
  function make(key: ListKey, value: T): RecordState {
    const mirror = value as unknown as Row;
    const committed = isolate(mirror);
    const record: RecordState = { key, index: 0, mirror, committed };
    byCommitted.set(committed, record);
    return record;
  }
  function ensureProxy(record: RecordState): T {
    if (!record.proxy) {
      const tracked = trackRow(record.committed);
      record.proxy = tracked.proxy as T;
    }
    return record.proxy;
  }
  function syncMirror(mirror: Row, row: Row) {
    for (const name of Object.keys(mirror)) if (!Object.prototype.hasOwnProperty.call(row, name)) delete mirror[name];
    for (const name of Object.keys(row)) mirror[name] = row[name];
  }
  let committedView: readonly T[] = [];
  let mirrorView: readonly T[] = [];
  let proxyView: readonly T[] | undefined;
  function project() {
    for (let i = 0; i < records.length; i++) records[i]!.index = i;
    committedView = Object.freeze(records.map(record => record.committed as unknown as T));
    mirrorView = Object.freeze(records.map(record => record.mirror as unknown as T));
    // A new array identity is the structural signal. Reusing the proxy would
    // make createMemo(() => list.rows()) and <For each={list.rows()}> skip the edit.
    proxyView = undefined;
  }
  const [version, setVersion] = createSignal(0);
  const [revision, setRevision] = createSignal(0);
  const DISPOSED = 1 << 6;
  type CursorOwner = NonNullable<ReturnType<typeof getOwner>>;
  interface ChangeCursor { structural: boolean; indexes: number[]; owner: CursorOwner | null }
  const subscribers = new Set<ChangeCursor>();
  const cursors = new WeakMap<object, ChangeCursor>();
  let bareCursor: ChangeCursor | undefined;
  function openCursor(owner: CursorOwner | null = null): ChangeCursor {
    const cursor: ChangeCursor = { structural: true, indexes: [], owner };
    subscribers.add(cursor);
    return cursor;
  }
  function closeCursor(cursor: ChangeCursor) {
    subscribers.delete(cursor);
    cursor.indexes = [];
  }
  function readCursor(cursor: ChangeCursor): number[] | null {
    revision();
    if (cursor.structural) {
      cursor.structural = false;
      cursor.indexes = [];
      return null;
    }
    const dirty = cursor.indexes;
    cursor.indexes = [];
    return dirty;
  }
  function publish() {
    project();
    if (subscribers.size) {
      for (const cursor of subscribers) {
        cursor.structural = true;
        cursor.indexes = [];
      }
      setRevision(n => n + 1);
    }
    setVersion(n => n + 1);
  }
  function noteIndex(index: number) {
    if (!subscribers.size) return;
    for (const cursor of subscribers) {
      if (cursor.owner && (cursor.owner._flags & DISPOSED)) {
        cursors.delete(cursor.owner);
        closeCursor(cursor);
        continue;
      }
      if (!cursor.structural) cursor.indexes.push(index);
    }
    if (subscribers.size) setRevision(n => n + 1);
  }
  function readPatch(value: object, keys: string[], vals: unknown[]) {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      const copied = snapshot(value) as Row;
      for (const name of Object.keys(copied)) { keys.push(name); vals.push(copied[name]); }
      return;
    }
    for (const name of Object.keys(value)) {
      if (unsafeNames.has(name)) throw new TypeError(`Unsafe data key: ${name}`);
      const item = (value as Row)[name];
      let stored: unknown;
      if (item === undefined || item === null) stored = null;
      else if (typeof item === 'string' || typeof item === 'boolean') stored = item;
      else if (typeof item === 'number') {
        if (!Number.isFinite(item)) throw new TypeError('Data bindings must contain JSON values');
        stored = item;
      } else if (typeof item === 'object') stored = snapshot(item);
      else throw new TypeError('Data bindings must contain JSON values');
      keys.push(name);
      vals.push(stored);
    }
  }
  function writePatch(record: RecordState, value: object) {
    // A nested update keeps its own arrays and never touches the outer scratch.
    const shared = scratchDepth === 0;
    const keys = shared ? scratchKeys : [];
    const vals = shared ? scratchVals : [];
    scratchDepth++;
    try {
      readPatch(value, keys, vals);
      for (let i = 0; i < keys.length; i++) {
        if (keys[i] === keyField && vals[i] !== record.key) throw new TypeError('List update cannot change its key; use replace');
      }
      const slot = slotOf(record);
      if (slot.applying) {
        slot.delta = {};
        slot.full = false;
        if (!slot.queued) { slot.queued = true; queue.push(record); }
      } else if (!slot.queued) {
        for (const name in slot.delta) delete slot.delta[name];
        slot.full = false;
        slot.queued = true;
        queue.push(record);
      }
      for (let i = 0; i < keys.length; i++) {
        const name = keys[i]!, stored = vals[i];
        record.mirror[name] = stored;
        slot.delta[name] = stored;
      }
      if (!arm.current) { arm.current = true; setTick(n => n + 1); }
      noteIndex(record.index);
    } finally {
      if (shared) {
        scratchKeys.length = 0;
        scratchVals.length = 0;
      }
      scratchDepth--;
    }
  }
  function replace(values: readonly T[]) {
    // Validate everything before changing membership.
    const incoming = checked(values);
    const next = incoming.map(({ key, row }) => byKey.get(key) ?? make(key, row));
    incoming.forEach(({ row }, i) => {
      if (!byKey.has(next[i].key)) return;
      const record = next[i];
      syncMirror(record.mirror, row as unknown as Row);
      enqueue(record, true);
    });
    records = next;
    byKey = new Map(next.map(record => [record.key, record]));
    publish();
  }
  records = checked(initial).map(({ key, row }) => make(key, row));
  byKey = new Map(records.map(record => [record.key, record]));
  project();
  definition.source = () => { version(); return committedView; };
  function rowIndex(rows: readonly RecordState[], key: unknown): number | undefined {
    if (typeof key !== 'string') return;
    const index = Number(key);
    if (Number.isInteger(index) && index >= 0 && index < rows.length && String(index) === key) return index;
  }
  function rows() {
    version();
    // A new proxy per structural edit. It keeps the records array from this
    // edit, so a caller who stored the previous view does not see later appends.
    if (!proxyView) {
      const snap = records;
      proxyView = new Proxy([] as T[], {
        get(target, key, receiver) {
          if (key === 'length') return snap.length;
          const index = rowIndex(snap, key);
          if (index !== undefined) return ensureProxy(snap[index]!);
          return Reflect.get(target, key, receiver);
        },
        has(_target, key) {
          if (key === 'length') return true;
          return rowIndex(snap, key) !== undefined;
        },
        ownKeys() {
          const keys = ['length'];
          for (let i = 0; i < snap.length; i++) keys.push(String(i));
          return keys;
        },
        getOwnPropertyDescriptor(_target, key) {
          if (key === 'length') {
            return { value: snap.length, writable: true, enumerable: false, configurable: false };
          }
          const index = rowIndex(snap, key);
          if (index === undefined) return;
          return { value: ensureProxy(snap[index]!), writable: false, enumerable: true, configurable: true };
        },
        set() { return false; },
        defineProperty() { return false; },
        deleteProperty() { return false; },
      }) as unknown as readonly T[];
    }
    return proxyView;
  }
  function publishQueued() {
    if (ownedRows.connected) {
      for (const record of queue) {
        const slot = record.slot;
        if (slot) publishChange({ full: slot.full, delta: slot.delta, mirror: slot.mirror, committed: slot.committed });
      }
      return;
    }
    if (!arm.current && !queue.length) return;
    ownedRows.pull((_row, change) => { publishChange(change); });
  }
  function committedRows() {
    version();
    // Memos run before the commit effect. A tracked read publishes queued writes
    // first; an untracked read before flush still sees the previous commit.
    if (getObserver()) untrack(publishQueued);
    return committedView;
  }
  function subscribeChanges() {
    const cursor = openCursor(getOwner());
    const owner = cursor.owner;
    // A component root does not re-run, so this cleanup is disposal only.
    if (owner) runWithOwner(owner, () => onCleanup(() => {
      cursors.delete(owner);
      closeCursor(cursor);
    }));
    return () => readCursor(cursor);
  }
  function takeChanges() {
    const owner = getOwner();
    if (!owner) {
      bareCursor ??= openCursor(null);
      return readCursor(bareCursor);
    }
    // The caller's computation re-runs its cleanups. Keep the cursor on the owner
    // instead of registering one that would reset every read.
    let cursor = cursors.get(owner);
    if (!cursor) {
      cursor = openCursor(owner);
      cursors.set(owner, cursor);
    }
    return readCursor(cursor);
  }
  function updateAll(patch: (row: ReadonlyRow<T>, index: number) => Partial<Omit<T, K>> | void) {
    for (let i = 0; i < records.length; i++) {
      const record = records[i]!;
      const value = patch(rowView(record.mirror) as ReadonlyRow<T>, i);
      if (value == null) continue;
      if (typeof value !== 'object' || Array.isArray(value)) throw new TypeError('List update must return an object patch');
      writePatch(record, value);
    }
  }
  return Object.assign(binding, {
    rows: rows as unknown as Accessor<readonly ReadonlyRow<T>[]>,
    update(key: T[K] & ListKey, patch: Partial<Omit<T, K>> | ((row: ReadonlyRow<T>) => Partial<Omit<T, K>>)) {
      const record = byKey.get(key);
      if (!record) return false;
      // A functional patch sees pending writes on the mirror. Validate before committing them.
      const value = typeof patch === 'function' ? patch(rowView(record.mirror) as ReadonlyRow<T>) : patch;
      if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('List update must return an object patch');
      writePatch(record, value);
      return true;
    },
    updateAll,
    batchUpdate: updateAll,
    peekRows: () => mirrorView as readonly ReadonlyRow<T>[],
    committedRows: committedRows as unknown as ListState<T, K>['committedRows'],
    subscribeChanges,
    takeChanges,
    replace,
    append(...values: T[]) {
      const incoming = checked(values, byKey).map(({ key, row }) => make(key, row));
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
  type Ack = { values: unknown[]; encoded?: (string | undefined)[] };
  type Entry = {
    row: object; key: ListKey; index: number; initial: boolean;
    values?: unknown[]; encoded?: (string | undefined)[]; dispose(): void;
    ackValues?: unknown[]; ackEncoded?: (string | undefined)[];
  };
  let entries: Entry[] = [];
  let byKey = new Map<ListKey, Entry>();
  let dirty = new Set<Entry>();
  let version = 0;
  let acknowledgedVersion = -1;
  let appendFrom = -1;
  let appendVersion = -1;
  let fallback: Ack[] | undefined;
  let valid = true;
  let active = true;
  let invalidRows = 0;
  let waitingRows = 0;
  const pathSafe = fields.every(isPathKey);
  const ownedRows = definition.ownedRows;
  if (ownedRows) ownedRows.connected = true;
  const byRow = new WeakMap<object, Entry>();
  const fieldAt = new Map(fields.map((field, index) => [field, index]));
  const packRow = (row: object): Ack => {
    const values = new Array<unknown>(fields.length);
    let encoded: (string | undefined)[] | undefined;
    const source = rawRows.get(row) ?? (row as Row);
    for (let i = 0; i < fields.length; i++) {
      const data = jsonField(source[fields[i]!]);
      values[i] = data;
      if (data !== null && typeof data === 'object') {
        encoded ??= new Array(fields.length);
        encoded[i] = JSON.stringify(data);
      }
    }
    return { values, encoded };
  };
  const readFields = (row: object): Ack => {
    const values = new Array<unknown>(fields.length);
    let encoded: (string | undefined)[] | undefined;
    for (let i = 0; i < fields.length; i++) {
      const data = jsonField(trackDeep((row as Row)[fields[i]!]));
      values[i] = data;
      if (data !== null && typeof data === 'object') {
        encoded ??= new Array(fields.length);
        encoded[i] = JSON.stringify(data);
      }
    }
    return { values, encoded };
  };
  const object = (values: unknown[]): Row => {
    const row: Row = {};
    for (let i = 0; i < fields.length; i++) row[fields[i]!] = values[i];
    return row;
  };
  const sentTriples = (): unknown[] => [];
  const recordAck = (sent: unknown[], entry: Entry): void => {
    sent.push(entry, entry.values, entry.encoded);
  };
  const commitAck = (sent: unknown[]): void => {
    for (let i = 0; i < sent.length; i += 3) {
      const entry = sent[i] as Entry;
      entry.ackValues = sent[i + 1] as unknown[];
      entry.ackEncoded = sent[i + 2] as (string | undefined)[] | undefined;
    }
  };
  const differs = (entry: Entry, index: number): boolean => {
    const next = entry.values![index];
    const ack = entry.ackValues;
    if (!ack) return true;
    const prev = ack[index];
    const nextObj = next !== null && typeof next === 'object';
    const prevObj = prev !== null && typeof prev === 'object';
    if (!nextObj && !prevObj) return !sameScalar(next, prev);
    return (nextObj ? entry.encoded?.[index] : undefined) !== (prevObj ? entry.ackEncoded?.[index] : undefined);
  };
  const channel: Channel = {
    waiting: () => active && valid && waitingRows > 0,
    prepare() {
      if (!active || !valid) return;
      const path = typeof name === 'function' ? name() : name;
      if (version !== acknowledgedVersion) {
        if (invalidRows) return;
        const sentVersion = version;
        const from = appendFrom >= 0 && appendVersion === version ? appendFrom : -1;
        let oldDirty = false;
        if (from > 0) {
          for (const entry of dirty) {
            if (entry.index >= from || !entry.values) continue;
            for (let i = 0; i < fields.length; i++) if (differs(entry, i)) { oldDirty = true; break; }
            if (oldDirty) break;
          }
        }
        if (from > 0 && pathSafe && !fallback && !invalidRows && !oldDirty && entries.length > from
          && entries.every(entry => entry.values)
          && entries.slice(0, from).every(entry => entry.ackValues !== undefined)) {
          const patch: Record<string, unknown> = Object.create(null);
          const sent = sentTriples();
          for (let i = from; i < entries.length; i++) {
            const entry = entries[i]!;
            patch[`${path}[${i}]`] = object(entry.values!);
            recordAck(sent, entry);
          }
          appendFrom = -1; appendVersion = -1;
          dirty.clear();
          return {
            patch,
            acknowledge() { commitAck(sent); acknowledgedVersion = sentVersion; },
            failed() { acknowledgedVersion = -1; },
          };
        }
        appendFrom = -1; appendVersion = -1;
        const data = fallback
          ? fallback.map(ack => object(ack.values))
          : entries.map(entry => object(entry.values!));
        const sent = sentTriples();
        if (!fallback) for (const entry of entries) recordAck(sent, entry);
        dirty.clear();
        return {
          patch: { [path]: data },
          acknowledge() { commitAck(sent); acknowledgedVersion = sentVersion; },
          failed() { acknowledgedVersion = -1; },
        };
      }
      const dirtyCount = dirty.size;
      // Decide a whole-table fold before allocating path strings that would be thrown away.
      if (dirtyCount > 32 && invalidRows === 0 && entries.length > 0 && dirtyCount * 2 >= entries.length) {
        let complete = true;
        for (let i = 0; i < entries.length; i++) if (!entries[i]!.values) { complete = false; break; }
        if (complete) {
          let keyBytes = 0;
          let changed = 0;
          for (const entry of dirty) {
            const indexLen = String(entry.index).length;
            for (let i = 0; i < fields.length; i++) {
              if (!differs(entry, i)) continue;
              changed++;
              keyBytes += path.length + indexLen + fields[i]!.length + 3;
            }
          }
          const rowBytes = JSON.stringify(object(entries[0]!.values!)).length + 1;
          const wholeBytes = path.length + entries.length * rowBytes;
          if (changed && keyBytes > wholeBytes) {
            const table = entries.map(entry => object(entry.values!));
            const sent = sentTriples();
            for (const entry of entries) recordAck(sent, entry);
            dirty.clear();
            return {
              patch: { [path]: table },
              acknowledge() { commitAck(sent); },
              failed() { acknowledgedVersion = -1; },
            };
          }
        }
      }
      const patch: Record<string, unknown> = Object.create(null);
      const sent = sentTriples();
      for (const entry of dirty) {
        if (!entry.values) continue;
        let touched = false;
        for (let i = 0; i < fields.length; i++) {
          if (!differs(entry, i)) continue;
          patch[`${path}[${entry.index}].${fields[i]}`] = entry.values[i];
          touched = true;
        }
        if (touched) recordAck(sent, entry);
      }
      dirty.clear();
      if (!sent.length) return;
      return {
        patch,
        acknowledge() { commitAck(sent); },
        // Native might have applied data before throwing. A full retry repairs it.
        failed() { acknowledgedVersion = -1; },
      };
    },
  };
  function applyDelta(entry: Entry, change: RowChange): boolean {
    if (!entry.values) return false;
    let touched = false;
    let values = entry.values;
    let encoded = entry.encoded;
    const writeField = (index: number, raw: unknown): void => {
      const data = jsonField(raw);
      const prev = values[index];
      const nextObj = data !== null && typeof data === 'object';
      const prevObj = prev !== null && typeof prev === 'object';
      let text: string | undefined;
      if (nextObj || prevObj) {
        text = nextObj ? JSON.stringify(data) : undefined;
        if (text === (prevObj ? encoded?.[index] : undefined)) return;
      } else if (sameScalar(prev, data)) return;
      // A frame already remembered this array. Copy before the write so acknowledgement keeps the sent baseline.
      if (!touched) {
        values = values.slice();
        encoded = encoded?.slice();
        touched = true;
      }
      values[index] = data;
      if (nextObj || encoded) {
        encoded ??= new Array(fields.length);
        encoded[index] = text;
      }
    };
    if (change.full) for (let i = 0; i < fields.length; i++) writeField(i, change.mirror[fields[i]!]);
    else for (const field of Object.keys(change.delta)) {
      const index = fieldAt.get(field);
      if (index !== undefined) writeField(index, change.delta[field]);
    }
    if (touched) { entry.values = values; entry.encoded = encoded; }
    if (!touched) return false;
    dirty.add(entry);
    return true;
  }
  function applyPending(final: boolean): boolean {
    if (!ownedRows) return false;
    let changed = false;
    ownedRows.pull((row, change) => {
      const entry = byRow.get(row);
      if (!entry?.values) {
        if (!final) ownedRows.requeue(row);
        return;
      }
      publishChange(change);
      if (applyDelta(entry, change)) changed = true;
    });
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
      appendFrom = -1; appendVersion = -1;
    } else {
      const previousEntries = entries;
      const previousVersion = version;
      const wasConfirmed = acknowledgedVersion === previousVersion;
      let changed = !!fallback || entries.length !== structure.length;
      fallback = undefined;
      const next = structure.map(({ row, key: id }, index) => {
        let entry = byKey.get(id);
        if (!entry || entry.row !== row) {
          if (ownedRows) {
            const packed = untrack(() => packRow(row));
            const target: Entry = {
              row, key: id, index, initial: false, values: packed.values, encoded: packed.encoded,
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
              observeBinding(() => readFields(row), packed => {
                if (target.initial) { target.initial = false; waitingRows--; }
                if (!target.values) invalidRows--;
                target.values = packed.values;
                target.encoded = packed.encoded;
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
      if (changed && wasConfirmed && pathSafe && previousEntries.length > 0
        && next.length > previousEntries.length
        && previousEntries.every((entry, index) => next[index] === entry)
        && previousEntries.every(entry => entry.ackValues !== undefined)) {
        appendFrom = previousEntries.length;
        appendVersion = version;
      } else {
        appendFrom = -1; appendVersion = -1;
      }
      if (ownedRows && (!immediate || sawStructure)) applyPending(true);
      sawStructure = true;
    }
    bridge.submit(channel);
  }, error => { valid = false; report(error); }, immediate);
}
