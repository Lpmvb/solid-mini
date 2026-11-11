import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeCpuWindows } from '../cpu-profile-windows.mjs';

const profile = {
  startTime: 10000, endTime: 20000,
  nodes: [{ id: 1, callFrame: { functionName: '(root)', url: '' }, children: [2] },
    { id: 2, callFrame: { functionName: 'work', url: 'sdk.js' } }],
  samples: [2, 2, 2, 2, 2], timeDeltas: [2000, 2000, 2000, 2000, 2000],
};
const clock = { beforeStart: 0, afterStart: 0, beforeStop: 10, afterStop: 10 };

test('CPU windows keep complete intervals and exclude ambiguous edge weights', () => {
  const r = summarizeCpuWindows(profile, clock, [{ start: 1, end: 6 }]);
  assert.deepEqual(r.offset, { min: 10, max: 10, width: 0 });
  assert.deepEqual(r.totals, { insideMs: 4, uncertainMs: 2, outsideMs: 4 });
  assert.equal(r.summary.self[0].functionName, 'work');
  assert.equal(r.summary.self[0].sampledMs, 4);
  assert.equal(r.fullSampledMs, 10);
});

test('CPU window bounds retain uncertainty across the entire offset interval', () => {
  const r = summarizeCpuWindows(profile, { beforeStart: -1, afterStart: 1, beforeStop: 9, afterStop: 11 },
    [{ start: 2, end: 6 }]);
  assert.deepEqual(r.offset, { min: 9, max: 11, width: 2 });
  assert.deepEqual(r.totals, { insideMs: 0, uncertainMs: 8, outsideMs: 2 });
  assert.equal(r.summary, null);
});

test('CPU windows reject invalid clock and window evidence', () => {
  assert.throws(() => summarizeCpuWindows(profile, { ...clock, beforeStop: 11, afterStop: 11 }, []), /Incompatible/);
  assert.throws(() => summarizeCpuWindows(profile, { ...clock, beforeStart: NaN }, []), /clock brackets/);
  assert.throws(() => summarizeCpuWindows(profile, clock, [{ start: 3, end: 2 }]), /Invalid window/);
  assert.throws(() => summarizeCpuWindows(profile, clock, [{ start: 1, end: 5 }, { start: 4, end: 6 }]), /Overlapping/);
});
