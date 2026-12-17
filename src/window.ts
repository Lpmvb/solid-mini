import { createMemo, type Accessor } from '@solidjs/signals';
import type { Element as SolidElement } from 'solid-js';

export interface WindowRange {
  start: number;
  end: number;
  padTop: number;
  padBottom: number;
}

/** Pixel window over `total` rows. The full list stays with the caller. */
export function visibleRange(total: number, scrollTop: number, itemHeight: number, viewport: number, overscan = 3): WindowRange {
  const count = Number.isFinite(total) && total > 0 ? Math.floor(total) : 0;
  const height = typeof itemHeight === 'number' && itemHeight > 0 && Number.isFinite(itemHeight) ? itemHeight : 1;
  const view = typeof viewport === 'number' && viewport > 0 && Number.isFinite(viewport) ? viewport : 0;
  const extra = typeof overscan === 'number' && overscan > 0 && Number.isFinite(overscan) ? Math.floor(overscan) : 0;
  const span = Math.max(1, Math.ceil(view / height) + extra * 2);
  const offset = typeof scrollTop === 'number' && Number.isFinite(scrollTop) && scrollTop > 0 ? scrollTop : 0;
  const start = Math.max(0, Math.min(count, Math.floor(offset / height) - extra));
  const end = Math.min(count, start + span);
  return { start, end, padTop: start * height, padBottom: Math.max(0, count - end) * height };
}

export interface VirtualWindow<T> {
  rows: Accessor<unknown[][]>;
  padTop: Accessor<number>;
  padBottom: Accessor<number>;
}

/**
 * Project only the scrolled window. `readChanges()` returns `null` for a structural
 * change and the indexes written since the previous read. Offscreen indexes keep the
 * previous row identities, so setData is not asked to send them.
 */
export function bindVirtualWindow<T extends object>(
  readItems: () => readonly T[],
  readChanges: (() => number[] | null) | undefined,
  scroll: Accessor<number>,
  options: { itemHeight: number; viewport: number; overscan?: number },
  project: (row: T) => unknown[],
): VirtualWindow<T> {
  let prevRows: unknown[][] = [];
  let prevStart = -1;
  let prevEnd = -1;
  const view = createMemo(() => {
    const changes = readChanges ? readChanges() : null;
    const items = readItems();
    const total = Array.isArray(items) ? items.length : 0;
    const range = visibleRange(total, scroll(), options.itemHeight, options.viewport, options.overscan ?? 3);
    const samePlace = prevStart === range.start && prevEnd === range.end && prevRows.length === range.end - range.start;
    if (changes && samePlace) {
      const visible = changes.filter(index => index >= range.start && index < range.end);
      if (!visible.length) return { rows: prevRows, padTop: range.padTop, padBottom: range.padBottom };
      const next = prevRows.slice();
      for (const index of visible) next[index - range.start] = project(items[index]!);
      prevRows = next;
      return { rows: next, padTop: range.padTop, padBottom: range.padBottom };
    }
    const rows = new Array<unknown[]>(range.end - range.start);
    for (let index = range.start; index < range.end; index++) rows[index - range.start] = project(items[index]!);
    prevRows = rows;
    prevStart = range.start;
    prevEnd = range.end;
    return { rows, padTop: range.padTop, padBottom: range.padBottom };
  });
  return { rows: () => view().rows, padTop: () => view().padTop, padBottom: () => view().padBottom };
}

/**
 * Props for compiled `<VirtualFor>`.
 *
 * Compile-time constraints enforced by `solid-mini/compiler`:
 * - `itemHeight`, `height`, and `overscan` must be numeric literals (not variables or expressions).
 * - Provide the row template as a nested single-identifier arrow expression (`{row => <text>{row.name}</text>}`),
 *   not as a `children={...}` attribute or destructured/block callback.
 * - JSX `{...props}` spread, inline event handlers, and custom components inside the row tree are rejected at compile time.
 */
export interface VirtualForProps<T extends object> {
  each: readonly T[] | undefined | null | false;
  itemHeight: number;
  height: number;
  overscan?: number;
  children: (row: T) => SolidElement;
}

/** Compiled `<VirtualFor>` is replaced before this runs. A direct call is a mistake. */
export function VirtualFor<T extends object>(_props: VirtualForProps<T>): SolidElement {
  throw new Error('VirtualFor is compiled to native WXML');
}
