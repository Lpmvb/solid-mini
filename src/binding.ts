import { createEffect, createMemo, untrack } from '@solidjs/signals';

/** Component render bindings mount locally; pages keep their deferred effects. */
export function observeBinding<T>(read: () => T, write: (value: T) => void,
  report: (error: unknown) => void, immediate = false): void {
  if (!immediate) {
    createEffect(read, { effect: write, error: report });
    return;
  }
  // Cache the tracked read for the local first frame and the queued effect.
  // Keep Solid's effect error arm: it handles suspension and unwraps upstream
  // errors, neither of which a render-effect catch-all can safely reproduce.
  const value = createMemo(read);
  let applied = false;
  let previous: T;
  const apply = (next: T) => {
    if (applied && next === previous) return;
    applied = true;
    previous = next;
    write(next);
  };
  createEffect(value, { effect: apply, error: report });
  let initial: T;
  try { initial = untrack(value); }
  catch { return; } // The effect owns pending values and error delivery.
  apply(initial);
}
