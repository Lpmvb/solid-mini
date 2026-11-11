import assert from 'node:assert/strict';
import { summarizeCpuProfile } from './cpu-profile-summary.mjs';

// Keep a sample's whole weighted interval inside a window for every compatible
// clock offset. Boundary samples stay uncertain; never choose an offset midpoint.
export function summarizeCpuWindows(profile, clock, windows) {
  const full = summarizeCpuProfile(profile);
  const { beforeStart, afterStart, beforeStop, afterStop } = clock;
  const marks = [beforeStart, afterStart, beforeStop, afterStop];
  assert(marks.every(Number.isFinite) && marks.every((v, i) => i === 0 || v >= marks[i - 1]), 'Invalid clock brackets');
  const min = Math.max(profile.startTime / 1000 - afterStart, profile.endTime / 1000 - afterStop);
  const max = Math.min(profile.startTime / 1000 - beforeStart, profile.endTime / 1000 - beforeStop);
  assert(min <= max, 'Incompatible constant-offset clocks');
  let previous = -Infinity;
  for (const window of windows) {
    assert(Number.isFinite(window.start) && Number.isFinite(window.end) && window.start <= window.end, 'Invalid window');
    assert(window.start >= previous, 'Overlapping or unordered windows'); previous = window.end;
  }
  const weights = [], totals = { insideMs: 0, uncertainMs: 0, outsideMs: 0 }, counts = { inside: 0, uncertain: 0, outside: 0 };
  let time = profile.startTime, index = 0;
  for (const delta of profile.timeDeltas) {
    const lo = time / 1000 - max, hi = (time + delta) / 1000 - min; time += delta;
    while (index < windows.length && windows[index].end < lo) index++;
    let classification = 'outside';
    for (let i = index; i < windows.length && windows[i].start <= hi; i++) {
      const w = windows[i];
      if (lo >= w.start && hi <= w.end) { classification = 'inside'; break; }
      if (hi > w.start && lo < w.end) classification = 'uncertain';
    }
    counts[classification]++; totals[classification + 'Ms'] += delta / 1000;
    weights.push(classification === 'inside' ? delta : 0);
  }
  return { offset: { min, max, width: max - min }, windows: windows.length, counts, totals,
    fullSampledMs: full.sampledMs,
    summary: totals.insideMs > 0 ? summarizeCpuProfile({ ...profile, timeDeltas: weights }) : null };
}
