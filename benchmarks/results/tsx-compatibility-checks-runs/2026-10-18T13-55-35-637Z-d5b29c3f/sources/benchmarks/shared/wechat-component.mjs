import assert from 'node:assert/strict';
import { columnLayoutArms, layoutFixture, layoutSteps, layoutStructureSteps,
  layoutTemplate, checkLayoutSample } from './wechat-column-layout.mjs';
import { rowsOf, rowsFromProps, propPath as propsPath } from './component-rows.mjs';

// Two page-level baselines plus custom-component arms. `props` selects how
// the page hands a row's hot field to the component: the whole row (`row`), a
// nested hot object (`hot`) or a scalar in its own property (`scalar`).
// `component: 'framework'` means the row component's own view state is owned by
// solid-mini through createBridge; `component: 'native-value'` publishes the
// same owned `revision` + `value` payload from a plain props observer. Both use
// the same WXML; their mount and submission scheduling still differ.
export const componentArms = [
  columnLayoutArms[0],
  columnLayoutArms[3],
  { name: 'flat-component', shape: 'flat', props: 'row', component: true },
  { name: 'split-component-hot', shape: 'scalar', props: 'hot', component: true },
  { name: 'split-component-scalar', shape: 'scalar', props: 'scalar', component: true },
  { name: 'framework-split-component', shape: 'scalar', props: 'scalar', component: 'framework' },
  { name: 'column-list-component', shape: 'scalar', props: 'scalar', window: true, component: true },
  { name: 'native-value-component', shape: 'scalar', props: 'scalar', component: 'native-value' },
  { name: 'native-deferred-component', shape: 'scalar', props: 'scalar', component: 'native-deferred' },
  { name: 'vue-split-component', shape: 'scalar', props: 'scalar', component: 'vue' },
  { name: 'framework-sync-component', shape: 'scalar', props: 'scalar', component: 'framework-sync' },
  { name: 'public-component', shape: 'scalar', props: 'scalar', component: 'public' },
  { name: 'public-list-component', shape: 'scalar', props: 'scalar', component: 'public-list' },
];

export const componentFixture = layoutFixture;
export const componentSteps = layoutSteps;
export const componentStructureSteps = layoutStructureSteps;
export { rowsOf };

const rangeFields = ['windowStart', 'windowEnd', 'windowTotal', 'windowSize', 'windowVisible'];
const structureIds = ['install', 'move', 'remove', 'append', 'clear'];
const rangeIds = ['range', 'hide', 'show', 'hidden-range'];
const rowIds = ['visible-one', 'visible-last', 'hidden-one', 'update-moved', 'metadata-one'];
const componentKey = key => key === 'componentRows' || key.startsWith('componentRows[');

/** The props path a single-row update must publish. A component arm cannot
 *  reach its component by patching the page's own column, so the row update
 *  carries the props path next to the page column it mirrors. */
function propPath(arm, id, total) {
  const field = id === 'metadata-one' ? 'city' : 'amount';
  const index = id === 'visible-last' ? total - 1 : 0;
  assert(total > 0, `${id} needs a non-empty page to name a row`);
  return propsPath(arm.shape, arm.props, index, field);
}

/** The page keys a component arm publishes on top of the page column. A page
 *  baseline answers `[]`; a component arm answers exactly the props path its
 *  own component reads. Non-windowed arms keep the props array while hidden,
 *  so only a windowed arm republishes it on a range or visibility change. */
export function componentKeysFor(arm, id, total) {
  if (!arm.component) return [];
  if (structureIds.includes(id)) return ['componentRows'];
  if (arm.window && rangeIds.includes(id)) return ['componentRows'];
  if (rowIds.includes(id)) return [propPath(arm, id, total)];
  return [];
}

/** The page's own column keys for a step, which the component arms must keep
 *  byte-identical to the page-level baselines of the same data shape. */
function expectedKeys(arm, id, total) {
  if (structureIds.includes(id)) {
    return ['listData', ...(arm.shape === 'flat' ? [] : ['listDataAmount']), ...rangeFields];
  }
  if (id === 'metadata-one') return ['listData[0].city'];
  if (['visible-one', 'visible-last', 'hidden-one', 'update-moved'].includes(id)) {
    const index = id === 'visible-last' ? total - 1 : 0;
    return [arm.shape === 'flat' ? `listData[${index}].amount` : `listDataAmount[${index}]`];
  }
  return rangeFields;
}

function layoutRange(rows, start, visible) {
  const windowStart = Math.min(start, Math.max(0, rows.length - 30));
  return { windowStart, windowEnd: visible ? Math.min(rows.length, windowStart + 30) : windowStart,
    windowTotal: rows.length, windowSize: 30, windowVisible: visible };
}

function replayPatch(replay, arm, patch) {
  for (const [path, value] of Object.entries(patch)) {
    if (rangeFields.includes(path)) { replay[path] = value; continue; }
    if (path === 'listData' || path === 'listDataAmount') { replay[path] = structuredClone(value); continue; }
    if (path === 'componentRows') { replay.componentRows = structuredClone(value); continue; }
    const props = /^componentRows\[(\d+)\](?:\.([\w.]+))?$/.exec(path);
    if (props) {
      const [, at, nested] = props;
      assert(Array.isArray(replay.componentRows) && Number(at) < replay.componentRows.length,
        `Missing props slot ${path}`);
      const [group, field] = (nested ?? '').split('.');
      if (!nested) replay.componentRows[Number(at)] = structuredClone(value);
      else if (field) {
        replay.componentRows[Number(at)][group] =
          { ...replay.componentRows[Number(at)][group], [field]: value };
      } else replay.componentRows[Number(at)][group] = structuredClone(value);
      continue;
    }
    const match = /^(listData|listDataAmount)\[(0|[1-9]\d*)\](?:\.(amount|city))?$/.exec(path);
    assert(match, `Unknown component patch path ${path}`);
    const [, name, at, field] = match;
    assert(Array.isArray(replay[name]) && Number(at) < replay[name].length, `Missing slot ${path}`);
    if (field) replay[name][Number(at)][field] = value;
    else {
      assert.equal(arm.shape === 'flat' ? 'listData' : 'listDataAmount', name, 'Row patch column');
      replay[name][Number(at)] = value;
    }
  }
}

/** Validates one measured step, including the component boundary. `model` is
 *  the page-scope row props witness read from the AppService; without it the
 *  component assertions would be assuming exactly what they should prove. */
export function checkComponentSample(snapshot, trace, arm, state, replay, id, model) {
  // The page-level baselines have no component boundary at all: they are
  // checked by the layout contract this experiment compares against.
  if (!arm.component) return checkLayoutSample(snapshot, trace, arm, state, replay, id);
  const result = arm.window
    ? checkWindowComponentSample(snapshot, trace, arm, state, replay, id, model)
    : checkPageComponentSample(snapshot, trace, arm, state, replay, id, model);
  assert.equal(trace.componentInstances, result.wxmlRows, 'One component instance per rendered row');
  assert.equal(trace.componentPending, 0, 'Component requests settled before acceptance');
  // A step that publishes no props makes no component request, so it cannot
  // have a confirmation time; one that does must report a settled,
  // non-negative time measured from the step start. The order relative to the
  // page callback is not asserted here: the two deliveries are independent.
  if (trace.componentCalls) {
    assert(Number.isFinite(trace.componentCallbackMs) && trace.componentCallbackMs >= 0,
      'Component confirmation measured from the step start');
  } else assert.equal(trace.componentCallbackMs, null, 'No component submission, no confirmation time');
  assert(trace.componentPeak <= 1, 'At most one in-flight component request per instance');
  assert.deepEqual(model.map(entry => entry.id),
    rowsOf(arm, state.rows, state.start, state.visible).map(entry => entry.id),
    'Component props expose the WXML keys');
  return result;
}

function checkPageComponentSample(snapshot, trace, arm, state, replay, id, model) {
  const { rows, visible } = state;
  const range = layoutRange(rows, state.start, visible);
  const fromProps = rowsFromProps(arm.shape, arm.props, model);
  // The props array is page state, so it mirrors every business row whether or
  // not the page currently renders them.
  assert.deepEqual(fromProps, rows, 'Component props rebuild the business model');
  assert.equal(snapshot.pending, 0);
  assert.equal(snapshot.componentPending, 0, 'Component callbacks settled before the page witness');
  assert.deepEqual(snapshot.model, rows, 'Independent business model');
  assert.deepEqual(snapshot.summary?.dataset, { start: range.windowStart, end: range.windowEnd,
    total: rows.length, visible, count: rows.length }, 'Range WXML');
  const rendered = visible ? rows : [];
  assert.equal(snapshot.rows.length, rendered.length, 'Component WXML count');
  for (let i = 0; i < rendered.length; i++) {
    assert.deepEqual(snapshot.rows[i].dataset, rendered[i], `Component row ${i}`);
    assert(snapshot.rows[i].width > 0 && Math.abs(snapshot.rows[i].height - 32) < .1, `Component row ${i} layout`);
  }
  for (const [name, predicate] of [['high', row => row.amount >= 20], ['low', row => row.amount < 20]]) {
    const branch = rendered.filter(predicate);
    assert.equal(snapshot[name].length, branch.length, `${name} count`);
    for (let i = 0; i < branch.length; i++) {
      assert.deepEqual(snapshot[name][i].dataset, { id: branch[i].id, amount: branch[i].amount });
      assert(snapshot[name][i].width > 0 && snapshot[name][i].height > 0);
    }
  }
  assert.equal(trace.pending, 0);
  assert.equal(trace.peak, 1);
  assert.equal(trace.calls, 1);
  assert.equal(trace.patches.length, 1);
  const submission = trace.submissions[0];
  for (const field of ['submitDelayMs', 'returnMs', 'nativeMs']) {
    assert(Number.isFinite(submission[field]) && submission[field] >= 0, field);
  }
  assert(Math.abs(trace.callbackMs - submission.submitDelayMs - submission.nativeMs) < .1, 'Timing segments');
  assert(trace.barrierMs >= trace.callbackMs);
  const patch = JSON.parse(trace.patches[0]);
  const rowKeys = Object.keys(patch).filter(key => !componentKey(key));
  const componentKeys = Object.keys(patch).filter(componentKey);
  assert.deepEqual(rowKeys.sort(), [...expectedKeys(arm, id, rows.length)].sort(), 'Exact row patch keys');
  assert.deepEqual(componentKeys.sort(), componentKeysFor(arm, id, rows.length).sort(),
    'Exact component props keys');
  replayPatch(replay, arm, patch);
  const managedView = Object.fromEntries(Object.entries(snapshot.view).filter(([key]) => key !== '__webviewId__'));
  assert.deepEqual(replay, managedView, 'Independent wire replay');
  assert.equal(snapshot.stats.boundRows, rows.length);
  return { wxmlRows: rendered.length, retainedViewBytes: Buffer.byteLength(JSON.stringify(managedView)),
    hostViewBytes: Buffer.byteLength(JSON.stringify(snapshot.view)) };
}

function checkWindowComponentSample(snapshot, trace, arm, state, replay, id, model) {
  const { rows, visible } = state;
  const range = layoutRange(rows, state.start, visible);
  const rendered = visible ? rows.slice(range.windowStart, range.windowEnd) : [];
  assert.deepEqual(rowsFromProps(arm.shape, arm.props, model), rendered,
    'Windowed component props rebuild the rendered slice');
  assert.equal(snapshot.pending, 0);
  assert.equal(snapshot.componentPending, 0, 'Component callbacks settled before the page witness');
  assert.deepEqual(snapshot.model, rows, 'Independent business model');
  assert.deepEqual(snapshot.summary?.dataset, { start: range.windowStart, end: range.windowEnd,
    total: rows.length, visible, count: rendered.length }, 'Window range WXML');
  assert.equal(snapshot.rows.length, rendered.length, 'Windowed component WXML count');
  for (let i = 0; i < rendered.length; i++) {
    assert.deepEqual(snapshot.rows[i].dataset, rendered[i], `Windowed component row ${i}`);
    assert(snapshot.rows[i].width > 0 && Math.abs(snapshot.rows[i].height - 32) < .1, `Windowed row ${i} layout`);
  }
  for (const [name, predicate] of [['high', row => row.amount >= 20], ['low', row => row.amount < 20]]) {
    const branch = rendered.filter(predicate);
    assert.equal(snapshot[name].length, branch.length, `${name} count`);
    for (let i = 0; i < branch.length; i++) {
      assert.deepEqual(snapshot[name][i].dataset, { id: branch[i].id, amount: branch[i].amount });
      assert(snapshot[name][i].width > 0 && snapshot[name][i].height > 0);
    }
  }
  assert.equal(trace.pending, 0);
  assert(trace.calls <= 1, 'Windowed updates submit at most one page patch');
  assert.equal(trace.calls, trace.patches.length);
  assert.equal(trace.calls, trace.submissions.length);
  assert.equal(trace.bytes, trace.patches.reduce((sum, json) => sum + Buffer.byteLength(json), 0));
  const index = id === 'visible-last' ? rows.length - 1 : 0;
  const rowUpdate = rowIds.includes(id);
  const boundUpdate = visible && index >= range.windowStart && index < range.windowEnd;
  const shouldSubmit = !rowUpdate || boundUpdate;
  assert.equal(trace.calls, Number(shouldSubmit), 'Windowed update submission count');
  if (!trace.calls) assert.equal(trace.callbackMs, null);
  for (const submission of trace.submissions) {
    for (const field of ['submitDelayMs', 'returnMs', 'nativeMs']) {
      assert(Number.isFinite(submission[field]) && submission[field] >= 0, field);
    }
    assert(Math.abs(trace.callbackMs - submission.submitDelayMs - submission.nativeMs) < .1, 'Timing segments');
    assert(trace.barrierMs >= trace.callbackMs);
  }
  for (const json of trace.patches) {
    const patch = JSON.parse(json);
    const at = index - range.windowStart, field = id === 'metadata-one' ? 'city' : 'amount';
    const expected = rowUpdate ? [
      field === 'amount' ? `listDataAmount[${at}]` : `listData[${at}].city`,
      propsPath(arm.shape, arm.props, at, field),
    ] : ['listData', 'listDataAmount', 'componentRows', ...rangeFields];
    assert.deepEqual(Object.keys(patch).sort(), expected.sort(), 'Exact window component patch keys');
    replayPatch(replay, arm, patch);
  }
  const managedView = Object.fromEntries(Object.entries(snapshot.view).filter(([key]) => key !== '__webviewId__'));
  assert.deepEqual(replay, managedView, 'Independent window wire replay');
  assert.deepEqual({ ...managedView, componentRows: undefined },
    { listData: rendered.map(({ amount, ...meta }) => meta),
      listDataAmount: rendered.map(row => row.amount), ...range, componentRows: undefined },
    'Window page columns match the rendered slice');
  return { wxmlRows: rendered.length, retainedViewBytes: Buffer.byteLength(JSON.stringify(managedView)),
    hostViewBytes: Buffer.byteLength(JSON.stringify(snapshot.view)) };
}

/** The page template keeps the page-level layout for baseline arms and swaps
 *  only the row boundary for component arms: the row body lives in the
 *  component's own WXML, so the page renders one tag per row. */
export function componentTemplate(arm, flat, split) {
  if (!arm.component) return layoutTemplate(arm, flat, split);
  const source = arm.shape === 'flat' ? flat : split;
  const head = source.slice(0, source.indexOf('<block'));
  const props = arm.shape === 'flat' ? 'row="{{item.row}}"'
    : arm.props === 'hot' ? 'meta="{{item.meta}}" hot="{{item.hot}}"'
      : 'meta="{{item.meta}}" amount="{{item.amount}}" scalar="{{true}}"';
  return `${head}<block wx:if="{{windowVisible}}">
  <block wx:for="{{componentRows}}" wx:key="id">
    <row-view ${props} />
  </block>
</block>\n`;
}

/** Drops the component props from one page patch, leaving the page's own page
 *  columns. Byte equality of the whole patch is not the invariant: a component
 *  arm adds the props path on purpose. */
export function stripComponentProps(patch) {
  const parsed = JSON.parse(patch);
  for (const key of Object.keys(parsed)) if (componentKey(key)) delete parsed[key];
  return JSON.stringify(parsed);
}

/** A component boundary must not change what the page publishes: within one
 *  data shape, every non-windowed arm must keep the same page columns as the
 *  page-level baseline of that shape, with only the props path added. Groups
 *  with a single arm have nothing to compare and are skipped. */
export function checkComponentControls(samples) {
  let compared = 0;
  for (const shape of ['flat', 'scalar']) {
    const members = samples.filter(sample => sample.arm.shape === shape && !sample.arm.window && sample.patch);
    if (members.length < 2) continue;
    const reference = members.find(sample => !sample.arm.component) ?? members[0];
    const expected = stripComponentProps(reference.patch);
    for (const member of members) {
      assert.equal(stripComponentProps(member.patch), expected,
        `Component boundary keeps the page columns: ${shape}/${member.arm.name}`);
      compared++;
    }
  }
  assert(compared > 0, 'Component control compares at least two arms of one data shape');
  return compared;
}
