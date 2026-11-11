import assert from 'node:assert/strict';

// Causality bounds an offset without assuming equal outbound/return latency.
// All pairs must share a constant app-minus-view clock offset for this run.
export function inspectorClockBounds(pairs) {
  assert(pairs.length > 0, 'Clock bounds need paired traffic');
  let min = -Infinity, max = Infinity, lowerWitness, upperWitness;
  for (const [index, p] of pairs.entries()) {
    assert([p.sentAt, p.producedAt, p.replySendAt, p.receivedAt].every(Number.isFinite));
    assert(p.sentAt <= p.receivedAt && p.producedAt <= p.replySendAt, 'Within-clock chronology');
    const lower = p.sentAt - p.producedAt, upper = p.receivedAt - p.replySendAt;
    if (lower > min) { min = lower; lowerWitness = index; }
    if (upper < max) { max = upper; upperWitness = index; }
  }
  assert(min <= max, 'Traffic has no compatible constant clock offset; do not infer delivery bounds');
  return { min, max, width: max - min, lowerWitness, upperWitness };
}

export function inspectorDeliveryBounds(pair, offset) {
  assert([pair.receivedAt, pair.replySendAt, offset.min, offset.max].every(Number.isFinite));
  assert(offset.min <= offset.max);
  const min = pair.receivedAt - pair.replySendAt - offset.max;
  const max = pair.receivedAt - pair.replySendAt - offset.min;
  assert(min >= 0 && min <= max, 'Delivery interval must be causal');
  return { min, max };
}
