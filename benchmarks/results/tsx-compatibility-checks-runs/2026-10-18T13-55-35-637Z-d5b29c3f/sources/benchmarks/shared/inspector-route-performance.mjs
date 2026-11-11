import assert from 'node:assert/strict';

export const inspectorPerformanceScales = [100, 1000, 5000];
export const inspectorPerformanceOperations = ['install', 'leaf', 'reorder', 'clear'];
export const inspectorPerformanceRounds = 3;
export function inspectorPerformanceRows(size) {
  return Array.from({ length: size }, (_, i) => ({ id: 'p' + i, text: 'row-' + i, height: 24 + i % 3, color: '#123456' }));
}
export function inspectorPerformanceSteps(size) {
  const rows = inspectorPerformanceRows(size), changed = [{ ...rows[0], text: 'changed-' + size }, ...rows.slice(1)];
  return [
    { id: 'install', patch: { rows }, rows },
    { id: 'leaf', patch: { 'rows[0].text': changed[0].text }, rows: changed },
    { id: 'reorder', patch: { rows: [...changed].reverse() }, rows: [...changed].reverse() },
    { id: 'clear', patch: { rows: [] }, rows: [] },
  ];
}
export function auditInspectorPerformanceStep(step, submission, evidence) {
  assert.deepEqual(submission.patch, step.patch);
  assert.equal(submission.polls.at(-1).state, 'complete');
  const final = submission.polls.at(-1), timing = final.timing;
  assert(['wx.getPerformance().now', 'Date.now'].includes(timing.clock));
  for (const key of ['synchronousMs', 'callbackMs']) assert(Number.isFinite(timing[key]) && timing[key] >= 0);
  assert(timing.callbackMs >= timing.synchronousMs);
  assert.deepEqual(final.data.rows, step.rows);
  assert.deepEqual(evidence.rows, step.rows.map(row => ({ key: row.id, text: row.text,
    color: 'rgb(18, 52, 86)', height: row.height + 'px' })));
  assert.equal(evidence.events.length, 0);
  assert.equal(evidence.before.state.failures, 0); assert.equal(evidence.after.state.failures, 0);
  assert.equal(evidence.before.state.enabled, evidence.routed); assert.equal(evidence.after.state.enabled, evidence.routed);
  if (evidence.routed) assert(evidence.after.state.skipped > evidence.before.state.skipped);
  return { ...timing };
}
export function inspectorPerformanceDistribution(values) {
  assert(values.length >= 6 && values.every(value => Number.isFinite(value) && value >= 0));
  const sorted = [...values].sort((a, b) => a - b), middle = sorted.length / 2;
  return { n: sorted.length, min: sorted[0], median: Number.isInteger(middle)
    ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[Math.floor(middle)],
  p90: sorted[Math.ceil(sorted.length * 0.9) - 1], max: sorted.at(-1),
  mean: sorted.reduce((a, b) => a + b, 0) / sorted.length };
}
