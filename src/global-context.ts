import { createEffect, createSignal, DEV, getOwner, onCleanup, runWithOwner, type Accessor } from '@solidjs/signals';

const marker = Symbol('solid-mini.global-context');
const registry = new Map<string, GlobalContext<unknown>>();

interface GlobalContextStore<T> {
  readonly defaultValue: T;
  readonly read: Accessor<T>;
  readonly write: (value: T) => void;
  activeProvider: symbol | undefined;
}

export interface GlobalContext<T> {
  readonly defaultValue: T;
  readonly key?: string;
  /** @internal */
  readonly [marker]: GlobalContextStore<T>;
}

/**
 * Creates a cross-component reactive context backed by a Solid signal.
 * Pass a stable `key` when the context module is imported by separately bundled
 * entries (pages/components) so they share one store via the shared runtime.
 */
export function createGlobalContext<T>(defaultValue: T, key?: string): GlobalContext<T> {
  if (key !== undefined) {
    if (typeof key !== 'string' || !key) {
      throw new TypeError('createGlobalContext key must be a non-empty string');
    }
    const existing = registry.get(key);
    if (existing) return existing as GlobalContext<T>;
  }
  const [getBox, setBox] = runWithOwner(null, () =>
    createSignal<{ value: T }>(
      { value: defaultValue },
      { equals: (prev, next) => Object.is(prev.value, next.value) },
    ),
  );
  const store: GlobalContextStore<T> = {
    defaultValue,
    read: () => getBox().value,
    write: value => { setBox({ value }); },
    activeProvider: undefined,
  };
  const context: GlobalContext<T> = Object.freeze(
    key !== undefined ? { defaultValue, key, [marker]: store } : { defaultValue, [marker]: store },
  );
  if (key !== undefined) registry.set(key, context as GlobalContext<unknown>);
  return context;
}

/** Consumes a global context as a fine-grained Accessor, or registers the current owner as its active provider. */
export function useGlobalContext<T>(context: GlobalContext<T>): Accessor<T>;
export function useGlobalContext<T>(context: GlobalContext<T>, source: T | Accessor<T>): Accessor<T>;
export function useGlobalContext<T>(context: GlobalContext<T>, ...args: [] | [T | Accessor<T>]): Accessor<T> {
  if (!context || typeof context !== 'object' || !(marker in context)) {
    throw new TypeError('useGlobalContext requires a context created by createGlobalContext');
  }
  const store = context[marker];
  if (args.length === 0) return store.read;
  const owner = getOwner();
  if (!owner) {
    throw new Error('useGlobalContext provider must be called synchronously inside a reactive owner');
  }
  if (store.activeProvider !== undefined) {
    if (DEV) {
      console.warn(
        '[solid-mini] Multiple active providers detected for a GlobalContext; ignoring conflicting provider writes.',
      );
    }
    return store.read;
  }
  const provider = Symbol('solid-mini.global-context.provider');
  store.activeProvider = provider;
  const source = args[0] as T | Accessor<T>;
  const readSource: Accessor<T> = typeof source === 'function'
    ? (source as Accessor<T>)
    : () => source;
  createEffect(readSource, next => {
    if (store.activeProvider !== provider) return;
    store.write(next);
  });
  onCleanup(() => {
    if (store.activeProvider !== provider) return;
    store.activeProvider = undefined;
    runWithOwner(null, () => store.write(store.defaultValue));
  });
  return store.read;
}
