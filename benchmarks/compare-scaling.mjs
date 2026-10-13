import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { initialState, mutate } from './shared/workloads.mjs';
import { archivedBaselines, completeRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const bench = path.join(root, 'benchmarks');
const run = runPaths(root, 'scaling', process.argv[2] === '--worker' ? process.argv[4] : undefined);
const generated = run.generated;
const sourceFiles = ['src/runtime.ts', 'src/index.ts', 'src/bridge.ts', 'src/json.ts', 'src/list.ts',
  'package-lock.json', 'package.json', 'benchmarks/compare-scaling.mjs', 'benchmarks/shared/evidence.mjs',
  'benchmarks/shared/workloads.mjs', ...['native', 'vue', 'solid', 'native-path'].map(f => `benchmarks/adapters/${f}.mjs`)];
const frameworks = ['native', 'vue', 'solid', 'native-path'];
const cases = [
  ...[100, 1000, 5000].map(n => ({ id: `one${n}`, label: `${n} 条改单项`, n, background: 0, operations: [{ type: 'one' }], path: true })),
  { id: 'all1000', label: '1000 条改全部', n: 1000, background: 0, operations: [{ type: 'all' }] },
  { id: 'delete1000', label: '1000 条删第一项', n: 1000, background: 0, operations: [{ type: 'delete' }] },
  { id: 'append100x10-bg1000', label: '新增 100 × 10；后台 1000', n: 0, background: 1000,
    operations: Array.from({ length: 10 }, () => ({ type: 'append', count: 100 })) },
  { id: 'tab5000', label: '两份 5000 条，仅改标记', n: 5000, background: 5000, operations: [{ type: 'tab' }] },
  { id: 'held20-one1000', label: '1000 条改单项 × 20，暂扣回调', n: 1000, background: 0, hold: true, path: true,
    operations: Array.from({ length: 20 }, () => ({ type: 'one' })) },
];
const settle = () => new Promise(resolve => setImmediate(resolve));
const nativeMethods = ['createSelectorQuery', 'createIntersectionObserver', 'createMediaQueryObserver',
  'selectComponent', 'selectAllComponents', 'getTabBar', 'getPageId', 'animate', 'clearAnimation',
  'getOpenerEventChannel', 'applyAnimatedStyle', 'clearAnimatedStyle', 'setUpdatePerformanceListener',
  'getPassiveEvent', 'setPassiveEvent', 'setInitialRenderingCache', 'triggerEvent', 'selectOwnerComponent', 'getRelationNodes'];

function applyPatch(data, patch) {
  for (const [key, value] of Object.entries(patch)) {
    if (key === 'listData[0].amount') {
      assert(data.listData[0], 'Path must resolve to an existing item');
      data.listData[0].amount = value;
    } else {
      assert(['listData', 'listData2', 'show2'].includes(key), `Unexpected patch: ${key}`);
      data[key] = value;
    }
  }
}

async function worker(framework) {
  let definition;
  globalThis.Page = value => { definition = value; };
  const require = createRequire(import.meta.url);
  const adapter = require(path.join(generated, `${framework}.cjs`));
  async function runCase(scenario) {
    adapter.registerPage();
    const callbacks = [];
    let calls = 0; let bytes = 0; let pending = 0; let peak = 0; let patches = [];
    const host = { ...definition, data: structuredClone(definition.data ?? {}),
      setData(patch, callback) {
        const json = JSON.stringify(patch);
        bytes += Buffer.byteLength(json, 'utf8');
        applyPatch(this.data, JSON.parse(json));
        patches.push(json);
        calls++; pending++; peak = Math.max(peak, pending);
        const done = () => { pending--; callback?.(); };
        if (scenario.hold) callbacks.push(done); else queueMicrotask(done);
      },
    };
    for (const name of nativeMethods) host[name] = () => {};
    async function release() {
      while (callbacks.length) { callbacks.shift()(); await settle(); }
      assert.equal(pending, 0);
    }
    host.onLoad?.({}); await settle(); await release();
    host.resetBenchmark(initialState(scenario.n, scenario.background)); await settle(); await release();
    // A separate view replay prevents native writes to this.data from masking
    // omitted or incorrect setData patches. Setup and replay are outside timing.
    const view = structuredClone(host.data);
    calls = bytes = pending = peak = 0; patches = [];
    const start = performance.now();
    for (const operation of scenario.operations) { host.applyBenchmark(operation); await settle(); }
    const beforeRelease = { calls, bytes, pending, peak };
    if (scenario.hold) await release();
    const elapsedMs = performance.now() - start;
    assert.equal(pending, 0);
    const expected = initialState(scenario.n, scenario.background);
    for (const operation of scenario.operations) mutate(expected, operation);
    assert.deepEqual(host.data, expected, `${framework}/${scenario.id} host`);
    for (const json of patches) applyPatch(view, JSON.parse(json));
    assert.deepEqual(view, expected, `${framework}/${scenario.id} view replay`);
    const result = { id: scenario.id, elapsedMs, calls, bytes, peak, beforeRelease, finalHostVerified: true, finalViewVerified: true };
    host.onUnload?.(); await settle();
    return result;
  }
  const selected = cases.filter(c => framework !== 'native-path' || c.path);
  const results = [];
  for (let round = -3; round < 5; round++) {
    const offset = (round + 3) % selected.length;
    for (const scenario of [...selected.slice(offset), ...selected.slice(0, offset)]) {
      const result = await runCase(scenario);
      if (round >= 0) results.push({ round, ...result });
    }
  }
  return { framework, results };
}

if (process.argv[2] === '--worker') {
  console.log(JSON.stringify(await worker(process.argv[3])));
} else {
  const hashes = await hashFiles(root, sourceFiles);
  const baselines = await archivedBaselines(root, ['benchmarks/results/node.json']);
  await reserveRun(run);
  const banner = 'var queueMicrotask = typeof queueMicrotask === "function" ? queueMicrotask : function(fn) { Promise.resolve().then(fn); };';
  for (const framework of frameworks) {
    await build({ bundle: true, minify: true, platform: 'neutral', conditions: ['default'], target: 'es2020',
      define: { 'process.env.NODE_ENV': '"production"' }, format: 'cjs', banner: { js: banner },
      entryPoints: [path.join(bench, `adapters/${framework}.mjs`)], outfile: path.join(generated, `${framework}.cjs`) });
  }
  const bundleFiles = frameworks.map(f => path.relative(root, path.join(generated, `${f}.cjs`)));
  const bundleHashes = await hashFiles(root, bundleFiles);
  const processOrder = [frameworks, ['vue', 'native-path', 'solid', 'native'], ['solid', 'native', 'native-path', 'vue']];
  const workers = [];
  for (let processIndex = 0; processIndex < processOrder.length; processIndex++) {
    for (const framework of processOrder[processIndex]) {
      console.log(`Scaling benchmark: process ${processIndex + 1}/3, ${framework}`);
      const child = spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--worker', framework, run.id], {
        cwd: root, env: { ...process.env, NODE_ENV: 'production' }, encoding: 'utf8', timeout: 180000,
      });
      if (child.status !== 0) throw new Error(child.stderr || child.error?.message || child.stdout);
      workers.push({ processRun: processIndex, ...JSON.parse(child.stdout) });
    }
  }
  const quantile = (values, p) => [...values].sort((a, b) => a - b)[Math.round((values.length - 1) * p)];
  function unique(values, name) { const set = [...new Set(values)]; assert.equal(set.length, 1, name); return set[0]; }
  const summary = cases.map(scenario => {
    const result = { id: scenario.id, label: scenario.label, heldCallbacks: !!scenario.hold, frameworks: {} };
    for (const framework of frameworks.filter(f => f !== 'native-path' || scenario.path)) {
      const samples = workers.filter(w => w.framework === framework).flatMap(w => w.results).filter(r => r.id === scenario.id);
      assert.equal(samples.length, 15, `${scenario.id}/${framework} samples`);
      assert(samples.every(r => r.finalHostVerified && r.finalViewVerified));
      result.frameworks[framework] = { n: samples.length,
        medianMs: quantile(samples.map(r => r.elapsedMs), .5), p10Ms: quantile(samples.map(r => r.elapsedMs), .1), p90Ms: quantile(samples.map(r => r.elapsedMs), .9),
        calls: unique(samples.map(r => r.calls), `${scenario.id}/${framework}/calls`),
        bytes: unique(samples.map(r => r.bytes), `${scenario.id}/${framework}/bytes`),
        peak: unique(samples.map(r => r.peak), `${scenario.id}/${framework}/peak`), finalHostVerified: true, finalViewVerified: true };
    }
    const { native, vue, solid } = result.frameworks;
    if (!scenario.hold) {
      assert.equal(vue.calls, native.calls); assert.equal(solid.calls, native.calls);
      assert.equal(vue.bytes, native.bytes); assert.equal(solid.bytes, native.bytes);
      result.vueToSolidMs = vue.medianMs / solid.medianMs;
      result.solidToNativeMs = solid.medianMs / native.medianMs;
    } else {
      assert.equal(solid.calls, 2); assert.equal(solid.peak, 1);
      for (const f of ['native', 'vue', 'native-path']) {
        assert.equal(result.frameworks[f].calls, 20); assert.equal(result.frameworks[f].peak, 20);
      }
    }
    return result;
  });
  await verifyHashes(root, hashes);
  await verifyHashes(root, bundleHashes);
  await verifyHashes(root, Object.fromEntries(baselines.map(b => [b.file, b.sha256])));
  const version = async name => JSON.parse(await readFile(path.join(root, 'node_modules', name, 'package.json'))).version;
  const result = { runId: run.id, baselines, bundleHashes, schemaVersion: 1, generatedAt: new Date().toISOString(), layer: 'Node logic + standardized JSON mock; no WeChat renderer',
    environment: { node: process.version, cpu: os.cpus()[0].model, platform: process.platform, architecture: process.arch, os: os.release() },
    versions: { signals: await version('@solidjs/signals'), vueMini: await version('@vue-mini/core'), vueReactivity: await version('@vue/reactivity') },
    methodology: { independentProcessesPerFramework: 3, warmupRoundsPerProcess: 3, samplesPerProcess: 5,
      processOrder, completion: 'Common setImmediate barrier after each operation; setup/reset and host/view deepEqual outside timing',
      payload: 'Actual UTF-8 setData JSON bytes; stringify/parse and patch application inside timing',
      finalView: 'Replay only captured setData JSON into an independent initial view outside timing',
      nativePath: 'Explicit listData[0].amount patch, only one-item cases; no generic diff or framework features',
      heldCallbacks: 'Counts, bytes, peak and correctness only; elapsed samples recorded for diagnostics, excluded from speed ranking',
      noOutlierRemoval: true, inheritsArchivedRanking: false }, hashes, summary, workers };
  let report = '# Solid Mini / Vue Mini / Native 扩展对比\n\n生产构建，每格为 15 个样本的中位数 ms，来自 3 个独立进程，各预热 3 轮、采样 5 轮；进程和场景顺序轮转，全部样本保留。Node 逻辑层与 JSON 模拟桥接，不包含微信跨线程或 WXML 渲染。新增 10 步为累计时间。\n\n';
  report += '| 场景 | 原生全字段 | Vue Mini | Solid Mini | 原生单字段路径 | Vue / Solid 耗时 | Solid / 原生全字段耗时 |\n|---|---:|---:|---:|---:|---:|---:|\n';
  for (const row of summary.filter(r => !r.heldCallbacks)) {
    const f = row.frameworks;
    report += `| ${row.label} | ${f.native.medianMs.toFixed(3)} | ${f.vue.medianMs.toFixed(3)} | ${f.solid.medianMs.toFixed(3)} | ${f['native-path'] ? f['native-path'].medianMs.toFixed(3) : '—'} | ${row.vueToSolidMs.toFixed(2)}× | ${row.solidToNativeMs.toFixed(2)}× |\n`;
  }
  report += '\n前三种实现每个正常场景的 setData 次数和字节完全相同。原生路径组明确知道修改位置，是另一种传输策略，不能与前三种的框架开销混算。它只实现单项修改，没有通用 diff 或列表重排逻辑。\n\n';
  report += '| 单项修改 | 三方整列表字节（每次） | 原生路径字节（每次） |\n|---|---:|---:|\n';
  for (const row of summary.filter(r => r.id.startsWith('one'))) report += `| ${row.label} | ${row.frameworks.native.bytes} | ${row.frameworks['native-path'].bytes} |\n`;
  report += '\n## 暂扣回调的 20 次修改（1000 条）\n\n不按人为延迟回调的时间排名。\n\n| 实现 | 最终 setData 次数 | 总字节 | 最多在途 | 最终 host / 独立 view 校验 |\n|---|---:|---:|---:|---|\n';
  const held = summary.find(r => r.heldCallbacks);
  for (const framework of frameworks) {
    const f = held.frameworks[framework];
    report += `| ${framework} | ${f.calls} | ${f.bytes} | ${f.peak} | 通过 / 通过 |\n`;
  }
  const count = workers.reduce((n, w) => n + w.results.length, 0);
  report += `\n所有 ${count} 个采样的最终 host 状态及仅重放 setData 的独立 view 状态校验通过，防止原生直接改 this.data 掩盖补丁错误。本次输入与产物前后哈希一致；归档的漂移记录在 JSON 的 baselines 中，本次复测不继承旧排名。原有 node.json/costs.json 未覆盖。\n\n`;
  report += `环境：${result.environment.cpu} / ${process.version} / ${process.platform}-${process.arch}。版本：Solid core ${result.versions.signals}；Vue Mini ${result.versions.vueMini} / Vue reactivity ${result.versions.vueReactivity}。\n\n`;
  report += '亚毫秒的差距易受调度、GC、栅栏开销影响，不能作普遍排名。p10/p90、原始样本和源码哈希见 [scaling.json](scaling.json)。复跑：`npm run benchmark:scaling`。\n';
  await writeFile(path.join(run.results, 'scaling.json'), JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
  await writeFile(path.join(run.results, 'README.md'), report, { flag: 'wx' });
  completeRun(run);
  console.log(`Saved ${path.relative(root, run.results)}/README.md`);
}
