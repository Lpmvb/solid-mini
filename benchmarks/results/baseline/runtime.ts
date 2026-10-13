import { createEffect, createRoot, createSignal, runWithOwner, type Accessor } from '@solidjs/signals';

export type MiniEvent<D = unknown> = {
  type: string;
  detail: D;
  currentTarget: { dataset: Record<string, unknown> };
  target?: { dataset: Record<string, unknown> };
};
export type Query = Record<string, string | undefined>;
export type DataSources = Record<string, Accessor<unknown>>;
export type Methods = Record<string, (...args: any[]) => unknown>;
export interface Bindings {
  /** Explicit accessors: a function here is data, never an event handler. */
  data?: DataSources;
  methods?: Methods;
}
export interface MiniInstance {
  data: Record<string, unknown>;
  properties?: Record<string, unknown>;
  setData(data: Record<string, unknown>, callback?: () => void): void;
}
type HookName = 'load' | 'ready' | 'show' | 'hide' | 'unload' | 'attached' | 'detached';
type Hook = (...args: any[]) => unknown;
interface Scope {
  kind: 'page' | 'component';
  host: MiniInstance;
  hooks: Map<HookName, Hook[]>;
}
interface State {
  scope: Scope;
  dispose(): void;
  updateProps?: (props: Record<string, unknown>) => void;
}
export interface RuntimeOptions {
  /** Receives asynchronous binding / setData errors. Default: console.error. */
  onError?: (error: unknown) => void;
}
let currentScope: Scope | undefined;
const states = new WeakMap<MiniInstance, State>();
const unsafeNames = new Set(['__proto__', 'prototype', 'constructor']);
const reservedMethods = new Set([
  'data', 'properties', 'setData', 'onLoad', 'onReady', 'onShow', 'onHide', 'onUnload',
  'triggerEvent', 'selectComponent', 'selectAllComponents', 'getPageId', 'animate', 'clearAnimation',
]);

function checkKey(key: string): void {
  if (!/^[A-Za-z_$][\w$]*$/.test(key) || unsafeNames.has(key)) {
    throw new TypeError(`Invalid binding name: ${key}`);
  }
}

/** Clone inside the tracked compute phase so nested store reads are subscribed. */
function snapshot(value: unknown, seen = new Set<object>()): unknown {
  if (value === undefined || value === null) return null;
  if (typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value !== 'object') throw new TypeError('Data bindings must contain JSON values');
  if (seen.has(value)) throw new TypeError('Circular data binding');
  const proto = Object.getPrototypeOf(value);
  if (!Array.isArray(value) && proto !== Object.prototype && proto !== null) {
    throw new TypeError('Data bindings accept only plain objects and arrays');
  }
  seen.add(value);
  try {
    if (Array.isArray(value)) return Array.from(value, item => snapshot(item, seen));
    const result: Record<string, unknown> = Object.create(null);
    for (const key of Object.keys(value)) {
      if (unsafeNames.has(key)) throw new TypeError(`Unsafe data key: ${key}`);
      result[key] = snapshot((value as Record<string, unknown>)[key], seen);
    }
    return result;
  } finally {
    seen.delete(value);
  }
}

type Frame = { data: Record<string, unknown>; encoded: Record<string, string> };
function readFrame(sources: DataSources): Frame {
  const data: Record<string, unknown> = Object.create(null);
  const encoded: Record<string, string> = Object.create(null);
  for (const [key, read] of Object.entries(sources)) {
    data[key] = snapshot(read());
    encoded[key] = JSON.stringify(data[key]);
  }
  return { data, encoded };
}

/** One in-flight native update. While busy retain only the latest complete frame. */
function bridge(host: MiniInstance, report: (error: unknown) => void) {
  let active = true;
  let busy = false;
  let acknowledged: Record<string, string> = Object.create(null);
  let pending: Frame | undefined;
  function drain(): void {
    if (!active || busy || !pending) return;
    const frame = pending;
    pending = undefined;
    const patch: Record<string, unknown> = Object.create(null);
    for (const key of Object.keys(frame.data)) {
      if (frame.encoded[key] !== acknowledged[key]) patch[key] = frame.data[key];
    }
    if (Object.keys(patch).length === 0) return;
    busy = true;
    let completed = false;
    try {
      host.setData(patch, () => {
        if (!active || completed) return;
        completed = true;
        acknowledged = frame.encoded;
        busy = false;
        drain();
      });
    } catch (error) {
      busy = false;
      report(error);
    }
  }
  return {
    submit(frame: Frame) { pending = frame; drain(); },
    stop() { active = false; pending = undefined; },
  };
}

function mount(
  host: MiniInstance,
  kind: Scope['kind'],
  setup: () => Bindings | void,
  options: RuntimeOptions,
  createProps?: () => State['updateProps'],
): void {
  states.get(host)?.dispose();
  const scope: Scope = { kind, host, hooks: new Map() };
  const report = options.onError ?? ((error: unknown) => { console.error('[solid-mini]', error); });
  const sync = bridge(host, report);
  let disposeRoot = () => {};
  let updateProps: State['updateProps'];
  const methods = new Map<string, { installed: Hook; prior: PropertyDescriptor | undefined }>();
  let disposed = false;
  const state: State = {
    scope,
    dispose() {
      if (disposed) return;
      disposed = true;
      sync.stop();
      try { disposeRoot(); }
      finally {
        for (const [key, saved] of methods) {
          if ((host as unknown as Methods)[key] !== saved.installed) continue;
          if (saved.prior) Object.defineProperty(host, key, saved.prior);
          else delete (host as unknown as Methods)[key];
        }
        if (states.get(host) === state) states.delete(host);
      }
    },
  };
  states.set(host, state);
  try {
    // A page/component must not become a child of an unrelated render owner.
    runWithOwner(null, () => createRoot(dispose => {
      disposeRoot = dispose;
      updateProps = createProps?.();
      const previous = currentScope;
      let bindings: Bindings | void;
      currentScope = scope;
      try { bindings = setup(); }
      finally { currentScope = previous; }
      const sources = bindings?.data ?? {};
      for (const [key, read] of Object.entries(sources)) {
        checkKey(key);
        if (typeof read !== 'function') throw new TypeError(`data.${key} must be an accessor`);
        if (host.properties && key in host.properties) throw new TypeError(`Data shadows property: ${key}`);
      }
      for (const [key, method] of Object.entries(bindings?.methods ?? {})) {
        checkKey(key);
        if (reservedMethods.has(key) || key in sources || key in host) {
          throw new TypeError(`Method shadows an existing binding or native member: ${key}`);
        }
        if (typeof method !== 'function') throw new TypeError(`methods.${key} must be a function`);
        const installed = function (this: MiniInstance, ...args: unknown[]) {
          if (disposed) return;
          return runWithOwner(null, () => method.apply(host, args));
        };
        methods.set(key, { installed, prior: Object.getOwnPropertyDescriptor(host, key) });
        Object.defineProperty(host, key, { value: installed, configurable: true, writable: true });
      }
      createEffect(() => readFrame(sources), {
        effect(frame) { sync.submit(frame); },
        error(error) { report(error); },
      });
    }));
    state.updateProps = updateProps;
  } catch (error) {
    state.dispose();
    throw error;
  }
}

function emit(host: MiniInstance, name: HookName, ...args: unknown[]): void {
  const scope = states.get(host)?.scope;
  if (!scope) return;
  for (const hook of scope.hooks.get(name) ?? []) {
    runWithOwner(null, () => hook.apply(host, args));
  }
}
function hook(name: HookName, callback: Hook, kind?: Scope['kind']): void {
  if (!currentScope || (kind && currentScope.kind !== kind)) {
    throw new Error(`on${name[0].toUpperCase()}${name.slice(1)} must be registered synchronously in ${kind ?? 'page/component'} setup`);
  }
  const list = currentScope.hooks.get(name) ?? [];
  list.push(callback);
  currentScope.hooks.set(name, list);
}
export const onLoad = (fn: (query: Query) => unknown): void => hook('load', fn, 'page');
export const onReady = (fn: () => unknown): void => hook('ready', fn);
export const onShow = (fn: () => unknown): void => hook('show', fn);
export const onHide = (fn: () => unknown): void => hook('hide', fn);
export const onUnload = (fn: () => unknown): void => hook('unload', fn, 'page');
export const onAttached = (fn: () => unknown): void => hook('attached', fn, 'component');
export const onDetached = (fn: () => unknown): void => hook('detached', fn, 'component');
export function useInstance(): MiniInstance {
  if (!currentScope) throw new Error('useInstance must be called synchronously in setup');
  return currentScope.host;
}

declare const Page: (options: Record<string, unknown>) => unknown;
declare const Component: (options: Record<string, unknown>) => unknown;

/** Registers a native WeChat Page. No DOM renderer or JSX compiler is needed. */
export function definePage(setup: (query: Query) => Bindings | void, options: RuntimeOptions = {}): void {
  if (typeof Page !== 'function') throw new Error('WeChat Page global is unavailable');
  Page({
    data: {},
    onLoad(this: MiniInstance, query: Query) {
      mount(this, 'page', () => setup(query), options);
      try { emit(this, 'load', query); }
      catch (error) { states.get(this)?.dispose(); throw error; }
    },
    onReady(this: MiniInstance) { emit(this, 'ready'); },
    onShow(this: MiniInstance) { emit(this, 'show'); },
    onHide(this: MiniInstance) { emit(this, 'hide'); },
    onUnload(this: MiniInstance) {
      try { emit(this, 'unload'); }
      finally { states.get(this)?.dispose(); }
    },
  });
}

type PropertyType = StringConstructor | NumberConstructor | BooleanConstructor | ArrayConstructor | ObjectConstructor | null;
export type PropertyDeclaration = PropertyType | { type: PropertyType; value?: unknown; optionalTypes?: PropertyType[] };
type PropertyValue<P> = P extends { type: infer T } ? PropertyValue<T>
  : P extends StringConstructor ? string
  : P extends NumberConstructor ? number
  : P extends BooleanConstructor ? boolean
  : P extends ArrayConstructor ? unknown[]
  : P extends ObjectConstructor ? Record<string, unknown>
  : unknown;
export type ComponentProps<P> = { readonly [K in keyof P]: PropertyValue<P[K]> };
export interface ComponentOptions<P extends Record<string, PropertyDeclaration>> extends RuntimeOptions {
  properties?: P;
  options?: Record<string, unknown>;
  setup: (props: ComponentProps<P>) => Bindings | void;
}

/** Native property observers feed a signal; setup runs once per attached instance. */
export function defineComponent<P extends Record<string, PropertyDeclaration> = {}>(options: ComponentOptions<P>): void {
  if (typeof Component !== 'function') throw new Error('WeChat Component global is unavailable');
  const declarations = options.properties ?? {};
  for (const key of Object.keys(declarations)) checkKey(key);
  Component({
    data: {},
    properties: declarations,
    options: options.options,
    observers: {
      '**'(this: MiniInstance) {
        const state = states.get(this);
        if (state?.updateProps) runWithOwner(null, () => state.updateProps!({ ...this.properties }));
      },
    },
    lifetimes: {
      attached(this: MiniInstance) {
        let props: ComponentProps<P>;
        mount(this, 'component', () => options.setup(props), options, () => {
          const [read, write] = createSignal({ ...this.properties });
          const getters = Object.create(null);
          for (const key of Object.keys(declarations)) {
            Object.defineProperty(getters, key, { enumerable: true, get: () => read()[key] });
          }
          props = getters;
          return write;
        });
        try { emit(this, 'attached'); }
        catch (error) { states.get(this)?.dispose(); throw error; }
      },
      ready(this: MiniInstance) { emit(this, 'ready'); },
      detached(this: MiniInstance) {
        try { emit(this, 'detached'); }
        finally { states.get(this)?.dispose(); }
      },
    },
    pageLifetimes: {
      show(this: MiniInstance) { emit(this, 'show'); },
      hide(this: MiniInstance) { emit(this, 'hide'); },
    },
  });
}
