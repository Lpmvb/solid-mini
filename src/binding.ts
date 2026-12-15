import { createEffect, deep } from '@solidjs/signals';

/**
 * `@solidjs/signals` 2.0.4 `deep(undefined)` does not return: the missing
 * target compares equal to `undefined`, then the walk reads `_fam`. `null`
 * and every other non-store value still return inside `deep`.
 */
export function trackDeep<T>(value: T): T {
  return value === undefined ? value : deep(value);
}

/** Component render bindings mount locally; pages keep their deferred effects. */
export function observeBinding<T>(read: () => T, write: (value: T) => void,
  report: (error: unknown) => void, immediate = false): void {
  if (!immediate) {
    createEffect(read, { effect: write, error: report });
    return;
  }
  let applied = false;
  let previous: T;
  const apply = (next: T) => {
    if (applied && next === previous) return;
    applied = true;
    previous = next;
    write(next);
  };
  // The first compute runs synchronously on effect creation. Keep its value for
  // the local first frame while the effect itself owns suspension and errors.
  let hasInitial = false, initial: T;
  createEffect(() => {
    const next = read();
    if (!hasInitial) { hasInitial = true; initial = next; }
    return next;
  }, { effect: apply, error: report });
  if (hasInitial) apply(initial!);
}
