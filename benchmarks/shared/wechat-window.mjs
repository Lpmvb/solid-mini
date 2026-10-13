import assert from 'node:assert/strict';
import { coupons } from './workloads.mjs';
import { checkWindowView, applyWindowPatch } from './window-view.mjs';

export const wechatWindowArms = ['create-list', 'bind-list', 'column-list', 'window-list'];
export const windowFixture = n => coupons(n).map((row, i) => ({ ...row, amount: i % 2 ? 20 : 19 }));
export function windowSteps(n) {
  const last = n, first = 1;
  return [
    { id: 'visible-one', operation: { type: 'update', key: first, patch: { amount: 20 } } },
    { id: 'offscreen-one', operation: { type: 'update', key: last, patch: { amount: 19 } } },
    { id: 'scroll-adjacent', operation: { type: 'range', start: 1 } },
    { id: 'jump-end', operation: { type: 'range', start: n - 30 } },
    { id: 'rapid-scroll', operation: { type: 'rapid',
      starts: Array.from({ length: 10 }, (_, i) => Math.floor((n - 30) * i / 10)) } },
    { id: 'hide', operation: { type: 'visible', visible: false } },
    { id: 'hidden-update', operation: { type: 'update', key: first, patch: { amount: 19 } } },
    { id: 'hidden-range', operation: { type: 'range', start: 0 } },
    { id: 'show', operation: { type: 'visible', visible: true } },
    { id: 'move-to-first', operation: { type: 'move', key: last, to: 0 } },
    { id: 'event-key-update', operation: { type: 'update', key: last, patch: { amount: 20 } } },
    { id: 'remove-first', operation: { type: 'remove', key: last } },
    { id: 'append', operation: { type: 'append', rows: windowFixture(10).map(row => ({ ...row, id: row.id + n + 100 })) } },
    { id: 'clear', operation: { type: 'clear' } },
  ];
}

export function applyWindowOperation(state, operation) {
  switch (operation.type) {
    case 'update': Object.assign(state.rows.find(row => row.id === operation.key), operation.patch); break;
    case 'range': state.start = operation.start; break;
    case 'rapid': state.start = operation.starts.at(-1); break;
    case 'visible': state.visible = operation.visible; break;
    case 'move': {
      const from = state.rows.findIndex(row => row.id === operation.key);
      state.rows.splice(operation.to, 0, state.rows.splice(from, 1)[0]); break;
    }
    case 'remove': state.rows.splice(state.rows.findIndex(row => row.id === operation.key), 1); break;
    case 'append': state.rows.push(...structuredClone(operation.rows)); break;
    case 'clear': state.rows.length = 0; break;
    default: throw new TypeError(`Unknown window operation ${operation.type}`);
  }
}

export function checkWindowSnapshot(snapshot, arm, state) {
  assert.equal(snapshot.pending, 0);
  assert.deepEqual(snapshot.model, state.rows, 'Full business model');
  const projection = checkWindowView(snapshot.view, arm, state.rows, state.start, state.visible);
  const start = Math.min(state.start, Math.max(0, state.rows.length - 30));
  const end = state.visible ? Math.min(state.rows.length, start + 30) : start;
  const rendered = !state.visible ? [] : arm === 'window-list' ? state.rows.slice(start, end) : state.rows;
  assert.deepEqual(snapshot.summary?.dataset, { start, end, total: state.rows.length,
    visible: state.visible, count: snapshot.view.listData.length }, 'WXML range metadata');
  assert.equal(snapshot.rows.length, rendered.length, 'Real WXML row count');
  for (let i = 0; i < rendered.length; i++) {
    assert.deepEqual(snapshot.rows[i].dataset, rendered[i], `WXML row ${i}`);
    assert(snapshot.rows[i].width > 0 && Math.abs(snapshot.rows[i].height - 32) < .1, `Row ${i} fixed height`);
  }
  for (const [branch, predicate] of [['high', row => row.amount >= 20], ['low', row => row.amount < 20]]) {
    const expected = rendered.filter(predicate);
    assert.equal(snapshot[branch].length, expected.length, `${branch} count`);
    for (let i = 0; i < expected.length; i++) {
      const node = snapshot[branch][i];
      assert.deepEqual(node.dataset, { id: expected[i].id, amount: expected[i].amount }, `${branch} ${i}`);
      assert(node.width > 0 && node.height > 0, `${branch} ${i} layout`);
    }
  }
  if (arm === 'window-list' && state.visible) {
    assert(Math.abs(snapshot.before?.height - start * 32) < .1, 'Leading spacer height');
    assert(Math.abs(snapshot.after?.height - (state.rows.length - end) * 32) < .1, 'Trailing spacer height');
  }
  const bound = arm === 'window-list' ? end - start : state.rows.length;
  assert.equal(snapshot.stats.boundRows, bound, 'Bound row count');
  return { ...projection, wxmlRows: rendered.length, boundRows: bound };
}

export function checkWindowTrace(trace, arm, state, replay, id) {
  assert.equal(trace.pending, 0);
  assert(trace.peak <= 1, 'At most one native request in flight');
  assert.equal(trace.calls, trace.patches.length);
  assert.equal(trace.bytes, trace.patches.reduce((sum, json) => sum + Buffer.byteLength(json), 0));
  assert(trace.barrierMs >= 0);
  if (!trace.calls) assert.equal(trace.callbackMs, null);
  else assert(trace.callbackMs >= 0);
  if (arm === 'window-list' && ['offscreen-one', 'hidden-update'].includes(id)) assert.equal(trace.calls, 0);
  if (id === 'install') assert.equal(trace.calls, 1);
  for (const json of trace.patches) applyWindowPatch(replay, JSON.parse(json));
  return checkWindowView(replay, arm, state.rows, state.start, state.visible);
}
