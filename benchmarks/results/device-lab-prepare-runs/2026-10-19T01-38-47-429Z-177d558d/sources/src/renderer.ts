import { createRoot, getOwner, onCleanup, runWithOwner, untrack, type Owner } from '@solidjs/signals';
import { observeBinding } from './binding.js';
import { createBridge, type Channel } from './bridge.js';
import { snapshot } from './json.js';
import { captureHostScope, definePage, defineComponent, onAttached, useInstance, type ComponentOptions, type ComponentProps, type PropertyDeclaration, type MiniEvent, type Query, type RuntimeOptions } from './runtime.js';

type Read<T = unknown> = () => T;
type Handler = (event: MiniEvent) => unknown;
type Data = Record<string, unknown>;
type RowProjection = {
  path: Read<string>;
  positions: WeakMap<Data, { index: number }>;
  updating: number;
  refresh(): void;
};
const marker = Symbol('solid-mini.template');
const textValue = (value: unknown) => typeof value === 'boolean' || value == null ? '' : value;

export interface Template {
  readonly [marker]: true;
  readonly name: string;
  readonly owner: Owner | null;
  readonly bindings: Record<string, Read>;
  readonly events: Record<string, Read<Handler>>;
  readonly children: Record<string, Read>;
  readonly nativeText: Record<string, Read>;
  readonly nativeLists: Record<string, string>;
}

/** Compiler target: static WXML plus lazy bindings, never a virtual DOM tree. */
export function template(name: string, bindings: Record<string, Read>,
  events: Record<string, Read<Handler>>, children: Record<string, Read>,
  nativeText: Record<string, Read> = {}, nativeLists: Record<string, string> = {}): Template {
  return { [marker]: true, name, owner: getOwner(), bindings, events, children, nativeText, nativeLists };
}

export function mountPage(component: (props: { query: Query }) => unknown, options: RuntimeOptions = {}): void {
  definePage(query => render(() => component({ query }), options), options);
}

export function mountComponent<P extends Record<string, PropertyDeclaration>>(
  component: (props: ComponentProps<P>) => unknown, options: Omit<ComponentOptions<P>, 'setup'> = {}, staticRoot?: string,
): void {
  defineComponent({ ...options, setup: props => render(() => component(props), options, true, staticRoot) });
}

function render(component: Read, options: RuntimeOptions, nativeComponent = false, staticRoot?: string) {
    const host = useInstance();
    const inScope = captureHostScope();
    const report = options.onError ?? ((error: unknown) => console.error('[solid-mini:tsx]', error));
    const bridge = createBridge(host, report);
    const data: Data = {};
    const pending = new Set<string>();
    const handlers = new Map<string, Handler>();
    let serial = 0;
    let active = true;
    let attached = !nativeComponent;
    const readPath = (path: string): unknown => path.replace(/\[(\d+)\]/g, '.$1').split('.')
      .reduce<any>((value, key) => value?.[key], data);
    const channel: Channel = {
      prepare() {
        if (!active) return;
        const denseLists = new Set<string>();
        for (const path of pending) {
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
        for (const path of pending) {
          // Discard covered leaves before copying data. Initial mount copies the
          // root once; subsequent row edits copy only their changed bindings.
          let covered = false;
          for (let i = 0; i < path.length; i++) {
            if ((path[i] === '.' || path[i] === '[') && pending.has(path.slice(0, i))) { covered = true; break; }
          }
          if (covered) continue;
          included.push(path);
          patch[path] = snapshot(readPath(path));
        }
        pending.clear();
        if (!included.length) return;
        return {
          patch,
          acknowledge() {},
          failed() {
            if (active) for (const path of included) pending.add(path);
          },
        };
      },
    };
    const submit = () => { if (attached) bridge.submit(channel); };
    function changed(path: string) {
      if (!active) return;
      pending.add(path);
      submit();
    }
    function attach(factory: Read, path: Read<string>, parent: Data, key: string, staticTemplate?: string, staticList?: string,
      rowProjection?: RowProjection, ancestors: ReadonlySet<string> = new Set()): void {
      createRoot(() => {
        const outerPath = path;
        let boundary = false;
        path = () => outerPath() + (boundary ? '.node' : '');
        let descendants = ancestors;
        const mark = changed;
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
          if (rowProjection) rowProjection.refresh(); else mark(outerPath());
        };
        const output = inScope(() => untrack(factory));
        onCleanup(() => disposeView());
        observeBinding(() => inScope(() => {
          let value = output;
          // Solid control-flow components return accessors. Resolve them in
          // the tracked phase while retaining their own owner and cleanups.
          for (let depth = 0; typeof value === 'function'; depth++) {
            if (depth === 100) throw new TypeError('Cyclic TSX accessor');
            value = (value as Read)();
          }
          const isTemplate = !!value && typeof value === 'object' && marker in value;
          if (!isTemplate && !Array.isArray(value)) {
            if (value != null && !['string', 'number', 'boolean'].includes(typeof value)) {
              throw new TypeError('TSX children must be templates, arrays, text or accessors');
            }
            snapshot(value);
          }
          return value;
        }), value => {
          if (value === current) return;
          const isTemplate = !!value && typeof value === 'object' && marker in value;
          current = value;
          if (!isTemplate && !Array.isArray(value) && primitive) {
            record.v = textValue(value);
            mark(`${path()}.v`);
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
              type Entry = { value: unknown; k: string; index: number; holder: Data; dispose(): void };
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
                  mark(`${path()}.items`);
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
                      const target: Entry = entry = { value, k: String(++serial), index, holder, dispose() {} };
                      runWithOwner(owner, () => createRoot(dispose => {
                        target.dispose = dispose;
                        attach(() => value, () => `${projection ? projection.path() : path()}.items[${target.index}]${staticList ? '' : '.node'}`,
                          holder, 'node', staticList, undefined, projection, descendants);
                        if (staticList) (holder.node as Data).k = target.k;
                      }));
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
                  if (!projection) mark(`${path()}.items`);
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
          install(isTemplate
            ? (value as Template).name === staticTemplate
              ? nativeComponent && path() === '__sm' ? { r: 1 } : {}
              : { t: (value as Template).name }
            : { t: 'sm_text', v: textValue(value) },
            isTemplate && (value as Template).name !== staticTemplate ? (value as Template).name : undefined);
          if (!isTemplate) { disposeView = () => {}; return; }
          const node = value as Template;
          runWithOwner(node.owner, () => createRoot(dispose => {
            disposeView = dispose;
            const templateOwner = getOwner();
            let mounted = true;
            onCleanup(() => { mounted = false; });
            for (const [slot, read] of Object.entries(node.bindings)) {
              let encoded: string | undefined;
              observeBinding(() => snapshot(read()), next => {
                if (!mounted) return;
                const text = JSON.stringify(next);
                if (text === encoded) return;
                encoded = text;
                record[slot] = next;
                mark(`${path()}.${slot}`);
              }, report, true);
            }
            for (const [slot, read] of Object.entries(node.nativeText)) {
              let previous: unknown = '';
              let invalid = false;
              let complex = false;
              let disposeComplex = () => {};
              onCleanup(() => disposeComplex());
              observeBinding(() => {
                const value = read();
                if (Array.isArray(value) || typeof value === 'function'
                  || !!value && typeof value === 'object' && marker in value) return value;
                if (value != null && !['string', 'number', 'boolean'].includes(typeof value)) {
                  throw new TypeError('TSX children must be templates, arrays, text or accessors');
                }
                return snapshot(value);
              }, value => {
                if (!mounted) return;
                const nextComplex = Array.isArray(value) || typeof value === 'function'
                  || !!value && typeof value === 'object' && marker in value;
                if (nextComplex) {
                  if (!complex) {
                    complex = true;
                    invalid = false;
                    const holder: Data = record[slot] = { complex: true, v: '' };
                    runWithOwner(templateOwner, () => createRoot(dispose => {
                      disposeComplex = dispose;
                      attach(() => read, () => `${path()}.${slot}.node`, holder, 'node', undefined, undefined, undefined, descendants);
                    }));
                    mark(`${path()}.${slot}`);
                  }
                  return;
                }
                const wasComplex = complex;
                if (complex) { disposeComplex(); complex = false; }
                previous = textValue(value);
                if (invalid || wasComplex) {
                  invalid = false;
                  record[slot] = null;
                  mark(`${path()}.${slot}`);
                }
              }, error => {
                if (!mounted) return;
                if (complex) return; // The generic child owns its error delivery.
                // Native properties already reach WXML. Echo only an invalid
                // value's last valid text, or the recovery flag, across the bridge.
                invalid = true;
                record[slot] = { bad: true, v: previous };
                mark(`${path()}.${slot}`);
                report(error);
              }, true);
            }
            for (const [slot, read] of Object.entries(node.events)) {
              const handler = untrack(read);
              if (typeof handler !== 'function') throw new TypeError('TSX event handlers must be functions');
              const id = String(++serial);
              handlers.set(id, handler);
              record[slot] = id;
              onCleanup(() => handlers.delete(id));
            }
            for (const [slot, child] of Object.entries(node.children)) {
              attach(child, () => `${path()}.${slot}`, record, slot, undefined, node.nativeLists[slot], undefined, descendants);
            }
          }));
        }, report, true);
      });
    }
    onCleanup(() => { active = false; bridge.stop(); pending.clear(); handlers.clear(); });
    const initialize = () => attach(component, () => '__sm', data, '__sm', staticRoot);
    if (nativeComponent) {
      initialize();
      onAttached(() => { attached = true; bridge.initialize(submit); });
    } else bridge.initialize(initialize);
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
