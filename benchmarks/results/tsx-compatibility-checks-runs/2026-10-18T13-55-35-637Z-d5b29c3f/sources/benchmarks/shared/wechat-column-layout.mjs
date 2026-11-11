import assert from 'node:assert/strict';
import { windowFixture } from './wechat-window.mjs';

export const columnLayoutArms = [
  { name: 'flat-local', shape: 'flat', expression: 'local' },
  { name: 'flat-index', shape: 'flat', expression: 'index' },
  { name: 'flat-template', shape: 'flat', expression: 'template' },
  { name: 'split-index', shape: 'scalar', expression: 'index' },
  { name: 'split-template', shape: 'scalar', expression: 'template' },
  { name: 'split-object-index', shape: 'object', expression: 'index' },
  { name: 'split-object-local', shape: 'object', expression: 'local' },
];
export const layoutFixture = windowFixture;
export const layoutSteps = n => [
  { id: 'visible-one', operation: { type: 'update', key: 1, patch: { amount: 20 } } },
  { id: 'visible-last', operation: { type: 'update', key: n, patch: { amount: 19 } } },
  { id: 'metadata-one', operation: { type: 'update', key: 1, patch: { city: 'changed-city' } } },
  { id: 'range', operation: { type: 'range', start: 1 } },
  { id: 'hide', operation: { type: 'visible', visible: false } },
  { id: 'hidden-one', operation: { type: 'update', key: 1, patch: { amount: 19 } } },
  { id: 'hidden-range', operation: { type: 'range', start: 0 } },
  { id: 'show', operation: { type: 'visible', visible: true } },
];
export const layoutStructureSteps = n => [
  { id: 'move', operation: { type: 'move', key: n, to: 0 } },
  { id: 'update-moved', operation: { type: 'update', key: n, patch: { amount: 20 } } },
  { id: 'remove', operation: { type: 'remove', key: n } },
  { id: 'append', operation: { type: 'append', rows: layoutFixture(2).map(row => ({ ...row, id: row.id + n })) } },
  { id: 'clear', operation: { type: 'clear' } },
];
const rangeFields = ['windowStart', 'windowEnd', 'windowTotal', 'windowSize', 'windowVisible'];

export function layoutTemplate(arm, flat, split) {
  if (arm.expression === 'template') {
    const local = flat.slice(flat.indexOf('  <view wx:for'));
    const row = local.slice(0, local.indexOf('\n</block>'))
      .replace(' wx:for="{{listData}}" wx:key="id"', '')
      .replaceAll('item.amount', 'amount').replaceAll('item.', 'meta.');
    return `<template name="cost-row">\n${row}\n</template>\n` +
      flat.slice(0, flat.indexOf('<block')) +
      `<block wx:if="{{windowVisible}}">
  <block wx:for="{{listData}}" wx:for-index="rowIndex" wx:key="id">
    <template is="cost-row" data="{{meta: item, amount: ${arm.shape === 'flat' ? 'item.amount' : 'listDataAmount[rowIndex]'}}}" />
  </block>
</block>\n`;
  }
  if (arm.shape === 'flat') return arm.expression === 'local' ? flat
    : flat.replace(' wx:key="id"', ' wx:for-index="rowIndex" wx:key="id"')
      .replaceAll('item.amount', 'listData[rowIndex].amount');
  if (arm.shape === 'scalar') return split;
  if (arm.expression === 'index') return split.replaceAll('listDataAmount[rowIndex]', 'listDataAmount[rowIndex].amount');
  return split.replace('wx:for="{{listData}}"', 'wx:for="{{listDataAmount}}"')
    .replaceAll('listDataAmount[rowIndex]', 'item.amount')
    .replaceAll(/item\.(type|city|limit|valid|date)/g, 'listData[rowIndex].$1');
}

// Replay the wire format independently, including object-column paths that the
// scalar-column contract deliberately does not support.
export function replayLayoutPatch(view, patch) {
  for (const [path, value] of Object.entries(patch)) {
    if (rangeFields.includes(path) || ['listData', 'listDataAmount'].includes(path)) {
      view[path] = structuredClone(value);
      continue;
    }
    const match = /^(listData|listDataAmount)\[(0|[1-9]\d*)\](?:\.(amount|city))?$/.exec(path);
    assert(match, `Unknown layout patch path ${path}`);
    const [, name, index, field] = match;
    assert(Array.isArray(view[name]) && Number(index) < view[name].length, `Missing slot ${path}`);
    if (field) {
      assert(view[name][index] && typeof view[name][index] === 'object', `Missing object ${path}`);
      view[name][index][field] = value;
    } else {
      assert.equal(name, 'listDataAmount');
      assert.equal(typeof view[name][index], 'number');
      view[name][index] = value;
    }
  }
}

export function canonicalLayoutView(view, arm) {
  assert(Array.isArray(view.listData));
  if (arm.shape === 'flat') {
    assert(!Object.hasOwn(view, 'listDataAmount'), 'Flat view has a stale column');
    return view.listData;
  }
  assert.equal(view.listData.length, view.listDataAmount?.length, 'Column lengths');
  return view.listData.map((meta, index) => {
    assert(!Object.hasOwn(meta, 'amount'), 'Hot field duplicated in metadata');
    const hot = view.listDataAmount[index];
    if (arm.shape === 'object') {
      assert.deepEqual(Object.keys(hot).sort(), ['amount', 'id'], 'Object-column shape');
      assert.equal(hot.id, meta.id, 'Object-column key alignment');
    } else assert.equal(typeof hot, 'number');
    return { ...meta, amount: arm.shape === 'object' ? hot.amount : hot };
  });
}

export function checkLayoutSample(snapshot, trace, arm, state, replay, id) {
  const { rows, start, visible } = state;
  const range = { windowStart: Math.min(start, Math.max(0, rows.length - 30)),
    windowTotal: rows.length, windowSize: 30, windowVisible: visible };
  range.windowEnd = visible ? Math.min(rows.length, range.windowStart + 30) : range.windowStart;
  assert.equal(snapshot.pending, 0);
  assert.deepEqual(snapshot.model, rows, 'Independent business model');
  assert.deepEqual(canonicalLayoutView(snapshot.view, arm), rows, 'Page view');
  assert.deepEqual(Object.fromEntries(rangeFields.map(key => [key, snapshot.view[key]])), range);
  assert.deepEqual(snapshot.summary?.dataset, { start: range.windowStart, end: range.windowEnd,
    total: rows.length, visible, count: rows.length }, 'Range WXML');
  const rendered = visible ? rows : [];
  assert.equal(snapshot.rows.length, rendered.length, 'WXML count');
  for (let i = 0; i < rendered.length; i++) {
    assert.deepEqual(snapshot.rows[i].dataset, rendered[i], `WXML row ${i}`);
    assert(snapshot.rows[i].width > 0 && Math.abs(snapshot.rows[i].height - 32) < .1);
  }
  for (const [name, predicate] of [['high', row => row.amount >= 20], ['low', row => row.amount < 20]]) {
    const expected = rendered.filter(predicate);
    assert.equal(snapshot[name].length, expected.length, `${name} count`);
    for (let i = 0; i < expected.length; i++) {
      assert.deepEqual(snapshot[name][i].dataset, { id: expected[i].id, amount: expected[i].amount });
      assert(snapshot[name][i].width > 0 && snapshot[name][i].height > 0);
    }
  }
  assert.equal(trace.pending, 0);
  assert.equal(trace.peak, 1);
  assert.equal(trace.calls, 1);
  assert.equal(trace.patches.length, 1);
  assert.equal(trace.submissions.length, 1);
  assert.equal(trace.bytes, Buffer.byteLength(trace.patches[0]));
  const submission = trace.submissions[0];
  for (const field of ['submitDelayMs', 'returnMs', 'nativeMs']) {
    assert(Number.isFinite(submission[field]) && submission[field] >= 0, field);
  }
  assert(Math.abs(trace.callbackMs - submission.submitDelayMs - submission.nativeMs) < .1, 'Timing segments');
  assert(Number.isFinite(trace.barrierMs) && trace.barrierMs >= trace.callbackMs);
  const index = id === 'visible-last' ? rows.length - 1 : 0;
  const patchKeys = ['install', 'move', 'remove', 'append', 'clear'].includes(id)
    ? ['listData', ...(arm.shape === 'flat' ? [] : ['listDataAmount']), ...rangeFields]
    : id === 'metadata-one' ? ['listData[0].city']
      : ['visible-one', 'visible-last', 'hidden-one', 'update-moved'].includes(id)
        ? [arm.shape === 'flat' ? `listData[${index}].amount`
          : `listDataAmount[${index}]${arm.shape === 'object' ? '.amount' : ''}`] : rangeFields;
  const patch = JSON.parse(trace.patches[0]);
  assert.deepEqual(Object.keys(patch).sort(), [...patchKeys].sort(), 'Exact patch keys');
  replayLayoutPatch(replay, patch);
  const managedView = Object.fromEntries(Object.entries(snapshot.view).filter(([key]) => key !== '__webviewId__'));
  assert.deepEqual(replay, managedView, 'Independent wire replay');
  assert.equal(snapshot.stats.boundRows, rows.length);
  return { wxmlRows: rendered.length, retainedViewBytes: Buffer.byteLength(JSON.stringify(managedView)),
    hostViewBytes: Buffer.byteLength(JSON.stringify(snapshot.view)) };
}

export function checkLayoutControls(samples) {
  for (const shape of ['flat', 'scalar', 'object']) {
    const arms = columnLayoutArms.filter(arm => arm.shape === shape);
    const matching = arms.map(arm => {
      const sample = samples.find(s => s.arm === arm.name);
      assert(sample, `Missing control ${arm.name}`);
      return sample;
    });
    for (const sample of matching) assert.equal(sample.patches[0], matching[0].patches[0],
      `Byte-identical ${shape} patches`);
  }
  if (['range', 'hide', 'hidden-range', 'show'].includes(samples[0].id)) {
    for (const sample of samples) assert.equal(sample.patches[0], samples[0].patches[0], 'All range patches identical');
  }
}
