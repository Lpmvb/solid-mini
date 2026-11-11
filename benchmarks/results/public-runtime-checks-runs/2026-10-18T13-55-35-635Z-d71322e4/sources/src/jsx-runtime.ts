import type { Element as SolidElement } from 'solid-js';
import type { MiniEvent } from './runtime.js';

/** Types only. The compiler must consume JSX before JavaScript is emitted. */
export namespace JSX {
  export type Element = SolidElement;
  export interface ElementChildrenAttribute { children: {} }
  export type Attributes = {
    children?: SolidElement;
    id?: string;
    class?: string;
    style?: string;
    slot?: string;
    hidden?: boolean;
    onTap?: (event: MiniEvent) => unknown;
    onLongPress?: (event: MiniEvent) => unknown;
    onInput?: (event: MiniEvent) => unknown;
    onChange?: (event: MiniEvent) => unknown;
    onConfirm?: (event: MiniEvent) => unknown;
    onFocus?: (event: MiniEvent) => unknown;
    onBlur?: (event: MiniEvent) => unknown;
    onTouchStart?: (event: MiniEvent) => unknown;
    onTouchMove?: (event: MiniEvent) => unknown;
    onTouchEnd?: (event: MiniEvent) => unknown;
    onTouchCancel?: (event: MiniEvent) => unknown;
    onScroll?: (event: MiniEvent) => unknown;
    onScrollToUpper?: (event: MiniEvent) => unknown;
    onScrollToLower?: (event: MiniEvent) => unknown;
    [name: `data-${string}`]: string | number | boolean | undefined;
  };
  export interface IntrinsicElements {
    view: Attributes;
    text: Attributes;
    button: Attributes & { disabled?: boolean; loading?: boolean; type?: string };
    input: Attributes & { value?: string | number; placeholder?: string; type?: string; disabled?: boolean };
    image: Attributes & { src?: string; mode?: string };
    'scroll-view': Attributes & { 'scroll-y'?: boolean; 'scroll-x'?: boolean };
    block: { children?: SolidElement; slot?: string };
    slot: { name?: string };
  }
}

/** Extend IntrinsicElements with an explicit registered native component tag. */
export type NativeAttributes<Props = {}> = JSX.Attributes & Props & {
  [event: `on${string}`]: ((event: MiniEvent) => unknown) | undefined;
};
