import { createEffect, deep } from '@solidjs/signals';

/**
 * Defensive deep-walk wrapper: guards `undefined` before delegating to `deep`.
 * (`@solidjs/signals` 2.0.5 fixed `deep(undefined)` natively; kept as a zero-cost guard.)
 */
export function trackDeep<T>(value: T): T {
  return value === undefined ? value : deep(value);
}

/** Component render bindings mount locally; pages keep their deferred effects. */
export function observeBinding<T>(read: () => T, write: (value: T) => void,
  report: (error: unknown) => void, immediate = false, transparent = false): void {
  const options = transparent ? { transparent: true } : undefined;
  if (!immediate) {
    createEffect(read, { effect: write, error: report }, options);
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
  }, { effect: apply, error: report }, options);
  if (hasInitial) apply(initial!);
}
