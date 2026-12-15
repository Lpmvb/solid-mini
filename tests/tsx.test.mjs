import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPage, compileModule } from '../compiler/index.mjs';
import { tsxGuest } from './helpers/tsx-guest.mjs';

const temporary = await mkdtemp(path.join(tmpdir(), 'solid-mini-tsx-'));
const fixture = fileURLToPath(new URL('./fixtures/tsx/page.tsx', import.meta.url));
const output = await buildPage({ entry: fixture, outdir: path.join(temporary, 'page'),
  development: process.execArgv.includes('--conditions=development') });
const wxml = await readFile(output.wxml, 'utf8');
test.after(() => rm(temporary, { recursive: true, force: true }));
const clone = value => JSON.parse(JSON.stringify(value));

function guest({ automatic = true, fail = false } = {}) {
  let page;
  const errors = [], warnings = [];
  const state = { mounts: 0, cleanups: 0, shows: 0 };
  const context = vm.createContext({ __test: state,
    console: { log() {}, warn: (...args) => warnings.push(args), error: (...args) => errors.push(args) },
    Page: definition => { page = definition; },
  });
  const cache = new Map();
  function load(filename) {
    filename = path.resolve(filename);
    if (cache.has(filename)) return cache.get(filename).exports;
    const module = { exports: {} }; cache.set(filename, module);
    const fn = vm.runInContext(`(function(require,module,exports){\n${readFileSync(filename, 'utf8')}\n})`, context, { filename });
    fn(specifier => {
      assert.ok(specifier.startsWith('.'), `Unexpected runtime dependency: ${specifier}`);
      return load(path.resolve(path.dirname(filename), specifier));
    }, module, module.exports);
    return module.exports;
  }
  load(output.javascript);
  const runtime = load(output.runtime);
  const callbacks = [], patches = [];
  let shouldFail = fail;
  const host = { data: {}, setData(patch, callback) {
    if (shouldFail) { shouldFail = false; throw new Error('native failed'); }
    patches.push(clone(patch));
    for (const [key, value] of Object.entries(clone(patch))) {
      const keys = key.replace(/\[(\d+)\]/g, '.$1').split('.');
      let target = this.data;
      for (const segment of keys.slice(0, -1)) target = target[segment] ??= {};
      target[keys.at(-1)] = value;
    }
    callbacks.push(callback);
    if (automatic) callback();
  } };
  page.onLoad.call(host, {});
  const flush = () => runtime.flush();
  function render() {
    const definitions = new Map([...wxml.matchAll(/<template name="([^"]+)">([\s\S]*?)<\/template>/g)]
      .map(([, name, body]) => [name, body]));
    function expand(data) {
      if (data.t === 'sm_recursive') return expand(data.node);
      if (data.t === 'sm_list') return data.items.map(item => expand(item.node)).join('');
      assert.ok(definitions.has(data.t), `Missing generated template: ${data.t}`);
      return definitions.get(data.t)
        .replace(/<template is="\{\{(\w+)\.t\}\}" data="\{\{\.\.\.\1\}\}"\/>/g,
          (_, slot) => expand(data[slot]))
        .replace(/\{\{(\w+)\}\}/g, (_, slot) => data[slot] ?? '');
    }
    return expand(host.data.__sm);
  }
  const text = id => {
    const match = render().match(new RegExp(`<text id="${id}">([^<]*)<\\/text>`));
    return match?.[1];
  };
  const tapEvent = id => {
    const match = render().match(new RegExp(`<button id="${id}"[^>]*data-sm-tap="([^"]+)"`));
    assert.ok(match, `No button ${id} in ${render()}`);
    return { type: 'tap', currentTarget: { dataset: { smTap: match[1] } }, detail: {} };
  };
  const tap = id => { host.__sm_event(tapEvent(id)); flush(); };
  const unload = () => page.onUnload.call(host);
  return { state, errors, warnings, host, page, runtime, callbacks, patches, flush, text, render, tap, tapEvent, unload };
}

test('compiled TSX runs without DOM or native queueMicrotask, preserving props, Context and event closures', async () => {
  const g = guest();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(g.text('count'), '0');
  assert.equal(g.text('theme'), 'warm');
  g.tap('increment'); assert.equal(g.text('count'), '1');
  g.tap('step-up'); assert.equal(g.text('step'), '2');
  g.tap('increment'); assert.equal(g.text('count'), '3');
  assert.equal(g.state.mounts, 1);
  assert.deepEqual(g.errors, []);
  assert.deepEqual(g.warnings, []);
  g.unload(); assert.equal(g.state.cleanups, 1);
});

test('Show disposes subscriptions, events and platform hooks, then remounts independent state', () => {
  const g = guest(); g.flush();
  g.page.onShow.call(g.host); assert.equal(g.state.shows, 1);
  g.tap('increment');
  const staleEvent = g.tapEvent('increment');
  const oldWrite = g.state.writeOld;
  g.tap('toggle');
  assert.equal(g.text('empty'), 'Hidden');
  assert.equal(g.text('count'), undefined);
  assert.equal(g.state.cleanups, 1);
  g.page.onShow.call(g.host); assert.equal(g.state.shows, 1);
  const patches = g.patches.length;
  g.host.__sm_event(staleEvent); oldWrite(99); g.flush();
  assert.equal(g.patches.length, patches);
  g.tap('toggle'); assert.equal(g.text('count'), '0');
  g.page.onShow.call(g.host); assert.equal(g.state.shows, 2);
  g.host.__sm_event(staleEvent); g.flush(); assert.equal(g.text('count'), '0');
  assert.equal(g.state.mounts, 2);
  g.unload(); assert.equal(g.state.cleanups, 2);
  assert.deepEqual(g.errors, []);
});

test('one host request stays in flight across hide/remount; duplicate and late callbacks do not release newer frames', () => {
  const g = guest({ automatic: false }); g.flush();
  assert.equal(g.patches.length, 1);
  const oldDone = g.callbacks[0];
  g.tap('increment'); g.tap('toggle'); g.tap('toggle');
  assert.equal(g.patches.length, 1);
  oldDone(); g.flush();
  assert.equal(g.patches.length, 2);
  assert.equal(g.text('count'), '0');
  const newDone = g.callbacks[1];
  oldDone(); g.tap('increment');
  assert.equal(g.patches.length, 2);
  newDone(); g.flush();
  assert.equal(g.patches.length, 3);
  assert.equal(g.text('count'), '1');
  g.unload();
  const total = g.patches.length;
  for (const done of g.callbacks) done();
  g.state.setStep(9); g.flush();
  assert.equal(g.patches.length, total);
  assert.equal(g.state.cleanups, 2);
});

test('native failure retains current subtree for a later update without spinning', () => {
  const g = guest({ fail: true }); g.flush();
  assert.equal(g.errors.length, 1);
  assert.equal(g.patches.length, 0);
  g.state.setStep(2); g.flush();
  assert.equal(g.patches.length, 1);
  assert.equal(g.text('step'), '2');
  assert.equal(g.text('count'), '0');
  g.unload();
});

test('compiler preserves reactive reads, handles anonymous/arrow exports and reports unsupported syntax at its source', () => {
  for (const source of ['export default function(){return <text>{1}</text>}',
    'export default () => <text>{1}</text>']) {
    const compiled = compileModule(source, { filename: 'sample.tsx', page: true });
    assert.match(compiled.code, /__sm_mountPage\(__sm_Page\)/);
    assert.doesNotMatch(compiled.code, /<text>/);
  }
  assert.throws(() => compileModule('export default () => <view {...x}/>'), /page.tsx:1:.*finite typed property set/);
  assert.throws(() => compileModule('export default () => <view ref={x}/>'), /Unsupported attribute: ref/);
  assert.throws(() => compileModule('export default () => <view bindtap={x}/>'), /native directives/);
  assert.throws(() => compileModule('export default () => <unknown/>'), /Unsupported native tag/);
  assert.throws(() => compileModule('const __sm_template = 1'), /prefix is reserved/);
  assert.throws(() => compileModule('export const Home = 1', { page: true }), /default-export/);
  const entities = compileModule('export default () => <text id="a&amp;b">&amp;&#x41;&#65;</text>');
  assert.match(entities.wxml, /id="a&amp;b">&amp;AA<\/text>/);
  assert.throws(() => compileModule('export default () => <text>&copy;</text>'), /Unsupported JSX entity/);
});

test('native spread requires finite keys and diagnoses reserved attributes without losing source positions', () => {
  const result = compileModule(`type Props = { id?: string; 'data-value'?: number } | { hidden: boolean };
    export default (props: Props) => <view {...props} id="last"/>;`);
  assert(result.wxml.includes('data-value=')); assert(result.wxml.includes('hidden='));
  for (const source of [
    'export default (props: Record<string, string>) => <view {...props}/>;',
    'export default (props: unknown) => <view {...props}/>;',
  ]) assert.throws(() => compileModule(source), /page.tsx:1:.*finite typed property set/);
  for (const key of ['ref', 'children', 'wx:if', 'data-sm-tap', 'bindtap']) {
    assert.throws(() => compileModule(`export default (props: { '${key}': string }) => <view {...props}/>;`),
      /page.tsx:1:.*(?:Unsupported attribute|reserved)/);
  }
});

test('native spread resolves imported property types and preserves source precedence when callbacks change', async () => {
  await writeFile(path.join(temporary, 'tsconfig.json'), JSON.stringify({ compilerOptions: {
    module: 'ESNext', moduleResolution: 'Bundler', paths: { '#props': ['./native-props.ts'] },
  } }));
  await writeFile(path.join(temporary, 'native-props.ts'), `export type Props = {
    id?: string; hidden?: boolean; onTap?: () => void;
  };`);
  await writeFile(path.join(temporary, 'native-spread.tsx'), `
    import type { Props } from '#props';
    import { createSignal } from 'solid-js';
    const test = (globalThis as any).__test;
    export default function Page() {
      const [value, setValue] = createSignal(0); test.setValue = setValue;
      const base: Props = { id: 'base', hidden: false };
      const props = (): Props | undefined => value() === 0 ? { id: 'spread', hidden: true, onTap: () => { test.clicked = 'spread'; } } : undefined;
      return <view>
        <button {...base} {...props()} id="native-override" onTap={() => { test.clicked = 'explicit'; }}>first</button>
        <button {...base} {...props()}>second</button>
      </view>;
    }`);
  const output = await buildPage({ entry: path.join(temporary, 'native-spread.tsx'),
    outdir: path.join(temporary, 'native-imported'), development: process.execArgv.includes('--conditions=development') });
  assert(output.inputs.includes(await realpath(path.join(temporary, 'tsconfig.json'))));
  assert(output.inputs.includes(await realpath(path.join(temporary, 'native-props.ts'))));
  const g = tsxGuest(output); g.flush();
  g.tap('native-override'); assert.equal(g.state.clicked, 'explicit');
  g.tap('spread'); assert.equal(g.state.clicked, 'spread');
  assert(g.render().includes('hidden="true"'));
  g.call('setValue', 1); g.flush(); assert(g.render().includes('id="base"')); assert(!g.render().includes('hidden="true"'));
  g.tap('native-override'); assert.equal(g.state.clicked, 'explicit');
  g.unload(); assert.deepEqual(g.errors, []);
});

test('separate imported TSX modules share one client runtime and contribute WXML templates', async () => {
  const entry = fileURLToPath(new URL('../examples/tsx/src/index.tsx', import.meta.url));
  const built = await buildPage({ entry, outdir: path.join(temporary, 'imported'), minify: true });
  assert.equal(built.modules.length, 2);
  assert.ok(built.runtimeInputs.some(file => file.endsWith('solid-js/dist/solid.js')));
  assert.ok(built.runtimeInputs.some(file => file.includes('@solidjs/signals/')));
  assert.ok(!built.runtimeInputs.some(file => /solid-js\/dist\/server|@solidjs\/web/.test(file)));
  const template = await readFile(built.wxml, 'utf8');
  assert.match(template, /id="counter"/);
  assert.match(template, /id="home"/);
  const js = await readFile(built.javascript, 'utf8');
  assert.match(js, /vendor\/solid-mini\.js/);
  assert.doesNotMatch(js, /function createSignal/);
});

test('static and columnar pages omit unused recursive helpers and built-in templates', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'solid-mini-templates-'));
  try {
    const staticEntry = path.join(directory, 'static.tsx');
    await writeFile(staticEntry, 'export default () => <view><text>static</text></view>');
    const staticOutput = await buildPage({ entry: staticEntry, outdir: path.join(directory, 'static'),
      development: process.execArgv.includes('--conditions=development') });
    const staticWxml = await readFile(staticOutput.wxml, 'utf8');
    assert.doesNotMatch(staticWxml, /name="sm_(?:text|list|recursive)"|sm-internal-node/);
    assert.equal(Object.hasOwn(JSON.parse(await readFile(path.join(directory, 'static/index.json'), 'utf8'))
      .usingComponents, 'sm-internal-node'), false);
    await assert.rejects(readFile(path.join(directory, 'static/index.recursive/index.wxml')), { code: 'ENOENT' });

    const columnEntry = path.join(directory, 'column.tsx');
    await writeFile(columnEntry, `import { For } from 'solid-js';
export default function Page() {
  return <view><For each={[{ id: 1, amount: 2 }]}>{row => <text data-id={row.id}>{row.amount}</text>}</For></view>;
}`);
    const columnOutput = await buildPage({ entry: columnEntry, outdir: path.join(directory, 'column'),
      development: process.execArgv.includes('--conditions=development') });
    assert.doesNotMatch(await readFile(columnOutput.wxml, 'utf8'), /name="sm_(?:text|list|recursive)"|sm-internal-node/);
    await assert.rejects(readFile(path.join(directory, 'column/index.recursive/index.wxml')), { code: 'ENOENT' });

    const recursiveOutput = await buildPage({ entry: fileURLToPath(new URL('./fixtures/tsx/boundaries.tsx', import.meta.url)),
      outdir: path.join(directory, 'recursive'), development: process.execArgv.includes('--conditions=development') });
    assert.match(await readFile(recursiveOutput.wxml, 'utf8'), /<template name="sm_recursive"><sm-internal-node/);
    assert.equal(JSON.parse(await readFile(path.join(directory, 'recursive/index.json'), 'utf8'))
      .usingComponents['sm-internal-node'], './index.recursive/index');
    assert.match(await readFile(path.join(directory, 'recursive/index.recursive/index.wxml'), 'utf8'), /sm-internal-node/);
    const g = tsxGuest(recursiveOutput); g.flush();
    assert.equal(g.text('value-b'), 'b:0');
    g.unload(); assert.deepEqual(g.errors, []);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
