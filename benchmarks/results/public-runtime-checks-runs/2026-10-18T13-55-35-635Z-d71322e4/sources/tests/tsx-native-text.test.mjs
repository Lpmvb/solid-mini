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
const display = guest => {
  const value = evaluateText(guest.target.data.__sm, guest.target.properties.info);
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
  assert.match(wxml, /__sm_p_info:\s*info/);
  assert.match(wxml, /__sm_p_info\.value/);
  assert.match(wxml, /n0\.complex/);
  const root = wxml.split('\n').find(line => line.startsWith('<block wx:if="{{__sm.r'));
  assert.match(root, /class="\{\{__sm\.v0\}\}"/);
  assert.match(root, /data="\{\{\.\.\.__sm\.n0\.node, __sm_p_info: info\}\}"/);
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
  assert.match(root, /class="{{__sm\.v0}}"/);
  assert.match(root, /__sm_p_v0: v0/);
});

test('scalar native props avoid text projections and all echo writes, including same-object changes', () => {
  const g = guest(1);
  assert.equal(g.patches.length, 1);
  assert.deepEqual(plain(g.target.data.__sm), { r: 1, v0: '' });
  for (const value of [2, 'next', true, false, null, undefined, 0, -0, '', '0', 'false', 'true', -2.5]) {
    g.update(value);
    assert.equal(display(g), typeof value === 'boolean' ? '' : String(value ?? ''));
  }
  assert.equal(g.patches.length, 1, 'Native props already reach WXML without a renderer write');
  g.target.select(); g.runtime.flush();
  assert.equal(g.patches.length, 2);
  assert.deepEqual(g.patches[1], { '__sm.v0': 'selected' });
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
  g.update({ bad: 'object' });
  assert.equal(g.errors.length, 1);
  assert.equal(g.patches.length, 1);
  g.callbacks[0](); g.runtime.flush();
  assert.deepEqual(g.patches[1], { '__sm.n0': { bad: true, v: 'before' } });
  assert.equal(display(g), 'before');
  g.update('after');
  assert.equal(g.patches.length, 2);
  g.callbacks[0](); g.runtime.flush();
  assert.equal(g.patches.length, 2, 'Duplicate callback must not release the newer frame');
  g.callbacks[1](); g.runtime.flush();
  assert.deepEqual(g.patches[2], { '__sm.n0': null });
  assert.equal(display(g), 'after');
  g.callbacks[2](); g.runtime.flush();
  g.update('latest'); assert.equal(g.patches.length, 3);
  g.detach(); g.update({ invalid: true }); assert.equal(g.errors.length, 1);
});

test('native arrays retain generic child rendering and return to the scalar path without stale roots', () => {
  const g = guest('start');
  g.update([1, 'two', [3]]);
  assert.equal(g.target.data.__sm.n0.complex, true);
  assert.equal(display(g), '', 'The generic child owns the text while complex mode is active');
  assert.equal(g.target.data.__sm.n0.node.t, 'sm_list');
  assert.deepEqual(plain(g.target.data.__sm.n0.node.items).map(item => item.node.v), [1, 'two', 3]);
  g.update([4]);
  assert.equal(g.target.data.__sm.n0.node.items[0].node.v, 4);
  g.update({ invalid: true });
  assert.equal(g.errors.length, 1, 'The generic child reports an invalid value exactly once');
  assert.equal(g.target.data.__sm.n0.node.items[0].node.v, 4);
  g.update('scalar');
  assert.equal(g.target.data.__sm.n0, null);
  assert.equal(display(g), 'scalar');
  const count = g.patches.length;
  g.update('no echo'); assert.equal(g.patches.length, count);
  g.detach(); assert.equal(g.errors.length, 1);
});

test('native blank values and generic nested blanks never serialize null text', () => {
  const g = guest(null);
  assert.equal(display(g), '');
  g.update({ invalid: true });
  assert.equal(display(g), '');
  g.update([true, null, [false, undefined, 0]]);
  const rows = g.target.data.__sm.n0.node.items;
  assert.deepEqual(plain(rows).map(row => row.node.v), ['', '', '', '', 0]);
  g.update(false); assert.equal(display(g), '');
  g.update({ invalid: true }); assert.equal(display(g), '');
  g.update('back'); assert.equal(display(g), 'back');
  assert.equal(g.errors.length, 2); g.detach();
});

test('nonfinite values keep the prior text and native accessors keep generic semantics', () => {
  const g = guest(7);
  g.update(NaN);
  assert.equal(g.errors.length, 1);
  assert.deepEqual(plain(g.target.data.__sm.n0), { bad: true, v: 7 });
  assert.equal(display(g), '7');
  for (const value of [Infinity, -Infinity]) {
    g.update(value);
    assert.equal(display(g), '7');
  }
  g.update(() => 'accessor');
  assert.equal(g.target.data.__sm.n0.complex, true);
  assert.equal(g.target.data.__sm.n0.node.v, 'accessor');
  g.update(8);
  assert.equal(g.target.data.__sm.n0, null);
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
