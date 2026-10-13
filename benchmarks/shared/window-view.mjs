import assert from 'node:assert/strict';
import { applyColumnPatch, canonicalColumnView } from './column-view.mjs';

const rangeFields = new Set(['windowStart', 'windowEnd', 'windowTotal', 'windowSize', 'windowVisible']);

export function applyWindowPatch(view, patch) {
  for (const [key, value] of Object.entries(patch)) {
    if (rangeFields.has(key)) view[key] = value;
    else applyColumnPatch(view, { [key]: value });
  }
}

// The expected model and requested viewport are supplied by the caller, never
// reconstructed from the implementation's rows()/view()/stats().
export function checkWindowView(view, arm, expected, requestedStart, visible, size = 30) {
  const start = Math.min(requestedStart, Math.max(0, expected.length - size));
  const end = visible ? Math.min(expected.length, start + size) : start;
  assert.deepEqual(Object.fromEntries([...rangeFields].map(key => [key, view[key]])), {
    windowStart: start, windowEnd: end, windowTotal: expected.length, windowSize: size, windowVisible: visible,
  });
  const nativeRows = canonicalColumnView(view, arm === 'column-list');
  assert.deepEqual(nativeRows, arm === 'window-list' ? expected.slice(start, end) : expected);
  const viewport = arm === 'window-list' ? nativeRows : visible ? nativeRows.slice(start, end) : [];
  assert.deepEqual(viewport, expected.slice(start, end));
  return { projectedRows: nativeRows.length, visibleRows: viewport.length,
    retainedViewBytes: Buffer.byteLength(JSON.stringify(view)) };
}
