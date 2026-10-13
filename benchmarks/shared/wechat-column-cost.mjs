import assert from 'node:assert/strict';
import { checkWindowView } from './window-view.mjs';
import { checkWindowTrace, windowFixture } from './wechat-window.mjs';

export const columnCostArms = [
  { name: 'framework-flat', split: false, branches: true, framework: 'create-list' },
  { name: 'framework-split', split: true, branches: true, framework: 'column-list' },
  { name: 'native-flat', split: false, branches: true },
  { name: 'native-split', split: true, branches: true },
  { name: 'native-flat-plain', split: false, branches: false },
  { name: 'native-split-plain', split: true, branches: false },
];

export const costFixture = windowFixture;
export const costSteps = [
  { id: 'visible-one', operation: { type: 'update', key: 1, patch: { amount: 20 } } },
  { id: 'range', operation: { type: 'range', start: 1 } },
  { id: 'hide', operation: { type: 'visible', visible: false } },
  { id: 'hidden-one', operation: { type: 'update', key: 1, patch: { amount: 19 } } },
  { id: 'hidden-range', operation: { type: 'range', start: 0 } },
  { id: 'show', operation: { type: 'visible', visible: true } },
];

export function checkCostSample(snapshot, trace, descriptor, state, replay, id) {
  const arm = descriptor.split ? 'column-list' : 'create-list';
  assert.equal(snapshot.pending, 0);
  assert.deepEqual(snapshot.model, state.rows, 'Independent full model');
  const view = checkWindowView(snapshot.view, arm, state.rows, state.start, state.visible);
  checkWindowTrace(trace, arm, state, replay, id);
  assert.deepEqual(snapshot.summary?.dataset, { start: state.start,
    end: state.visible ? Math.min(state.rows.length, state.start + 30) : state.start,
    total: state.rows.length, visible: state.visible, count: state.rows.length }, 'Range WXML');
  const rendered = state.visible ? state.rows : [];
  assert.equal(snapshot.rows.length, rendered.length, 'WXML row count');
  for (let i = 0; i < rendered.length; i++) {
    assert.deepEqual(snapshot.rows[i].dataset, rendered[i], `Row ${i}`);
    assert(snapshot.rows[i].width > 0 && Math.abs(snapshot.rows[i].height - 32) < .1);
  }
  for (const [name, predicate] of [['high', row => row.amount >= 20], ['low', row => row.amount < 20]]) {
    const expected = descriptor.branches ? rendered.filter(predicate) : [];
    assert.equal(snapshot[name].length, expected.length, `${name} count`);
    for (let i = 0; i < expected.length; i++) {
      assert.deepEqual(snapshot[name][i].dataset, { id: expected[i].id, amount: expected[i].amount });
      assert(snapshot[name][i].width > 0 && snapshot[name][i].height > 0);
    }
  }
  assert.equal(trace.calls, 1, 'Exactly one native submission per operation');
  assert.equal(trace.submissions.length, 1);
  const submission = trace.submissions[0];
  for (const key of ['submitDelayMs', 'returnMs', 'nativeMs']) {
    assert(Number.isFinite(submission[key]) && submission[key] >= 0, key);
  }
  assert(Math.abs(trace.callbackMs - submission.submitDelayMs - submission.nativeMs) < .1,
    'Separate native duration from action-to-submission delay');
  assert.equal(snapshot.stats.boundRows, state.rows.length);
  return { ...view, wxmlRows: rendered.length };
}
