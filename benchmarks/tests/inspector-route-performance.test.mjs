import assert from 'node:assert/strict';
import test from 'node:test';
import { inspectorPerformanceSteps, auditInspectorPerformanceStep,
  inspectorPerformanceDistribution } from '../shared/inspector-route-performance.mjs';

function fixture() {
  const step = inspectorPerformanceSteps(100)[0];
  const timing = { clock: 'wx.getPerformance().now', synchronousMs: 1, callbackMs: 20 };
  const submission = { patch: step.patch, polls: [{ state: 'complete', timing, data: { rows: step.rows } }] };
  const evidence = { routed: true, events: [], before: { state: { failures: 0, enabled: true, skipped: 0 } },
    after: { state: { failures: 0, enabled: true, skipped: 5 } },
    rows: step.rows.map(row => ({ key: row.id, text: row.text, color: 'rgb(18, 52, 86)', height: row.height + 'px' })) };
  return { step, submission, evidence };
}

test('performance business checks reject wrong projection, missing callback, diagnostic events and inactive routing', () => {
  const good = fixture(); assert.equal(auditInspectorPerformanceStep(good.step, good.submission, good.evidence).callbackMs, 20);
  for (const mutate of [f => { f.evidence.rows[99].key = 'wrong'; }, f => { f.submission.polls[0].state = 'pending'; },
    f => { f.evidence.events.push({}); }, f => { f.evidence.after.state.enabled = false; },
    f => { f.submission.polls[0].timing.callbackMs = null; }, f => { f.evidence.after.state.skipped = 0; }]) {
    const f = fixture(); mutate(f); assert.throws(() => auditInspectorPerformanceStep(f.step, f.submission, f.evidence));
  }
});

test('performance distributions retain every formal sample and expose the tail without inventing small-sample p99', () => {
  assert.deepEqual(inspectorPerformanceDistribution([100, 1, 2, 3, 4, 5]), {
    n: 6, min: 1, median: 3.5, p90: 100, max: 100, mean: 115 / 6 });
  for (const samples of [[], [0, 1, 2], [1, 2, 3, 4, NaN, 6], [-1, 2, 3, 4, 5, 6]])
    assert.throws(() => inspectorPerformanceDistribution(samples));
});
