import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { buildComponent, buildPage, compileModule } from '../compiler/index.mjs';
import { appGuest } from './helpers/app-guest.mjs';
import { tsxGuest } from './helpers/tsx-guest.mjs';

const directory = await mkdtemp(path.join(tmpdir(), 'solid-mini-native-text-'));
const entry = path.join(directory, 'entry.tsx');
await writeFile(entry, `import { createSignal } from 'solid-js';
import { useInstance } from 'solid-mini';
export default function Native(props: { info: any }) {
  const host = useInstance();
  const [selected, select] = createSignal(false);
  host.select = () => select(value => !value);
  return <view class={selected() ? 'selected' : ''}>{props.info.value}</view>;
}`);
const built = await buildComponent({ entry, outdir: directory,
  properties: { info: Object }, development: process.execArgv.includes('--conditions=development') });
await writeFile(path.join(directory, 'app.js'), 'App({});');
const wxml = await readFile(built.wxml, 'utf8');
test.after(() => rm(directory, { recursive: true, force: true }));
const plain = value => JSON.parse(JSON.stringify(value));
const nativeExpression = [...wxml.trim().split('\n').at(-1).matchAll(/\{\{([^{}]+)\}\}/g)]
  .map(match => match[1]).find(value => value.includes('info.value'));
const evaluateText = new Function('__sm', 'info', `return (${nativeExpression})`);
const classExpression = wxml.trim().split('\n').at(-1).match(/class="\{\{([^{}]+)\}\}"/)[1];
const evaluateClass = new Function('__sm', 'info', '__sm_s0', `return (${classExpression})`);
// WXML reads through a missing record as undefined; an eager root has none until an override.
const display = guest => {
  const value = evaluateText(guest.target.data.__sm ?? {}, guest.target.properties.info);
  assert.notEqual(value, null, 'WXML must receive an explicit blank rather than null');
  assert.notEqual(value, undefined, 'WXML must receive an explicit blank rather than undefined');
  return String(value);
};
function guest(value = 1, automatic = true) {
  const g = appGuest({ outdir: directory, runtime: built.runtime }); g.load(built.javascript);
  const definition = g.components[0], host = g.host({ info: { value } }, automatic);
  definition.lifetimes.attached.call(host.target); g.runtime.flush();
  const notify = () => { Object.values(definition.observers)[0].call(host.target); g.runtime.flush(); };
  const update = value => {
    // Native properties and renderer values must share the guest realm.
    host.target.properties.info.value = typeof value === 'object' && value !== null
      ? g.host({ value }).target.properties.value : value;
    notify();
  };
  return { ...g, ...host, definition, update, notify,
    detach: () => definition.lifetimes.detached.call(host.target) };
}

test('native text lowers only unshadowed declared entry props and forwards native scope', () => {
  assert.match(wxml, /__sm_p_info\.value/);
  assert.doesNotMatch(wxml, /\.complex|n1\.node/, 'Native text has no generic child placeholder');
  const root = wxml.trim().split('\n').at(-1);
  assert.doesNotMatch(root, /__sm\.r\b/, 'WXML draws this root from properties and declared state without a first frame');
  assert.match(root, /class="\{\{__sm\.n0 \? __sm\.n0\.v : \(.*__sm_s0.*\)\}\}"/);
  assert.match(root, /\{\{__sm\.n1 \? __sm\.n1\.v : \(info\.value === true/);
  for (const [, data] of wxml.matchAll(/<template[^>]* data="([^"]*)"/g)) {
    assert.match(data, /^\{\{[^{}]+\}\}$/, 'Template data must use flat fields with balanced WXML delimiters');
  }
  const compile = source => compileModule(source, { component: true, nativeProperties: ['info'] });
  for (const source of [
    'export default (props) => <view>{props.info.value}</view>',
    'export default function(props){return <view>{props.info.value}</view>}',
  ]) assert.match(compile(source).wxml, /__sm_p_info\.value/);
  for (const source of [
    'export default props => <view>{props.other.value}</view>',
    'export default props => <view>{props.info["value"]}</view>',
    'export default props => <view>{props.info?.value}</view>',
    'export default props => { props = other; return <view>{props.info.value}</view> }',
    'export default props => { for (props of rows) {} return <view>{props.info.value}</view> }',
    'export default props => { for (props in rows) {} return <view>{props.info.value}</view> }',
    'export default props => { for ({ props } of rows) {} return <view>{props.info.value}</view> }',
    'export default props => { props++; return <view>{props.info.value}</view> }',
    'export default props => { --props; return <view>{props.info.value}</view> }',
    'export default props => { props.info.value++; return <view>{props.info.value}</view> }',
    'export default props => { delete props.info; return <view>{props.info.value}</view> }',
    'export default (...props) => <view>{props.info.value}</view>',
    'export default props => { { let props = other; return <view>{props.info.value}</view> } }',
    'export default props => <view>{items.map(props => <text>{props.info.value}</text>)}</view>',
    'export default function Entry(props) { const nested = () => Entry(props); return <view>{props.info.value}</view> }',
  ]) assert.doesNotMatch(compile(source).wxml, /__sm_p_info\.value/);
});

test('native root aliases preserve dollar names and generated-slot-like property names', async () => {
  const entry = path.join(directory, 'dollar.tsx');
  await writeFile(entry, 'export default props => <view class={props.v0}>{props.$info$.value}{props.$$.value}</view>');
  const output = await buildComponent({ entry, outdir: path.join(directory, 'dollar'),
    properties: { '$info$': Object, '$$': Object, v0: String } });
  const wxml = await readFile(output.wxml, 'utf8');
  const root = wxml.trim().split('\n').at(-1);
  assert.match(root, /\$info\$\.value/);
  assert.match(root, /\$\$\.value/);
  assert.doesNotMatch(root, /__sm_p_\$info\$(?!:)/);
  assert.match(root, /class="{{__sm\.n0 \? __sm\.n0\.v : \(v0\)}}"/, 'A property named like a slot stays a property');
  assert.match(wxml, /__sm_p_v0: __sm_p_v0/, 'Nested templates still receive the native scope');
});

test('scalar native props avoid text projections and all echo writes, including same-object changes', () => {
  const g = guest(1);
  assert.equal(g.patches.length, 0, 'Properties and the declared signal default need no first frame');
  assert.equal(g.target.data.__sm, undefined);
  assert.equal(g.definition.data.__sm_s0, false);
  assert.equal(evaluateClass({}, g.target.properties.info, g.definition.data.__sm_s0), '');
  for (const value of [2, 'next', true, false, null, undefined, 0, -0, '', '0', 'false', 'true', -2.5]) {
    g.update(value);
    assert.equal(display(g), typeof value === 'boolean' ? '' : String(value ?? ''));
  }
  assert.equal(g.patches.length, 0, 'Native props already reach WXML without a renderer write');
  g.target.select(); g.runtime.flush();
  assert.equal(g.patches.length, 1);
  assert.deepEqual(g.patches[0], { __sm_s0: true }, 'WXML derives the class from the sent state');
  assert.equal(evaluateClass({}, g.target.properties.info, g.target.data.__sm_s0), 'selected');
  g.target.select(); g.target.select(); g.runtime.flush();
  assert.equal(g.patches.length, 1, 'A state that settles on its sent value is not resent');
  assert.deepEqual(g.errors, []); g.detach();
});

test('fixed native For leaves inline without changing keyed row descriptors or ambiguous components', () => {
  const options = { nativeComponents: { 'coupon-card': '/card' } };
  const compile = (imports, body) => compileModule(`${imports}
    export default () => <view>${body}</view>`, options).wxml;
  const imports = "import { For as Each } from 'solid-js';";
  const inline = compile(imports, '<Each each={rows()}>{row => <coupon-card info={row}/>}</Each>');
  assert.match(inline, /wx:for="{{c0\.items}}" wx:key="k"><coupon-card info="{{item\.v0}}"/);
  assert.match(inline, /<template name="[^"]+"><coupon-card info="{{v0}}"/);
  for (const [header, body] of [
    [imports, '<Each each={rows()} fallback={<text/>}>{row => <coupon-card info={row}/>}</Each>'],
    [imports, '<Each each={rows()}>{row => <Logical info={row}/>}</Each>'],
    [imports, '<Each each={rows()}>{row => { return <coupon-card info={row}/> }}</Each>'],
    ["import { For as Each } from './custom';", '<Each each={rows()}>{row => <coupon-card info={row}/>}</Each>'],
    [imports + ' function shadow(Each) { return Each; }', '<Each each={rows()}>{row => <coupon-card info={row}/>}</Each>'],
  ]) assert.doesNotMatch(compile(header, body), /wx:for="{{c0\.items}}"/);
});

test('invalid native text retains the last valid text, reports errors, and recovers under backpressure', () => {
  const g = guest('before', false);
  assert.equal(g.patches.length, 0);
  g.update({ bad: 'object' });
  assert.equal(g.errors.length, 1);
  assert.deepEqual(g.patches, [{ '__sm.n1': { bad: true, v: 'before' } }]);
  assert.equal(display(g), 'before');
  g.update('after');
  assert.equal(g.patches.length, 1, 'The recovery waits for the request in flight');
  g.callbacks[0](); g.runtime.flush();
  assert.deepEqual(g.patches[1], { '__sm.n1': null });
  assert.equal(display(g), 'after');
  g.callbacks[0](); g.runtime.flush();
  assert.equal(g.patches.length, 2, 'Duplicate callback must not release a newer frame');
  g.callbacks[1](); g.runtime.flush();
  g.update('latest'); assert.equal(g.patches.length, 2);
  g.detach(); g.update({ invalid: true }); assert.equal(g.errors.length, 1);
});

test('native arrays display their joined text through one override and return to the scalar path', () => {
  const g = guest('start');
  g.update([1, 'two', [3]]);
  assert.deepEqual(plain(g.target.data.__sm.n1), { v: '1two3' });
  assert.equal(display(g), '1two3');
  g.update([4]);
  assert.equal(display(g), '4');
  g.update({ invalid: true });
  assert.equal(g.errors.length, 1, 'An invalid value is reported exactly once');
  assert.equal(display(g), '4', 'The last valid text stays visible');
  g.update('scalar');
  assert.equal(g.target.data.__sm.n1, null);
  assert.equal(display(g), 'scalar');
  const count = g.patches.length;
  g.update('no echo'); assert.equal(g.patches.length, count);
  g.detach(); assert.equal(g.errors.length, 1);
});

test('native blank values and nested blanks never serialize null text', () => {
  const g = guest(null);
  assert.equal(display(g), '');
  g.update({ invalid: true });
  assert.equal(display(g), '');
  g.update([true, null, [false, undefined, 0]]);
  assert.deepEqual(plain(g.target.data.__sm.n1), { v: '0' });
  g.update([null, [false]]);
  assert.deepEqual(plain(g.target.data.__sm.n1), { v: '' });
  g.update(false); assert.equal(display(g), '');
  g.update({ invalid: true }); assert.equal(display(g), '');
  g.update('back'); assert.equal(display(g), 'back');
  assert.equal(g.errors.length, 2); g.detach();
});

test('nonfinite and non-JSON native values keep the prior text', () => {
  const g = guest(7);
  g.update(NaN);
  assert.equal(g.errors.length, 1);
  assert.deepEqual(plain(g.target.data.__sm.n1), { bad: true, v: 7 });
  assert.equal(display(g), '7');
  for (const value of [Infinity, -Infinity, [1, { invalid: true }]]) {
    g.update(value);
    assert.equal(display(g), '7');
  }
  // Native properties are JSON; a function can only be a host fault.
  g.update(() => 'accessor');
  assert.equal(display(g), '7');
  assert.equal(g.errors.length, 5);
  g.update(8);
  assert.equal(g.target.data.__sm.n1, null);
  assert.equal(display(g), '8');
  g.detach();
});

test('dense complete row updates coalesce while sparse updates, failures and backpressure retain latest values', async () => {
  const entry = path.join(directory, 'dense.tsx');
  await writeFile(entry, `import { For } from 'solid-js';
import { createStore } from 'solid-mini';
export default function Page() {
  const [state, set] = createStore({ rows: [{ value: 1 }, { value: 2 }] });
  Object.assign(globalThis.__test, {
    all: () => set(s => { s.rows.forEach(row => row.value++); }),
    one: () => set(s => { s.rows[1].value++; }),
    reverse: () => set(s => { s.rows.reverse(); })
  });
  return <view><For each={state.rows}>{row => <input value={row}/>}</For></view>;
}`);
  const output = await buildPage({ entry, outdir: path.join(directory, 'dense'),
    development: process.execArgv.includes('--conditions=development') });
  const g = tsxGuest(output, { automatic: false }); g.flush();
  g.call('all'); g.flush(); assert.equal(g.patches.length, 1);
  g.callbacks[0](); g.flush();
  const [key] = Object.keys(g.patches[1]); assert.match(key, /\.items$/);
  assert.deepEqual(g.patches[1][key].map(row => row.v0.value), [2, 3]);
  g.call('one'); g.flush(); g.callbacks[0](); assert.equal(g.patches.length, 2);
  g.callbacks[1](); g.flush();
  assert.match(Object.keys(g.patches[2])[0], /\.items\[1\]\.v0$/);
  g.callbacks[2](); g.flush();
  g.failNext(); g.call('all'); g.flush(); assert.equal(g.errors.length, 1);
  g.call('reverse'); g.flush();
  assert.deepEqual(g.patches.at(-1)[key].map(row => row.v0.value), [5, 3]);
  g.unload(); const count = g.patches.length;
  g.callbacks.at(-1)(); assert.equal(g.patches.length, count);
});


test('flat native rows preserve keys and event owners through reorder, update and removal', async () => {
  const entry = path.join(directory, 'events.tsx');
  await writeFile(entry, `import { For } from 'solid-js';
import { createStore } from 'solid-mini';
export default function Page() {
  const [state, set] = createStore({ rows: [{ id: 'a', value: 1 }, { id: 'b', value: 2 }] });
  Object.assign(globalThis.__test, { taps: [],
    reverse: () => set(s => { s.rows.reverse(); }),
    one: () => set(s => { s.rows[0].value++; }),
    remove: () => set(s => { s.rows.shift(); })
  });
  return <view><For each={state.rows}>{row => <button id={row.id} value={row.value}
    onTap={() => globalThis.__test.taps.push(row.id)}/>}</For></view>;
}`);
  const output = await buildPage({ entry, outdir: path.join(directory, 'events'),
    development: process.execArgv.includes('--conditions=development') });
  const g = tsxGuest(output); g.flush();
  const rows = () => g.host.data.__sm.c0.items;
  const initial = plain(rows());
  assert(initial.every(row => !('t' in row) && !('node' in row)));
  const retained = g.host.__sm_event;
  const tap = id => { retained.call(g.host, { type: 'tap', currentTarget: { dataset: { smTap: id } }, detail: {} }); g.flush(); };
  g.call('reverse'); g.flush();
  assert.deepEqual(plain(rows()).map(row => row.k), initial.map(row => row.k).reverse());
  tap(initial[1].e0); assert.deepEqual(plain(g.state.taps), ['b']);
  g.call('one'); g.flush();
  assert.equal(rows()[0].v1, 3);
  assert.match(Object.keys(g.patches.at(-1))[0], /\.items\[0\]\.v1$/);
  g.call('remove'); g.flush(); tap(initial[1].e0);
  assert.deepEqual(plain(g.state.taps), ['b']);
  tap(initial[0].e0); assert.deepEqual(plain(g.state.taps), ['b', 'a']);
  g.unload(); tap(initial[0].e0); assert.deepEqual(plain(g.state.taps), ['b', 'a']);
  assert.deepEqual(g.errors, []);
});

test('clearing a static native list replaces the row array once and can grow again', async () => {
  const entry = path.join(directory, 'clear.tsx');
  await writeFile(entry, `import { For } from 'solid-js';
import { createStore } from 'solid-mini';
export default function Page() {
  const [state, set] = createStore({ rows: [{ id: 'a', value: 1 }, { id: 'b', value: 2 }] });
  Object.assign(globalThis.__test, { taps: [],
    clear: () => set(s => { s.rows.splice(0, s.rows.length); }),
    grow: () => set(s => { s.rows.push({ id: 'c', value: 3 }); }),
  });
  return <view><For each={state.rows}>{row => <button id={row.id} value={row.value}
    onTap={() => globalThis.__test.taps.push(row.id)}/>}</For></view>;
}`);
  const output = await buildPage({ entry, outdir: path.join(directory, 'clear'),
    development: process.execArgv.includes('--conditions=development') });
  const g = tsxGuest(output); g.flush();
  const items = () => g.host.data.__sm.c0.items;
  assert.equal(items().length, 2);
  const before = g.patches.length;
  g.call('clear'); g.flush();
  assert.equal(g.patches.length, before + 1);
  assert.deepEqual(items(), []);
  g.call('grow'); g.flush();
  assert.equal(items().length, 1);
  assert.match(JSON.stringify(items()[0]), /"c"/);
  assert.deepEqual(g.errors, []);
  g.unload();
});

test('a multi-field row compiles to parallel columns and patches one cell', async () => {
  const entry = path.join(directory, 'columns.tsx');
  await writeFile(entry, `import { For, createStore } from 'solid-js';
export default function Page() {
  const [rows, setRows] = createStore([{ id: 1, amount: 0 }, { id: 2, amount: 4 }]);
  Object.assign(globalThis.__test, { one: () => setRows(draft => { draft[1].amount = 9; }) });
  return <view><For each={rows}>{row => <text class="n" data-id={row.id}>{row.amount}</text>}</For></view>;
}`);
  const output = await buildPage({ entry, outdir: path.join(directory, 'columns'),
    development: process.execArgv.includes('--conditions=development') });
  const wxml = await readFile(output.wxml, 'utf8');
  assert.match(wxml, /wx:for="\{\{v0\}\}" wx:for-item="item" wx:for-index="index" wx:key="\*this"/);
  assert.match(wxml, /data-id="\{\{v0\[index\]\}\}"/);
  assert.match(wxml, /\{\{v1\[index\]\}\}/);
  const g = tsxGuest(output); g.flush();
  assert.deepEqual(g.host.data.__sm.v0, [1, 2]);
  assert.deepEqual(g.host.data.__sm.v1, [0, 4]);
  g.call('one'); g.flush();
  assert.equal(g.patches.at(-1)['__sm.v1[1]'], 9);
  assert.equal(g.patches.at(-1)['__sm.v0[1]'], undefined);
  g.unload();
  assert.deepEqual(g.errors, []);
});

test('a plain text column compiles to one wx:for and patches changed indexes', async () => {
  const entry = path.join(directory, 'column.tsx');
  await writeFile(entry, `import { For, createStore } from 'solid-js';
export default function Page() {
  const [rows, setRows] = createStore([{ id: 1, amount: 0 }, { id: 2, amount: 4 }]);
  Object.assign(globalThis.__test, {
    one: () => setRows(draft => { draft[1].amount = 9; }),
    all: () => setRows(draft => { for (const row of draft) row.amount++; }),
    grow: () => setRows(draft => { draft.push({ id: 3, amount: 1 }); }),
  });
  return <view>
    <For each={rows}>{row => <text class="n">{row.amount}</text>}</For>
    <For each={rows} fallback={<text>none</text>}>{row => <text>{row.amount}</text>}</For>
  </view>;
}`);
  const output = await buildPage({ entry, outdir: path.join(directory, 'column'),
    development: process.execArgv.includes('--conditions=development') });
  const wxml = await readFile(output.wxml, 'utf8');
  assert.match(wxml, /<text wx:for="\{\{v0\}\}" wx:for-item="item" class="n">\{\{item\}\}<\/text>/);
  assert.equal([...wxml.matchAll(/wx:for-item="item"/g)].length, 1);
  assert.match(wxml, /<text>none<\/text>/);
  const g = tsxGuest(output); g.flush();
  assert.deepEqual(g.host.data.__sm.v0, [0, 4]);
  const start = g.patches.length;
  g.call('one'); g.flush();
  assert.equal(g.patches.length, start + 1);
  assert.equal(g.patches.at(-1)['__sm.v0[1]'], 9);
  g.call('all'); g.flush();
  assert.deepEqual(g.patches.at(-1)['__sm.v0'], [1, 10]);
  g.call('grow'); g.flush();
  assert.deepEqual(g.patches.at(-1)['__sm.v0'], [1, 10, 1]);
  g.unload();
  assert.deepEqual(g.errors, []);
});
