import { createContext, createRoot, createSignal, getContext, getObserver, getOwner, onCleanup,
  runWithOwner, setContext } from '@solidjs/signals';
import { checkKey } from './json.js';

export type MiniEvent<D = unknown> = {
  type: string;
  detail: D;
  currentTarget: { dataset: Record<string, unknown> };
  target?: { dataset: Record<string, unknown> };
};
export type Query = Record<string, string | undefined>;
export type Methods = Record<string, (...args: any[]) => unknown>;
export interface Bindings {
  /** Native host methods installed on the instance. TSX hosts expose event relays here. */
  methods?: Methods;
}
export interface MiniInstance {
  data: Record<string, unknown>;
  properties?: Record<string, unknown>;
  setData(data: Record<string, unknown>, callback?: () => void): void;
  groupSetData?(callback: () => void): void;
  getPageId?(): string;
  triggerEvent?(name: string, detail?: unknown, options?: { bubbles?: boolean; composed?: boolean; capturePhase?: boolean }): void;
}
type HookName = 'load' | 'ready' | 'show' | 'hide' | 'unload' | 'attached' | 'detached';
type Hook = (...args: any[]) => unknown;
interface Scope {
  kind: 'page' | 'component';
  host: MiniInstance;
  hooks: Map<HookName, Hook[]>;
  /** Renderer checks that follow a native property change without a computation. */
  props?: Set<() => void>;
  /** The host's root owner; set once setup starts. */
  owner?: ReturnType<typeof getOwner>;
}
interface State {
  scope: Scope;
  dispose(): void;
  updateProps?: (props: Record<string, unknown>) => void;
}
export interface RuntimeOptions {
  /** Receives asynchronous renderer / setData errors. Default: console.error. */
  onError?: (error: unknown) => void;
}
let currentScope: Scope | undefined;
const hostContext = createContext<Scope | undefined>(undefined);
const inheritedScope = () => (getOwner() ? getContext(hostContext) : undefined) ?? currentScope;
const states = new WeakMap<MiniInstance, State>();
const reservedMethods = new Set([
  'data', 'properties', 'setData', 'onLoad', 'onReady', 'onShow', 'onHide', 'onUnload',
  'triggerEvent', 'selectComponent', 'selectAllComponents', 'getPageId', 'groupSetData', 'animate', 'clearAnimation',
]);

const isContainer = (value: unknown): value is Record<string, unknown> => {
  if (value === null || typeof value !== 'object') return false;
  if (Array.isArray(value)) return true;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
};
/** Structural equality of plain native property data. Any other object may have changed in place. */
function sameData(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return a === null || typeof a !== 'object';
  if (!isContainer(a) || !isContainer(b) || Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  for (const key of keys) {
    if (!Object.prototype.hasOwnProperty.call(b, key) || !sameData(a[key], b[key])) return false;
  }
  return true;
}
function copyData(value: unknown): unknown {
  if (!isContainer(value)) return value;
  if (Array.isArray(value)) return value.map(copyData);
  const result: Record<string, unknown> = {};
  for (const key of Object.keys(value)) result[key] = copyData(value[key]);
  return result;
}

function mount(
  host: MiniInstance,
  kind: Scope['kind'],
  setup: () => Bindings | void,
  options: RuntimeOptions,
  createProps?: () => State['updateProps'],
): () => void {
  states.get(host)?.dispose();
  const scope: Scope = { kind, host, hooks: new Map() };
  let disposeRoot = () => {};
  let updateProps: State['updateProps'];
  const methods = new Map<string, { installed: Hook; prior: PropertyDescriptor | undefined }>();
  let disposed = false;
  const state: State = {
    scope,
    dispose() {
      if (disposed) return;
      disposed = true;
      try { disposeRoot(); }
      finally {
        // Newest first: removing the last-added member keeps the host's shape fast.
        for (const [key, saved] of [...methods].reverse()) {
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
      setContext(hostContext, scope);
      scope.owner = getOwner();
      updateProps = createProps?.();
      state.updateProps = updateProps;
      const previous = currentScope;
      let bindings: Bindings | void;
      currentScope = scope;
      try { bindings = setup(); }
      finally { currentScope = previous; }
      for (const [key, method] of Object.entries(bindings?.methods ?? {})) {
        checkKey(key);
        if (reservedMethods.has(key) || key in host) {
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
    }));
  } catch (error) {
    state.dispose();
    throw error;
  }
  return () => {};
}

function emit(host: MiniInstance, name: HookName, ...args: unknown[]): void {
  const scope = states.get(host)?.scope;
  if (!scope) return;
  for (const hook of [...scope.hooks.get(name) ?? []]) {
    runWithOwner(null, () => hook.apply(host, args));
  }
}
function hook(name: HookName, callback: Hook, kind?: Scope['kind']): void {
  const scope = inheritedScope();
  if (!scope || (kind && scope.kind !== kind)) {
    throw new Error(`on${name[0].toUpperCase()}${name.slice(1)} must be registered synchronously in ${kind ?? 'page/component'} setup`);
  }
  const list = scope.hooks.get(name) ?? [];
  list.push(callback);
  scope.hooks.set(name, list);
  // Hooks of the host's own owner end with the scope itself.
  if (getOwner() !== scope.owner) onCleanup(() => {
    const index = list.indexOf(callback);
    if (index !== -1) list.splice(index, 1);
  });
}

/** Renderer entry points restore the host scope when a deferred child mounts. */
export function captureHostScope(): <T>(run: () => T) => T {
  const scope = inheritedScope();
  if (!scope) throw new Error('A renderer must mount inside a page/component');
  return run => {
    const previous = currentScope;
    currentScope = scope;
    try { return run(); }
    finally { currentScope = previous; }
  };
}
/** Internal: run after each effective native property change; returns its removal. */
export function onNativeProps(run: () => void): () => void {
  const scope = inheritedScope();
  if (!scope) throw new Error('A renderer must mount inside a page/component');
  (scope.props ??= new Set()).add(run);
  return () => { scope.props!.delete(run); };
}
export const onLoad = (fn: (query: Query) => unknown): void => hook('load', fn, 'page');
export const onReady = (fn: () => unknown): void => hook('ready', fn);
export const onShow = (fn: () => unknown): void => hook('show', fn);
export const onHide = (fn: () => unknown): void => hook('hide', fn);
export const onUnload = (fn: () => unknown): void => hook('unload', fn, 'page');
export const onAttached = (fn: () => unknown): void => hook('attached', fn, 'component');
export const onDetached = (fn: () => unknown): void => hook('detached', fn, 'component');
export function useInstance(): MiniInstance {
  const scope = inheritedScope();
  if (!scope) throw new Error('useInstance must be called synchronously in setup');
  return scope.host;
}

declare const Page: (options: Record<string, unknown>) => unknown;
declare const Component: (options: Record<string, unknown>) => unknown;

/** Registers a native WeChat Page host. TSX pages enter through mountPage. */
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
  /** Compiler-declared initial native data. */
  data?: Record<string, unknown>;
  setup: (props: ComponentProps<P>) => Bindings | void;
}

/** Native property observers feed a signal; setup runs once per attached instance. */
export function defineComponent<P extends Record<string, PropertyDeclaration> = {}>(options: ComponentOptions<P>): void {
  if (typeof Component !== 'function') throw new Error('WeChat Component global is unavailable');
  const declarations = (options.properties ?? {}) as Record<string, PropertyDeclaration>;
  const propertyNames = Object.keys(declarations);
  for (const key of propertyNames) checkKey(key);
  const isScalarProperty = (declaration: PropertyDeclaration | undefined): boolean => {
    const types = declaration && typeof declaration === 'object'
      ? [declaration.type, ...(declaration.optionalTypes ?? [])] : [declaration];
    return types.length > 0 && types.every(type => type === String || type === Number || type === Boolean);
  };
  const scalarProperties = new Set(propertyNames.filter(key => isScalarProperty(declarations[key])));
  const observe = function (this: MiniInstance) {
    const state = states.get(this);
    state?.updateProps?.(this.properties!);
  };
  Component({
    data: { ...options.data },
    properties: declarations,
    options: options.options,
    // Scalar properties only need their top-level path; containers keep deep wildcards.
    observers: propertyNames.length ? Object.fromEntries(propertyNames.map(key =>
      [scalarProperties.has(key) ? key : `${key}.**`, observe])) : {},
    lifetimes: {
      attached(this: MiniInstance) {
        let props: ComponentProps<P>;
        const initialize = mount(this, 'component', () => options.setup(props), options, () => {
          // Most instances only read properties outside tracking (WXML draws them):
          // a property gets its signal, and the equality check that guards it, on
          // its first tracked read. One signal per property keeps dependents of
          // one property still when another changes.
          let signals: Record<string, ReturnType<typeof createSignal<{ value: unknown }>>> | undefined;
          let seen: Record<string, unknown>;
          const getters = Object.create(null);
          for (const key of propertyNames) {
            Object.defineProperty(getters, key, { enumerable: true, get: () => {
              let signal = signals?.[key];
              if (!signal) {
                if (!getObserver()) return this.properties![key];
                signals ??= (seen = Object.create(null), Object.create(null));
                seen[key] = copyData(this.properties![key]);
                signal = signals![key] = runWithOwner(null, () => createSignal({ value: this.properties![key] }));
              }
              return signal[0]().value;
            } });
          }
          props = getters;
          return next => {
            const listeners = states.get(this)?.scope.props;
            if (!signals && !listeners) return;
            runWithOwner(null, () => {
              for (const key in signals) {
                // Native re-sets object properties on every parent update; equal data is not a change.
                if (scalarProperties.has(key)) {
                  if (Object.is(next[key], seen[key])) continue;
                  seen[key] = next[key];
                } else {
                  if (sameData(next[key], seen[key])) continue;
                  seen[key] = copyData(next[key]);
                }
                signals![key]![1]({ value: next[key] });
              }
              if (listeners) for (const listener of listeners) listener();
            });
          };
        });
        try { emit(this, 'attached'); initialize(); }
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
