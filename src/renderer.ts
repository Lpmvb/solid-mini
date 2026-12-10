import { createEffect, createMemo, createRoot, flatten, getOwner, onCleanup, runWithOwner, untrack, type Owner } from '@solidjs/signals';
import { readsBoundary } from './solid.js';
import { observeBinding, trackDeep } from './binding.js';
import { createBridge, type Channel } from './bridge.js';
import { snapshot } from './json.js';
import { captureHostScope, definePage, defineComponent, onAttached, onNativeProps, useInstance, type ComponentOptions, type ComponentProps, type PropertyDeclaration, type MiniEvent, type Query, type RuntimeOptions } from './runtime.js';

type Read<T = unknown> = () => T;
type Handler = (event: MiniEvent) => unknown;
type EventRead = Read<Handler | null | undefined>;
type Data = Record<string, unknown>;
type RowProjection = {
  path: Read<string>;
  positions: WeakMap<Data, { index: number }>;
  updating: number;
  refresh(): void;
};
const marker = Symbol('solid-mini.template');
const textValue = (value: unknown) => typeof value === 'boolean' || value == null ? '' : value;
function scalarText(value: unknown): unknown {
  if (value != null && !['string', 'number', 'boolean'].includes(typeof value)) {
    throw new TypeError('Native property text must be text or arrays of text');
  }
  return snapshot(value);
}
function joinText(values: unknown[], seen = new Set<unknown[]>()): string {
  if (seen.has(values)) throw new TypeError('Circular data binding');
  seen.add(values);
  let text = '';
  for (const value of values) text += Array.isArray(value) ? joinText(value, seen) : textValue(scalarText(value));
  seen.delete(values);
  return text;
}
// Validated binding snapshots are replaced, never mutated: a frame may share
// them. Renderer-owned records keep changing and are copied per frame.
const leaves = new WeakSet<object>();
function detach(value: unknown): unknown {
  if (value === undefined) return null;
  if (value === null || typeof value !== 'object' || leaves.has(value)) return value;
  if (Array.isArray(value)) {
    const result = new Array(value.length);
    for (let i = 0; i < value.length; i++) result[i] = detach(value[i]);
    return result;
  }
  const result: Record<string, unknown> = {};
  for (const key of Object.keys(value)) result[key] = detach((value as Record<string, unknown>)[key]);
  return result;
}
/** Whether `snapshot(value)` would equal the already sent `sent`, without copying. */
function unchanged(value: unknown, sent: unknown): boolean {
  if (value === undefined || value === null) return sent === null;
  if (typeof value !== 'object') return value === sent;
  if (sent === null || typeof sent !== 'object') return false;
  if (Array.isArray(value)) {
    if (!Array.isArray(sent) || value.length !== sent.length) return false;
    for (let i = 0; i < value.length; i++) if (!unchanged(value[i], sent[i])) return false;
    return true;
  }
  const proto = Object.getPrototypeOf(value);
  if (Array.isArray(sent) || proto !== Object.prototype && proto !== null) return false;
  const keys = Object.keys(value);
  if (keys.length !== Object.keys(sent).length) return false;
  for (const key of keys) {
    if (!Object.prototype.hasOwnProperty.call(sent, key)
      || !unchanged((value as Data)[key], (sent as Data)[key])) return false;
  }
  return true;
}
/** Snapshot the rows of a keyed native list, reusing the sent snapshot of every row whose content is unchanged. */
function keyedRowsOf(value: unknown, rowKey: string, sent?: Map<unknown, unknown>): { rows: unknown[]; byKey: Map<unknown, unknown> } {
  const rows: unknown[] = [], byKey = new Map<unknown, unknown>();
  if (value == null || value === false) return { rows, byKey };
  if (!Array.isArray(value)) throw new TypeError('A keyed native list needs an array');
  for (let i = 0; i < value.length; i++) {
    const row = value[i] as Data | null;
    const key = row !== null && typeof row === 'object' ? row[rowKey] : undefined;
    if (typeof key !== 'string' && !(typeof key === 'number' && Number.isFinite(key))) {
      throw new TypeError(`A keyed native row needs an object with a text or number "${rowKey}"`);
    }
    if (byKey.has(key)) throw new TypeError(`Duplicate native row key: ${key}`);
    let copy = sent?.get(key);
    if (copy === undefined || !unchanged(row, copy)) leaves.add(copy = snapshot(row) as object);
    rows.push(copy);
    byKey.set(key, copy);
  }
  return { rows, byKey };
}
/** A text column is already one array of display values. Keep a number or string array as-is. */
function scalarColumn(value: unknown): unknown[] {
  if (value == null || value === false) return [];
  if (!Array.isArray(value)) throw new TypeError('A text list needs an array');
  for (let i = 0; i < value.length; i++) {
    const item = value[i];
    if (typeof item === 'string') continue;
    if (typeof item === 'number') {
      if (!Number.isFinite(item)) throw new TypeError('Data bindings must contain JSON values');
      continue;
    }
    if (item == null || typeof item === 'boolean') return scalarColumnNormalized(value);
    throw new TypeError('Native property text must be text or arrays of text');
  }
  return value;
}
function scalarColumnNormalized(value: unknown[]): unknown[] {
  const rows = new Array(value.length);
  for (let i = 0; i < value.length; i++) {
    const item = value[i];
    if (item != null && !['string', 'number', 'boolean'].includes(typeof item)) {
      throw new TypeError('Native property text must be text or arrays of text');
    }
    if (typeof item === 'number' && !Number.isFinite(item)) throw new TypeError('Data bindings must contain JSON values');
    rows[i] = textValue(item);
  }
  return rows;
}
function validateChildren(value: unknown): void {
  if (Array.isArray(value)) { value.forEach(validateChildren); return; }
  if (value && typeof value === 'object' && marker in value) return;
  if (value != null && !['string', 'number', 'boolean'].includes(typeof value)) {
    throw new TypeError('TSX children must be templates, arrays, text or accessors');
  }
  snapshot(value);
}

export interface Template {
  readonly [marker]: true;
  readonly name: string;
  readonly owner: Owner | null;
  readonly bindings: Record<string, Read>;
  readonly events: Record<string, EventRead>;
  readonly children: Record<string, Read>;
  readonly nativeText: Record<string, Read>;
  readonly nativeLists: Record<string, string>;
  /** Bindings whose value is a list of rows WXML keys by this field of each row. */
  readonly keyedRows: Record<string, string>;
  /** Bindings whose value is one column of text, rendered with wx:for. */
  readonly scalarLists: Record<string, boolean>;
  readonly nativeAttrs: Record<string, Read>;
  readonly state: Record<string, Read>;
}
/** Compiler facts about a fixed native root: literal state defaults, and whether WXML alone draws its first frame. */
export interface NativeRoot { data?: Record<string, unknown>; eager?: boolean }

/** Compiler target: static WXML plus lazy bindings, never a virtual DOM tree. */
export function template(name: string, bindings: Record<string, Read>,
  events: Record<string, EventRead>, children: Record<string, Read>,
  nativeText: Record<string, Read> = {}, nativeLists: Record<string, string> = {},
  nativeAttrs: Record<string, Read> = {}, state: Record<string, Read> = {}, keyedRows: Record<string, string> = {},
  scalarLists: Record<string, boolean> = {}): Template | Read<Template> {
  const boundary = readsBoundary();
  if (boundary) {
    children = Object.fromEntries(Object.entries(children).map(([slot, read]) => {
      const value = createMemo(read, { lazy: true });
      return [slot, () => value];
    }));
  }
  const node: Template = { [marker]: true, name, owner: getOwner(), bindings, events, children, nativeText, nativeLists, nativeAttrs, state, keyedRows, scalarLists };
  if (!boundary) return node;
  // Solid's boundaries resolve accessors, but cannot see through opaque WXML
  // records. Read their lazy slots before exposing the record to the host.
  return createMemo(() => {
    for (const slot in bindings) {
      if (slot in keyedRows) keyedRowsOf(bindings[slot]!(), keyedRows[slot]!);
      else if (slot in scalarLists) scalarColumn(bindings[slot]!());
      else snapshot(bindings[slot]!());
    }
    for (const read of Object.values(events)) {
      const value = read();
      if (value != null && typeof value !== 'function') throw new TypeError('TSX event handlers must be functions');
    }
    for (const read of Object.values(nativeText)) validateChildren(flatten(read()));
    for (const read of Object.values(nativeAttrs)) snapshot(read());
    for (const read of Object.values(state)) snapshot(read());
    for (const read of Object.values(children)) validateChildren(flatten(read()));
    return node;
  }, { lazy: true });
}

/** WXML attribute names are static; reject runtime keys outside the typed set. */
export function nativeProps(read: Read, keys: readonly string[]): Read<Record<string, unknown>> {
  const allowed = new Set(keys);
  return createMemo(() => {
    const value = read();
    if (value == null || value === false) return {};
    if (typeof value !== 'object' || Array.isArray(value)) throw new TypeError('Native spread requires an object');
    for (const key of Reflect.ownKeys(value)) {
      if (Object.prototype.propertyIsEnumerable.call(value, key) && (typeof key !== 'string' || !allowed.has(key))) {
        throw new TypeError(`Native spread has an undeclared property: ${String(key)}`);
      }
    }
    return value as Record<string, unknown>;
  }, { lazy: true });
}

export function mountPage(component: (props: { query: Query }) => unknown, options: RuntimeOptions = {}): void {
  definePage(query => render(() => component({ query }), options), options);
}

export function mountComponent<P extends Record<string, PropertyDeclaration>>(
  component: (props: ComponentProps<P>) => unknown, options: Omit<ComponentOptions<P>, 'setup'> = {}, staticRoot?: string,
  native: NativeRoot = {},
): void {
  defineComponent({ ...options, data: native.data, setup: props => render(() => component(props), options, true, staticRoot, native) });
}

function render(component: Read, options: RuntimeOptions, nativeComponent = false, staticRoot?: string, native: NativeRoot = {}) {
    const host = useInstance();
    const inScope = captureHostScope();
    const report = options.onError ?? ((error: unknown) => console.error('[solid-mini:tsx]', error));
    // A host whose WXML draws everything never needs a native request.
    let bridge: ReturnType<typeof createBridge> | undefined;
    const connected = () => bridge ??= createBridge(host, report);
    const data: Data = {};
    const pending = new Set<string>();
    const handlers = new Map<string, Handler>();
    let serial = 0;
    let active = true;
    let attached = !nativeComponent;
    // The fixed root of a native component whose first frame WXML draws from
    // properties and declared state defaults. It is sent only once it holds data.
    let eagerRoot: Data | undefined;
    // New subtrees are sent by the path that installs them; their own marks are covered.
    let building = 0;
    const readPath = (path: string): unknown => {
      let value: any = data, start = 0;
      for (let i = 0; i <= path.length; i++) {
        const code = i === path.length ? 46 : path.charCodeAt(i);
        if (code !== 46 && code !== 91 && code !== 93) continue;
        if (i > start) { if (value == null) return undefined; value = value[path.slice(start, i)]; }
        start = i + 1;
      }
      return value;
    };
    // Row arrays the host received by their own path. A projected row keeps its
    // wrapper while its node is replaced, so both identities describe a row.
    type SentRows = { rows: unknown[]; nodes: unknown[] };
    const sentLists = new Map<string, SentRows>();
    const rowsOf = (rows: unknown[]): SentRows => ({ rows: rows.slice(), nodes: rows.map(row => (row as Data | null)?.node) });
    const channel: Channel = {
      prepare() {
        if (!active || !pending.size) return;
        // Growth keeps every acknowledged row in place: send the new tail by index
        // instead of the whole list. Pending leaves of kept rows remain uncovered.
        const appended = new Map<string, SentRows>();
        let shortest = Infinity;
        for (const [path, before] of sentLists) {
          if (!pending.has(path)) continue;
          const rows = readPath(path);
          if (!Array.isArray(rows) || !before.rows.length || rows.length <= before.rows.length
            || !before.rows.every((row, index) => row === rows[index] && before.nodes[index] === (rows[index] as Data | null)?.node)) continue;
          pending.delete(path);
          for (let index = before.rows.length; index < rows.length; index++) pending.add(`${path}[${index}]`);
          appended.set(path, rowsOf(rows));
        }
        const denseLists = new Set<string>();
        if (pending.size > 1) for (const path of pending) {
          if (!path.includes('.items[')) continue;
          const match = /^(.*\.items)\[\d+\](?:\.node)?\.[vc]\d+$/.exec(path);
          if (match) denseLists.add(match[1]!);
        }
        for (const path of denseLists) {
          const rows = readPath(path) as Data[];
          // Coalesce only complete row replacements across the entire list.
          // Partial edits keep their leaf paths and never resend unrelated bindings.
          if (Array.isArray(rows) && rows.length > 1 && rows.every((row, index) => {
            const value = row.node as Data | undefined;
            const keys = Object.keys(value ?? row).filter(key => key !== 't' && key !== 'k');
            return keys.length > 0 && keys.every(key => pending.has(`${path}[${index}]${value ? '.node' : ''}.${key}`));
          })) pending.add(path);
        }
        const included: string[] = [];
        const patch: Data = {};
        for (const path of pending) if (path.length < shortest) shortest = path.length;
        for (const path of pending) {
          // Discard covered leaves before copying data. Initial mount copies the
          // root once; subsequent row edits copy only their changed bindings.
          let covered = false;
          for (let i = shortest; i < path.length; i++) {
            const code = path.charCodeAt(i);
            if ((code === 46 || code === 91) && pending.has(path.slice(0, i))) { covered = true; break; }
          }
          if (covered) continue;
          included.push(path);
          const value = readPath(path);
          if (Array.isArray(value) && path.endsWith('.items')) appended.set(path, rowsOf(value));
          patch[path] = detach(value);
        }
        pending.clear();
        // A sent ancestor replaced every list recorded below it.
        if (sentLists.size) {
          const sent = new Set(included);
          for (const path of sentLists.keys()) {
            for (let i = 0; i < path.length; i++) {
              if ((path[i] === '.' || path[i] === '[') && sent.has(path.slice(0, i))) { sentLists.delete(path); break; }
            }
          }
        }
        for (const [path, rows] of appended) {
          if (Object.prototype.hasOwnProperty.call(patch, path) || Object.prototype.hasOwnProperty.call(patch, `${path}[${rows.rows.length - 1}]`)) {
            sentLists.set(path, rows);
          } else appended.delete(path); // Covered by an ancestor; that send recorded nothing.
        }
        if (!included.length) return;
        return {
          patch,
          acknowledge() {},
          failed() {
            if (!active) return;
            // Native may hold any prefix of this frame. Resend whole lists.
            for (const path of appended.keys()) sentLists.delete(path);
            for (const path of included) {
              const tail = /^(.*\.items)\[\d+\]$/.exec(path);
              pending.add(tail && appended.has(tail[1]!) ? tail[1]! : path);
            }
          },
        };
      },
    };
    const submit = () => { if (attached) connected().submit(channel); };
    function changed(path: string) {
      if (!active) return;
      pending.add(path);
      submit();
    }
    const noAncestors: ReadonlySet<string> = new Set();
    function attach(factory: Read, path: Read<string>, parent: Data, key: string, staticTemplate?: string, staticList?: string,
      rowProjection?: RowProjection, ancestors = noAncestors, inline = false): () => void {
      const body = (disposeAttached: () => void) => {
        const outerPath = path;
        let boundary = false;
        path = () => outerPath() + (boundary ? '.node' : '');
        let descendants = ancestors;
        const mark = (suffix: string) => { if (!building) changed(path() + suffix); };
        const owner = getOwner();
        let disposeView = () => {};
        let updateRows: (values: unknown[]) => void = () => {};
        let current: unknown = Symbol();
        let primitive = false;
        let record: Data;
        const install = (next: Data, name?: string) => {
          // A native component resets WXML's template stack only on re-entry.
          // Logical owners remain in this renderer; the extra node is transport.
          boundary = !!name && ancestors.has(name);
          record = next;
          parent[key] = boundary ? { t: 'sm_recursive', node: record } : record;
          descendants = name ? new Set([...(boundary ? [] : ancestors), name]) : ancestors;
          if (rowProjection) rowProjection.refresh(); else if (!building) changed(outerPath());
        };
        const resolveOutput = (value: unknown, depth = 0): unknown => {
          if (typeof value !== 'function') return value;
          if (depth === 100) throw new TypeError('Cyclic TSX accessor');
          // Track each accessor separately. A nested boundary changing its
          // output must not re-run the outer expression that created it.
          return createMemo(() => inScope(() => resolveOutput((value as Read)(), depth + 1)), { lazy: true });
        };
        const output = inScope(() => untrack(() => resolveOutput(factory())));
        onCleanup(() => disposeView());
        const check = (value: unknown) => {
          const isTemplate = !!value && typeof value === 'object' && marker in value;
          if (!isTemplate && !Array.isArray(value)) {
            if (value != null && !['string', 'number', 'boolean'].includes(typeof value)) {
              throw new TypeError('TSX children must be templates, arrays, text or accessors');
            }
            snapshot(value);
          }
          return value;
        };
        const apply = (value: unknown) => {
          if (value === current) return;
          const isTemplate = !!value && typeof value === 'object' && marker in value;
          current = value;
          if (!isTemplate && !Array.isArray(value) && primitive) {
            record.v = textValue(value);
            mark('.v');
            return;
          }
          if (Array.isArray(value) && !primitive && record?.t === 'sm_list') {
            updateRows(value);
            return;
          }
          disposeView();
          if (Array.isArray(value)) {
            primitive = false;
            install({ t: 'sm_list', items: [] }, rowProjection || staticList ? undefined : 'sm_list');
            runWithOwner(owner, () => createRoot(dispose => {
              disposeView = dispose;
              // Numeric keys: the native list diff handles them faster than strings.
              type Entry = { value: unknown; k: number; index: number; holder: Data; dispose(): void };
              let entries: Entry[] = [];
              const projection: RowProjection | undefined = staticList ? undefined : rowProjection ?? {
                path,
                positions: new WeakMap(),
                updating: 0,
                refresh() {
                  if (projection!.updating) return;
                  const flat: Data[] = [];
                  const append = (rows: Data[]) => {
                    for (const row of rows) {
                      const node = row.node as Data;
                      if (!node) continue; // An initially rejected child has no valid view yet.
                      if (node.t === 'sm_list') append(node.items as Data[]);
                      else {
                        projection!.positions.get(row)!.index = flat.length;
                        flat.push(row);
                      }
                    }
                  };
                  // Keep logical groups and their owners, but never recursively
                  // invoke sm_list for adjacent groups on the native side.
                  append(entries.map(entry => entry.holder.projection as Data));
                  record.items = flat;
                  mark('.items');
                },
              };
              onCleanup(() => { for (const entry of entries) entry.dispose(); });
              updateRows = values => {
                // Adjacent array groups have no host node. Flatten them before
                // projection so WXML never needs to re-enter sm_list for them.
                if (values.some(Array.isArray)) values = values.flat(Infinity);
                if (projection) projection.updating++;
                try {
                  const available = new Map<unknown, Entry[]>();
                  for (const entry of entries) {
                    const queue = available.get(entry.value) ?? [];
                    queue.push(entry); available.set(entry.value, queue);
                  }
                  const next = values.map((value, index) => {
                    let entry = available.get(value)?.shift();
                    if (!entry) {
                      const holder: Data = {};
                      const target: Entry = entry = { value, k: ++serial, index, holder, dispose() {} };
                      building++;
                      try {
                        runWithOwner(owner, () => {
                          target.dispose = attach(() => value, () => `${projection ? projection.path() : path()}.items[${target.index}]${staticList ? '' : '.node'}`,
                            holder, 'node', staticList, undefined, projection, descendants);
                        });
                      } finally { building--; }
                      if (staticList && holder.node) (holder.node as Data).k = target.k;
                      if (!staticList) Object.defineProperty(holder, 'projection', { value: {
                        k: target.k, get node() { return holder.node as Data; },
                      } });
                      if (projection) projection.positions.set(holder.projection as Data, target);
                    }
                    entry.index = index;
                    return entry;
                  });
                  for (const queue of available.values()) for (const entry of queue) entry.dispose();
                  entries = next;
                  if (rowProjection || staticList) record.items = entries.map(entry => staticList ? entry.holder.node : entry.holder.projection);
                  if (!projection) mark('.items');
                } finally {
                  if (projection) { projection.updating--; projection.refresh(); }
                }
              };
              updateRows(value);
            }));
            return;
          }
          updateRows = () => {};
          primitive = !isTemplate;
          // Fixed native bodies do not need a template name in every transmitted row.
          const fixedRoot = isTemplate && nativeComponent && (value as Template).name === staticTemplate && outerPath() === '__sm';
          install(isTemplate
            ? (value as Template).name === staticTemplate
              ? fixedRoot && !native.eager ? { r: 1 } : {}
              : { t: (value as Template).name }
            : { t: 'sm_text', v: textValue(value) },
            isTemplate && (value as Template).name !== staticTemplate ? (value as Template).name : undefined);
          eagerRoot = fixedRoot && native.eager ? record : undefined;
          if (!isTemplate) { disposeView = () => {}; return; }
          const node = value as Template;
          // A template returned straight into this root shares it: nothing can replace it.
          const shared = typeof output !== 'function' && node.owner === owner;
          const view = (dispose: () => void) => {
            disposeView = dispose;
            const templateOwner = getOwner();
            const inBoundary = readsBoundary();
            const bindingError = inBoundary ? (error: unknown) => { throw error; } : report;
            let mounted = true;
            // A shared view ends with this whole render, whose own cleanup already
            // silences every callback and forgets every handler.
            if (!shared) onCleanup(() => { mounted = false; });
            for (const slot in node.bindings) {
              const read = node.bindings[slot]!;
              const rowKey = node.keyedRows[slot];
              if (rowKey !== undefined) {
                // One read of the whole list. Bulk edits stay one pass; unchanged rows
                // keep the snapshot already sent.
                let rows: unknown[] | undefined;
                let byKey = new Map<unknown, unknown>();
                observeBinding(() => keyedRowsOf(trackDeep(read()), rowKey, byKey), next => {
                  if (!mounted) return;
                  let dirty = 0;
                  if (rows && next.rows.length >= rows.length) {
                    for (let i = 0; i < next.rows.length; i++) if (rows[i] !== next.rows[i]) dirty++;
                    if (!dirty) { byKey = next.byKey; return; }
                  }
                  const grown = dirty > 0 && dirty < next.rows.length;
                  if (grown) for (let i = 0; i < next.rows.length; i++) if (rows![i] !== next.rows[i]) mark(`.${slot}[${i}]`);
                  rows = next.rows;
                  byKey = next.byKey;
                  record[slot] = rows;
                  if (!grown) mark('.' + slot);
                }, bindingError, true);
                continue;
              }
              if (node.scalarLists[slot]) {
                let previous: unknown[] | undefined;
                observeBinding(() => scalarColumn(read()), next => {
                  if (!mounted) return;
                  if (previous && previous.length === next.length) {
                    let dirty = 0;
                    for (let i = 0; i < next.length; i++) if (previous[i] !== next[i]) dirty++;
                    if (!dirty) return;
                    record[slot] = next;
                    if (dirty < next.length) {
                      for (let i = 0; i < next.length; i++) if (previous[i] !== next[i]) mark(`.${slot}[${i}]`);
                      previous = next;
                      return;
                    }
                    previous = next;
                    mark('.' + slot);
                    return;
                  }
                  previous = next;
                  record[slot] = next;
                  mark('.' + slot);
                }, bindingError, true);
                continue;
              }
              let encoded: unknown;
              let sent = false;
              observeBinding(() => snapshot(trackDeep(read())), next => {
                if (!mounted) return;
                // Scalars compare by value; only containers need their encoding.
                const text = next !== null && typeof next === 'object' ? JSON.stringify(next) : next;
                if (sent && text === encoded && typeof text === typeof encoded) return;
                sent = true;
                encoded = text;
                if (typeof text === 'string' && text !== next) leaves.add(next as object);
                record[slot] = next;
                mark('.' + slot);
              }, bindingError, true);
            }
            const texts = Object.keys(node.nativeText);
            const lastText: unknown[] = texts.map(() => '');
            const bindText = (slot: string, index: number) => {
              const read = node.nativeText[slot]!;
              let previous = lastText[index];
              let overridden = false;
              observeBinding(() => {
                const value = read();
                // A native property is JSON: an array of text reads as its joined items.
                return Array.isArray(value) ? { joined: joinText(value) } : scalarText(value);
              }, value => {
                if (!mounted) return;
                if (value !== null && typeof value === 'object') {
                  previous = (value as { joined: string }).joined;
                  overridden = true;
                  record[slot] = { v: previous };
                  mark('.' + slot);
                  return;
                }
                previous = textValue(value);
                if (overridden) {
                  overridden = false;
                  record[slot] = null;
                  mark('.' + slot);
                }
              }, error => {
                if (!mounted) return;
                // Native properties already reach WXML. Echo only an invalid
                // value's last valid text, or the recovery flag, across the bridge.
                overridden = true;
                record[slot] = { bad: true, v: previous };
                mark('.' + slot);
                bindingError(error);
              }, true);
            };
            const attrs = Object.keys(node.nativeAttrs);
            const lastAttr: unknown[] = attrs.map(() => null);
            const bindAttr = (slot: string, index: number) => {
              const read = node.nativeAttrs[slot]!;
              let previous = lastAttr[index];
              let invalid = false;
              observeBinding(() => snapshot(read()), value => {
                if (!mounted) return;
                previous = value;
                if (!invalid) return;
                invalid = false;
                record[slot] = null;
                mark('.' + slot);
              }, error => {
                if (!mounted) return;
                // WXML computes this attribute itself; hold its last valid value.
                invalid = true;
                record[slot] = { v: previous };
                mark('.' + slot);
                bindingError(error);
              }, true);
            };
            const bindTexts = () => { texts.forEach(bindText); attrs.forEach(bindAttr); };
            // Native slots read properties (and, on a fixed root, state) that WXML
            // already displays. Check them when those inputs change, outside the
            // reactive graph; the first complex or failing value hands every slot
            // to its own binding, which owns overrides and error delivery.
            let split = inBoundary || !(texts.length + attrs.length);
            const readSlots = () => {
              for (let i = 0; i < texts.length; i++) {
                const value = node.nativeText[texts[i]!]!();
                const type = typeof value;
                if (value != null && type !== 'string' && type !== 'boolean' && !(type === 'number' && Number.isFinite(value))) return false;
                lastText[i] = type === 'boolean' || value == null ? '' : value;
              }
              for (let i = 0; i < attrs.length; i++) {
                const value = node.nativeAttrs[attrs[i]!]!();
                lastAttr[i] = snapshot(value);
              }
              return true;
            };
            const inspectSlots = () => {
              if (split || !mounted) return;
              let plain = false;
              try { plain = untrack(readSlots); } catch { /* the slot's own binding reports it */ }
              if (plain) return;
              split = true;
              runWithOwner(templateOwner, bindTexts);
            };
            if (inBoundary) bindTexts();
            else if (!split) {
              inspectSlots();
              if (!split) { const remove = onNativeProps(inspectSlots); if (!shared) onCleanup(remove); }
            }
            if (fixedRoot) for (const key in node.state) {
              const read = node.state[key]!;
              let sent = native.data && Object.prototype.hasOwnProperty.call(native.data, key)
                ? JSON.stringify(native.data[key]) : undefined;
              const send = (next: unknown) => {
                if (!mounted) return;
                const text = JSON.stringify(next);
                if (text === sent) return;
                sent = text;
                // State lives beside the root record: WXML expressions read it directly.
                data[key] = next;
                changed(key);
                inspectSlots();
              };
              // The first frame needs a non-default value now; the effect repeats it harmlessly.
              try { send(snapshot(untrack(read))); } catch { /* the effect reports it */ }
              createEffect(() => snapshot(read()), { effect: send, error: bindingError });
            }
            for (const slot in node.events) {
              const read = node.events[slot]!;
              // A fixed root has one live instance per host: its WXML names the slot itself.
              const id = fixedRoot ? slot : String(++serial);
              if (inBoundary) {
                let handler: Handler | undefined;
                observeBinding(read, next => {
                  if (next != null && typeof next !== 'function') throw new TypeError('TSX event handlers must be functions');
                  handler = next ?? undefined;
                }, bindingError, true);
                handlers.set(id, event => handler?.(event));
              } else {
                // A handler is only needed when its event fires: read the current
                // one then instead of keeping a computation per listener.
                const current = () => {
                  const next = runWithOwner(templateOwner, () => untrack(read));
                  if (next != null && typeof next !== 'function') throw new TypeError('TSX event handlers must be functions');
                  return next;
                };
                try { current(); } catch (error) { bindingError(error); }
                handlers.set(id, event => {
                  let handler: Handler | null | undefined;
                  try { handler = current(); } catch (error) { bindingError(error); return; }
                  return handler?.(event);
                });
              }
              if (!fixedRoot) record[slot] = id;
              if (!shared) onCleanup(() => handlers.delete(id));
            }
            for (const slot in node.children) {
              attach(node.children[slot]!, () => `${path()}.${slot}`, record, slot, undefined, node.nativeLists[slot], undefined, descendants);
            }
          };
          if (shared) view(() => {});
          else runWithOwner(node.owner, () => createRoot(view));
        };
        // Solid 2.0.4 runs a user effect's error arm even when an ancestor
        // boundary already owns the compute error. Rethrowing keeps it there.
        const inChildBoundary = readsBoundary();
        const childError = inChildBoundary ? (error: unknown) => { throw error; } : report;
        if (typeof output === 'function') {
          observeBinding(() => inScope(() => {
            let value: unknown = output;
            // Solid control-flow components return accessors. Resolve them in
            // the tracked phase while retaining their own owner and cleanups.
            for (let depth = 0; typeof value === 'function'; depth++) {
              if (depth === 100) throw new TypeError('Cyclic TSX accessor');
              value = (value as Read)();
            }
            return check(value);
          }), apply, childError, true);
        } else {
          // A plain template, text or array never changes: no computation.
          let valid = true;
          try { check(output); } catch (error) { valid = false; childError(error); }
          if (valid) apply(output);
        }
        return disposeAttached;
      };
      // A native component's root lives exactly as long as its host's own owner.
      return inline ? body(() => {}) : createRoot(body);
    }
    onCleanup(() => { active = false; bridge?.stop(); pending.clear(); handlers.clear(); });
    const initialize = () => {
      building++;
      try { attach(component, () => '__sm', data, '__sm', staticRoot, undefined, undefined, noAncestors, nativeComponent); }
      finally { building--; }
      if ('__sm' in data && (data.__sm !== eagerRoot || Object.keys(eagerRoot!).length)) changed('__sm');
    };
    if (nativeComponent) {
      initialize();
      onAttached(() => { attached = true; if (pending.size) connected().initialize(submit); });
    } else connected().initialize(initialize);
    const dispatch = (event: MiniEvent) => {
        const type = event.type.toLowerCase();
        const key = `sm${type[0]?.toUpperCase()}${type.slice(1)}`;
        const id = event.currentTarget.dataset[key];
        if (active && typeof id === 'string') return handlers.get(id)?.(event);
    };
    return { methods: {
      __sm_event: dispatch,
      __sm_relay(event: MiniEvent<MiniEvent>) { return dispatch(event.detail); },
    } };
}
