import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import { build } from 'esbuild';

export const sizeProfiles = [
  { id: 'solid-basic', framework: 'solid', module: './src/index.ts',
    exports: ['definePage', 'defineComponent', 'createSignal', 'createMemo', 'createStore', 'onReady', 'onCleanup'] },
  { id: 'vue-basic', framework: 'vue', module: '@vue-mini/core',
    exports: ['definePage', 'defineComponent', 'ref', 'computed', 'reactive', 'onReady', 'onScopeDispose'] },
  { id: 'solid-lists', framework: 'solid', module: './src/index.ts',
    exports: ['definePage', 'defineComponent', 'createSignal', 'createMemo', 'createStore', 'onReady', 'onCleanup',
      'createList', 'bindList'] },
  { id: 'solid-full', framework: 'solid', module: './src/index.ts', exports: null },
  { id: 'vue-full', framework: 'vue', module: '@vue-mini/core', exports: null },
];

export const sizeBuildOptions = {
  bundle: true, minify: true, platform: 'neutral', conditions: ['default'], target: 'es2020',
  define: { 'process.env.NODE_ENV': '"production"' }, format: 'cjs',
  banner: { js: 'var queueMicrotask = typeof queueMicrotask === "function" ? queueMicrotask : function(fn) { Promise.resolve().then(fn); };' },
};

export async function buildSizeProfile(root, profile) {
  const contents = profile.exports
    ? `export {${profile.exports.join(',')}} from ${JSON.stringify(profile.module)};`
    : `export * from ${JSON.stringify(profile.module)};`;
  const built = await build({ ...sizeBuildOptions, absWorkingDir: root, write: false, metafile: true,
    stdin: { contents, resolveDir: root, loader: 'js' } });
  return { profile, entry: contents, code: built.outputFiles[0].contents, metafile: built.metafile };
}

export async function sizeInputFiles(root, builds) {
  const files = new Set(['package.json', 'package-lock.json', 'node_modules/esbuild/package.json',
    'benchmarks/run-size.mjs', 'benchmarks/shared/size.mjs', 'benchmarks/shared/evidence.mjs',
    'benchmarks/tests/size.test.mjs']);
  for (const built of builds) {
    for (const file of Object.keys(built.metafile.inputs)) {
      if (file === '<stdin>') continue;
      files.add(file);
      if (file.startsWith('node_modules/')) {
        const parts = file.split('/');
        files.add([...parts.slice(0, parts[1].startsWith('@') ? 3 : 2), 'package.json'].join('/'));
      }
    }
  }
  // Verify the installed package manifests as well as the lockfile and the
  // exact JavaScript selected by esbuild's export-condition resolution.
  await Promise.all([...files].map(file => readFile(path.join(root, file))));
  return [...files].sort();
}

export async function smokeSizeProfile(built) {
  let definition, cleanup = 0, ready = 0;
  const module = { exports: {} };
  const context = vm.createContext({ module, exports: module.exports, console,
    Page(value) { definition = value; }, Component() {} });
  vm.runInContext(Buffer.from(built.code).toString(), context, { timeout: 5000 });
  const api = module.exports;
  // Data validation uses realm-local plain-object prototypes, as on AppService.
  const inVM = value => vm.runInContext(`(${JSON.stringify(value)})`, context);
  const exported = Object.keys(api).sort();
  if (built.profile.exports) assert.deepEqual(exported, [...built.profile.exports].sort());
  const solid = built.profile.framework === 'solid';
  const fixture = [{ id: 1, amount: 10 }, { id: 2, amount: 20 }];
  const options = inVM({ key: 'id', fields: ['amount'] });
  const listProfile = built.profile.id === 'solid-lists' || built.profile.id === 'solid-full';
  let list, setSource;
  const setup = () => {
    (solid ? api.onCleanup : api.onScopeDispose)(() => { cleanup++; });
    api.onReady(() => { ready++; });
    if (solid) {
      const [count, write] = api.createSignal(1);
      const double = api.createMemo(() => count() * 2);
      const [state, setState] = api.createStore(inVM({ total: 3 }));
      const lists = {};
      if (listProfile) {
        list = api.createList(inVM(fixture), options);
        const [source, set] = api.createSignal(inVM(fixture));
        setSource = set;
        lists.items = list;
        lists.external = api.bindList(source, options);
      }
      return { data: { count, double, state: () => state }, lists,
        methods: { increment() { write(n => n + 1); setState(draft => { draft.total++; }); } } };
    }
    const count = api.ref(1);
    const state = api.reactive(inVM({ total: 3 }));
    return { count, double: api.computed(() => count.value * 2), state,
      increment() { count.value++; state.total++; } };
  };
  api.definePage(setup);
  const patches = [];
  const host = { ...definition, data: {}, setData(patch, done) {
    const copy = JSON.parse(JSON.stringify(patch));
    patches.push(copy);
    for (const [key, value] of Object.entries(copy)) {
      const match = /^(\w+)\[(\d+)\]\.(\w+)$/.exec(key);
      if (match) this.data[match[1]][Number(match[2])][match[3]] = value;
      else this.data[key] = value;
    }
    done?.();
  } };
  // Vue Mini binds these native methods while creating its setup context.
  for (const name of ['createSelectorQuery', 'createIntersectionObserver', 'createMediaQueryObserver',
    'selectComponent', 'selectAllComponents', 'getTabBar', 'getPageId', 'animate', 'clearAnimation',
    'getOpenerEventChannel', 'applyAnimatedStyle', 'clearAnimatedStyle', 'setUpdatePerformanceListener',
    'getPassiveEvent', 'setPassiveEvent', 'setInitialRenderingCache']) {
    host[name] = () => { throw new Error(`Unexpected native call in API smoke: ${name}`); };
  }
  definition.onLoad.call(host, {});
  const settle = () => new Promise(resolve => setImmediate(resolve));
  await settle();
  definition.onReady.call(host);
  assert.equal(ready, 1);
  assert.equal(host.data.count, 1);
  assert.equal(host.data.double, 2);
  assert.equal(host.data.state.total, 3);
  const increment = host.increment.bind(host);
  increment();
  await settle();
  assert.equal(host.data.count, 2);
  assert.equal(host.data.double, 4);
  assert.equal(host.data.state.total, 4);
  if (listProfile) {
    assert.deepEqual(host.data.items, fixture);
    assert.deepEqual(host.data.external, fixture);
    list.update(2, inVM({ amount: 21 }));
    setSource(inVM([{ id: 1, amount: 12 }, fixture[1]]));
    await settle();
    assert.equal(host.data.items[1].amount, 21);
    assert.equal(host.data.external[0].amount, 12);
    assert(patches.some(patch => patch['items[1].amount'] === 21));
  }
  definition.onUnload.call(host);
  assert.equal(cleanup, 1);
  const submitted = patches.length;
  increment();
  if (listProfile) {
    list.update(2, inVM({ amount: 22 }));
    setSource(inVM([{ id: 1, amount: 13 }, fixture[1]]));
  }
  await settle();
  assert.equal(patches.length, submitted, 'A disposed bundle must stop submitting');
  return { exports: exported, noDOM: true, noNativeQueueMicrotask: true,
    pageUpdates: true, listUpdates: listProfile, cleanup: true };
}
