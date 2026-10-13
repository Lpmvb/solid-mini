// Production Node heap and lifetime evidence. WXML/application cold start is separate.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { writeFile, readFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import os from 'node:os';
import { build } from 'esbuild';
import { coupons } from './shared/workloads.mjs';
import { canonicalColumnView } from './shared/column-view.mjs';
import { completeRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const workerMode = process.argv[2] === '--worker';
const run = runPaths(root, 'resources', workerMode ? process.argv[4] : undefined);
const modes = ['data', 'create-list', 'bind-list', 'column-list'];
const sizes = [100, 1000, 5000];
const settle = () => new Promise(resolve => setImmediate(resolve));
const bundle = path.join(run.generated, 'runtime.cjs');
const hashesOf = ['src/index.ts', 'src/runtime.ts', 'src/list.ts', 'src/bridge.ts', 'src/json.ts',
  'package.json', 'package-lock.json', 'benchmarks/run-resources.mjs',
  'benchmarks/experimental/column-list.mjs', 'benchmarks/shared/text-bytes.mjs',
  'benchmarks/shared/column-view.mjs', 'benchmarks/tests/column-list.test.mjs',
  'benchmarks/tests/column-view.test.mjs', 'tests/resources.test.mjs',
  'benchmarks/shared/workloads.mjs', 'benchmarks/shared/evidence.mjs'];

async function worker(mode) {
  assert.equal(typeof global.gc, 'function', 'Launch the worker with --expose-gc');
  const api = createRequire(import.meta.url)(bundle);
  let definition, setups = 0, cleanups = 0;
  const columnStates = new WeakMap();
  globalThis.Page = page => { definition = page; };
  async function gc() {
    // Turn boundaries let unreachable callbacks, disposed roots and WeakRefs clear.
    for (let i = 0; i < 3; i++) { await settle(); global.gc(); }
    await settle();
    return process.memoryUsage().heapUsed;
  }
  function register(n) {
    if (mode === 'column-list') {
      Page({
        onLoad() {
          setups++;
          api.createRoot(dispose => {
            api.onCleanup(() => { cleanups++; });
            const list = api.createColumnList(this, { rows: coupons(n), key: 'id',
              metadata: ['type', 'city', 'limit', 'valid', 'date'], columns: ['amount'] });
            columnStates.set(this, { dispose, list });
          });
        },
        onUnload() {
          columnStates.get(this)?.dispose();
          columnStates.delete(this);
        },
      });
      return;
    }
    api.definePage(() => {
      setups++;
      api.onCleanup(() => { cleanups++; });
      const rows = coupons(n);
      if (mode === 'create-list') return {
        lists: { listData: api.createList(rows, { key: 'id', fields: ['type', 'city', 'limit', 'amount', 'valid', 'date'] }) },
      };
      const [read] = api.createSignal(rows);
      if (mode === 'bind-list') return {
        lists: { listData: api.bindList(read, { key: 'id', fields: ['type', 'city', 'limit', 'amount', 'valid', 'date'] }) },
      };
      return { data: { listData: read } };
    }, { onError(error) { throw error; } });
  }
  async function mount(n) {
    let calls = 0, bytes = 0, callbackAt = 0;
    const host = { data: {}, setData(patch, callback) {
      const text = JSON.stringify(patch);
      calls++; bytes += Buffer.byteLength(text); Object.assign(this.data, JSON.parse(text));
      queueMicrotask(() => { callback?.(); callbackAt = performance.now(); });
    } };
    const start = performance.now();
    definition.onLoad.call(host, {});
    const synchronousMs = performance.now() - start;
    await settle();
    const completedMs = callbackAt - start;
    assert.equal(calls, 1);
    assert(callbackAt > 0);
    assert.deepEqual(canonicalColumnView(host.data, mode === 'column-list'), coupons(n));
    return { host, synchronousMs, completedMs, bytes };
  }
  const results = [];
  for (const n of sizes) {
    register(n);
    const samples = [];
    for (let i = -3; i < 5; i++) {
      const mounted = await mount(n);
      definition.onUnload.call(mounted.host);
      await settle();
      if (i >= 0) samples.push({ synchronousMs: mounted.synchronousMs,
        completedMs: mounted.completedMs, bytes: mounted.bytes });
    }
    const before = await gc();
    let live = await mount(n);
    const mountedHeap = await gc();
    definition.onUnload.call(live.host); live = null;
    const releasedHeap = await gc();
    const references = [];
    const modelReferences = [];
    const heapAfterCycles = [];
    const setupBeforeCycles = setups, cleanupBeforeCycles = cleanups;
    for (let block = 0; block < 3; block++) {
      for (let i = 0; i < 10; i++) {
        let frame = await mount(n);
        references.push(new WeakRef(frame.host));
        if (mode === 'column-list') modelReferences.push(new WeakRef(columnStates.get(frame.host).list));
        definition.onUnload.call(frame.host);
        // Repeated unload must not run cleanup twice.
        definition.onUnload.call(frame.host);
        frame = null;
        await settle();
      }
      heapAfterCycles.push(await gc());
    }
    const collectedHosts = references.filter(ref => ref.deref() === undefined).length;
    assert.equal(setups - setupBeforeCycles, 30);
    assert.equal(cleanups - cleanupBeforeCycles, 30);
    assert.equal(collectedHosts, 30, 'Unmounted hosts must be collectable in this explicit GC harness');
    const collectedModels = mode === 'column-list' ? modelReferences.filter(ref => ref.deref() === undefined).length : null;
    if (mode === 'column-list') assert.equal(collectedModels, 30, 'Disposed column models must be collectable');
    results.push({ n, samples, heap: { baseline: before, mounted: mountedHeap, released: releasedHeap,
      mountedDelta: mountedHeap - before, releasedDelta: releasedHeap - before,
      after10: heapAfterCycles[0], after20: heapAfterCycles[1], after30: heapAfterCycles[2] },
      cycles: 30, cleanups: 30, collectedHosts, collectedModels });
  }
  return { mode, results };
}

if (workerMode) {
  console.log(JSON.stringify(await worker(process.argv[3])));
} else {
  await reserveRun(run);
  const hashes = await hashFiles(root, hashesOf);
  await build({ bundle: true, minify: true, platform: 'neutral', conditions: ['default'], target: 'es2020',
    define: { 'process.env.NODE_ENV': '"production"' }, format: 'cjs',
    stdin: { resolveDir: root, contents: `
      export * from './src/index.ts';
      export { createColumnList } from './benchmarks/experimental/column-list.mjs';
    ` }, outfile: bundle });
  const generatedHashes = await hashFiles(root, [path.relative(root, bundle)]);
  const workers = [];
  for (let processRun = 0; processRun < 3; processRun++) {
    for (const mode of processRun % 2 ? [...modes].reverse() : modes) {
      console.log(`Resources ${processRun + 1}/3: ${mode}`);
      const child = spawnSync(process.execPath, ['--expose-gc', fileURLToPath(import.meta.url),
        '--worker', mode, run.id], { cwd: root, encoding: 'utf8', timeout: 300000 });
      if (child.status !== 0) throw new Error(child.stderr || child.error?.message || child.stdout);
      workers.push({ processRun, ...JSON.parse(child.stdout) });
    }
  }
  await verifyHashes(root, { ...hashes, ...generatedHashes });
  const artifact = path.join(run.results, 'runtime.cjs');
  await writeFile(artifact, await readFile(bundle), { flag: 'wx' });
  const bundleHashes = await hashFiles(root, [path.relative(root, artifact)]);
  const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
  const summary = sizes.flatMap(n => modes.map(mode => {
    const group = workers.filter(w => w.mode === mode).flatMap(w => w.results.filter(r => r.n === n));
    const samples = group.flatMap(g => g.samples);
    assert.equal(samples.length, 15);
    assert.equal(new Set(samples.map(s => s.bytes)).size, 1, 'Initial payload bytes must agree across all samples');
    return { n, mode, synchronousMs: median(samples.map(s => s.synchronousMs)),
      completedMs: median(samples.map(s => s.completedMs)), bytes: samples[0].bytes,
      mountedHeapDelta: median(group.map(g => g.heap.mountedDelta)),
      releasedHeapDelta: median(group.map(g => g.heap.releasedDelta)),
      after10Delta: median(group.map(g => g.heap.after10 - g.heap.baseline)),
      after20Delta: median(group.map(g => g.heap.after20 - g.heap.baseline)),
      after30Delta: median(group.map(g => g.heap.after30 - g.heap.baseline)),
      cycles: group.reduce((sum, g) => sum + g.cycles, 0),
      collectedHosts: group.reduce((sum, g) => sum + g.collectedHosts, 0),
      collectedModels: mode === 'column-list' ? group.reduce((sum, g) => sum + g.collectedModels, 0) : null };
  }));
  const result = { runId: run.id, generatedAt: new Date().toISOString(), hashes, bundleHashes,
    generatedBundleHashes: generatedHashes,
    environment: { node: process.version, cpu: os.cpus()[0].model, platform: process.platform, arch: process.arch },
    layer: 'Production Node; JSON clone/callback mock, explicit V8 GC, no WXML or application startup',
    methodology: { samplesPerCell: 15, independentProcesses: 3, warmupsPerProcess: 3,
      initialization: 'onLoad includes deterministic fixture creation, binding installation, JSON transport and callback. sync return and callback completion measured separately.',
      heap: 'Three GC/turn pairs per observation; heapUsed includes model, bridge, subscriptions and mock host JSON data. Report raw signed deltas; no guessed memory budget.',
      cycles: '30 mounts/unmounts per process per size, cleanup exactly once, WeakRefs observe host collection',
      modelDifferences: 'Column prototype owns split metadata/amount and explicit writes; public createList owns reactive row stores. One production bundle shares signals across all arms.',
      columnCollection: 'WeakRefs observe 30 disposed column model handles as well as 30 hosts per process/size',
      limits: 'Heap is V8 retained heap, not device RSS or graphics memory. Finite runs cannot prove absence of every leak.',
      noOutlierRemoval: true }, workers, summary };
  await writeFile(path.join(run.results, 'resources.json'), JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
  const rows = summary.map(s => `| ${s.n} / ${s.mode} | ${s.synchronousMs.toFixed(3)} / ${s.completedMs.toFixed(3)} | ${s.bytes} | ${s.mountedHeapDelta} | ${s.releasedHeapDelta} | ${s.after10Delta} / ${s.after20Delta} / ${s.after30Delta} | ${s.collectedHosts}/${s.cycles} |`);
  await writeFile(path.join(run.results, 'README.md'), `# 初始化与资源释放的 Node 证据

运行 ${run.id}，${result.environment.cpu} / ${process.version}。三个独立进程，每格预热 3 次、采样 5 次；以下中位数。安装从 onLoad 前计时，包括夹具构造、绑定、JSON mock 与 callback。同步返回和 callback 完成分别报告，不是微信首屏或整个应用冷启动。

heapUsed 在三次 GC/事件轮次后观察，包括业务模型、元数据、订阅和 mock 宿主的视图副本。卸载后移除强引用，连续 10/20/30 次挂卸分别测量。每进程每格 30 次 cleanup 恰好各执行一次，卸载两次不会重复；全部宿主 WeakRef 均被回收。表中内存为有符号 B，不剔除负值，也不设未经约定的预算。

| 行数/模式 | 同步安装/完成 callback ms | 初始补丁 B | 挂载 heap 增量 | 单次释放后增量 | 挂卸 10/20/30 次后增量 | 可回收宿主 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
${rows.join('\n')}

原始样本、每进程 heap 和源码/实际产物哈希见 [resources.json](resources.json)。此证据覆盖 Node V8 与有限轮次，不证明设备 RSS、渲染内存或所有泄漏都不存在。真实 WXML 首屏和真机另项验收。行为测试还需验证保留 setter、旧方法和晚到回调不会恢复已卸载订阅。复跑：node benchmarks/run-resources.mjs。

column-list 是 benchmarks 内的显式写入原型，元数据行与金额列分开；它没有公开 createList 的响应式行 store/accessor，以上安装和堆差异不能当作等功能排名。列模型通过 owner cleanup 释放，除了宿主，所有 270 个模型句柄 WeakRef 也已回收。
`, { flag: 'wx' });
  completeRun(run);
  console.log(`Saved ${path.relative(root, run.results)}`);
}
