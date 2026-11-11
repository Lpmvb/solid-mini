import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectorClockBounds, inspectorDeliveryBounds } from '../inspector-clock-bounds.mjs';

test('asymmetric traffic constrains offset and delivery without choosing an offset midpoint', () => {
  // App clock is 100 ahead; the first exchange takes 1 outbound and 4 back.
  const a = { sentAt: 100, producedAt: 1, replySendAt: 1, receivedAt: 105 };
  const b = { sentAt: 110, producedAt: 12, replySendAt: 12, receivedAt: 113 };
  const delayed = { sentAt: 200, producedAt: 110, replySendAt: 110, receivedAt: 1210 };
  const offset = inspectorClockBounds([a,b,delayed]);
  assert.deepEqual(offset, { min: 99, max: 101, width: 2, lowerWitness: 0, upperWitness: 1 });
  assert.deepEqual(inspectorDeliveryBounds(delayed, offset), { min: 999, max: 1001 });
  assert.equal(offset.min <= 100 && 100 <= offset.max, true);
});

test('inconsistent offsets, missing clocks and impossible chronology are rejected', () => {
  const a = { sentAt: 100, producedAt: 1, replySendAt: 1, receivedAt: 102 };
  const b = { sentAt: 200, producedAt: 1, replySendAt: 1, receivedAt: 202 };
  assert.throws(() => inspectorClockBounds([]), /paired/);
  assert.throws(() => inspectorClockBounds([a,b]), /no compatible/);
  assert.throws(() => inspectorClockBounds([{ ...a, producedAt: NaN }]));
  assert.throws(() => inspectorClockBounds([{ ...a, replySendAt: 0 }]), /chronology/);
  assert.throws(() => inspectorDeliveryBounds(a, { min: 103, max: 104 }), /causal/);
});
