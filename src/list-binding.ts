import type { Bridge } from './bridge.js';

const listBrand: unique symbol = Symbol('solid-mini.list');
export interface ListBinding { readonly [listBrand]: true }
type Connector = (name: string | (() => string), bridge: Bridge,
  report: (error: unknown) => void, immediate: boolean) => void;
const connectors = new WeakMap<ListBinding, Connector>();

// Runtime needs the binding contract without retaining the list projection
// implementation in applications that only declare data bindings.
export function createListBinding(connect: Connector): ListBinding {
  const binding: ListBinding = { [listBrand]: true };
  connectors.set(binding, connect);
  return binding;
}

export function isList(value: unknown): value is ListBinding {
  return !!value && typeof value === 'object' && listBrand in value && connectors.has(value as ListBinding);
}

export function checkList(binding: ListBinding): void {
  if (!isList(binding)) throw new TypeError('List bindings must come from createList or bindList');
}

export function connectList(name: string | (() => string), binding: ListBinding, bridge: Bridge,
  report: (error: unknown) => void, immediate = false): void {
  connectors.get(binding)!(name, bridge, report, immediate);
}
