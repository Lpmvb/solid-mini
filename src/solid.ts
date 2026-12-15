import {
  createComponent, createContext, merge, useContext,
  Errored as SolidErrored, Loading as SolidLoading, Reveal as SolidReveal,
  type Element,
} from 'solid-js';
import {
  createErrorBoundary as solidErrorBoundary, createLoadingBoundary as solidLoadingBoundary,
  createRevealOrder as solidRevealOrder, onCleanup,
} from '@solidjs/signals';

const BoundaryRead = createContext(false);
// No owner can be inside a boundary while none is mounted: skip the context walk.
let activeBoundaries = 0;
export const readsBoundary = () => activeBoundaries > 0 && useContext(BoundaryRead);
export const activeBoundaryCount = () => activeBoundaries;

function boundaryChildren<T>(read: () => T): T {
  activeBoundaries++;
  let released = false;
  const release = () => { if (!released) { released = true; activeBoundaries--; } };
  try {
    onCleanup(release);
    return createComponent(BoundaryRead, {
      value: true,
      get children() { return read() as Element; },
    }) as T;
  } catch (error) {
    release();
    throw error;
  }
}

function adapt<P extends { children?: unknown }>(component: (props: P) => Element, props: P): Element {
  return createComponent(component, merge(props, {
    get children() { return boundaryChildren(() => props.children); },
  }) as P);
}

export const Errored: typeof SolidErrored = props => adapt(SolidErrored, props);
export const Loading: typeof SolidLoading = props => adapt(SolidLoading, props);
export const Reveal: typeof SolidReveal = props => adapt(SolidReveal, props);
export const createErrorBoundary: typeof solidErrorBoundary = (read, fallback) =>
  solidErrorBoundary(() => boundaryChildren(read), fallback);
export const createLoadingBoundary: typeof solidLoadingBoundary = (read, fallback, options) =>
  solidLoadingBoundary(() => boundaryChildren(read), fallback, options);
export const createRevealOrder: typeof solidRevealOrder = (read, options) =>
  solidRevealOrder(() => boundaryChildren(read), options);
