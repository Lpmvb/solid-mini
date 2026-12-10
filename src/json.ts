export const unsafeNames = new Set(['__proto__', 'prototype', 'constructor']);
export const isPathKey = (key: string): boolean => /^[A-Za-z_$][\w$]*$/.test(key) && !unsafeNames.has(key);

export function checkKey(key: string): void {
  if (!isPathKey(key)) throw new TypeError(`Invalid binding name: ${key}`);
}

/** Copy in the tracked compute phase; never retain mutable inputs as sent data. */
export function snapshot(value: unknown, seen?: Set<object>): unknown {
  if (value === undefined || value === null) return null;
  if (typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value !== 'object') throw new TypeError('Data bindings must contain JSON values');
  // Scalars return before this allocation. A Set per number dominated list updates.
  if (!seen) seen = new Set();
  if (seen.has(value)) throw new TypeError('Circular data binding');
  const proto = Object.getPrototypeOf(value);
  if (!Array.isArray(value) && proto !== Object.prototype && proto !== null) {
    throw new TypeError('Data bindings accept only plain objects and arrays');
  }
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      const result: unknown[] = [];
      for (let i = 0; i < value.length; i++) result.push(snapshot(value[i], seen));
      return result;
    }
    const result: Record<string, unknown> = {};
    for (const key of Object.keys(value)) {
      if (unsafeNames.has(key)) throw new TypeError(`Unsafe data key: ${key}`);
      result[key] = snapshot((value as Record<string, unknown>)[key], seen);
    }
    return result;
  } finally {
    seen.delete(value);
  }
}

export type ValueSnapshot = { data: unknown; encoded: string };
export function valueSnapshot(data: unknown): ValueSnapshot {
  return { data, encoded: JSON.stringify(data) };
}
