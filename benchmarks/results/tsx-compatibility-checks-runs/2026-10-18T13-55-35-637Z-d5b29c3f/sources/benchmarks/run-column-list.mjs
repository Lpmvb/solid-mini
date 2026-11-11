// Independent-process comparison; JSON transport and callback complete inside timing.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { readFile, writeFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import os from 'node:os';
import { build } from 'esbuild';
import { coupons } from './shared/workloads.mjs';
import { applyColumnPatch, canonicalColumnView } from './shared/column-view.mjs';
import { completeRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const workerMode = process.argv[2] === '--worker';
const run = runPaths(root, 'column-list', workerMode ? process.argv[4] : undefined);
const arms = ['public-loop', 'public-whole', 'column-sparse', 'column-columns', 'column-whole'];
const sizes = [100, 1000, 5000];
const cases = sizes.flatMap(n => [
  ...[1, n / 10, n / 2, n].map(count => ({ id: `n${n}-hot-${count}`, n, count, type: 'hot' })),
  ...[1, n].map(count => ({ id: `n${n}-metadata-${count}`, n, count, type: 'metadata' })),
  ...['append', 'remove', 'clear', 'move'].map(type => ({ id: `n${n}-${type}`, n, type })),
]);
const files = [
  'src/index.ts', 'src/runtime.ts', 'src/list.ts', 'src/bridge.ts', 'src/json.ts',
  'package.json', 'package-lock.json', 'benchmarks/run-column-list.mjs',
  'benchmarks/adapters/column-comparison.mjs', 'benchmarks/experimental/column-list.mjs',
  'benchmarks/shared/column-module.mjs', 'benchmarks/shared/text-bytes.mjs',
  'benchmarks/shared/column-view.mjs', 'benchmarks/shared/workloads.mjs', 'benchmarks/shared/evidence.mjs',
  'benchmarks/tests/column-list.test.mjs', 'benchmarks/tests/column-view.test.mjs',
  'benchmarks/tests/column-comparison.test.mjs',
];
const settle = () => new Promise(resolve => setImmediate(resolve));
const quantile = (values, p) => [...values].sort((a, b) => a - b)[Math.round((values.length - 1) * p)];
const unique = values => { assert.equal(new Set(values).size, 1); return values[0]; };

async function worker(arm) {
  assert(arms.includes(arm));
  const split = arm.startsWith('column-');
  const api = createRequire(import.meta.url)(path.join(run.generated, 'comparison.cjs'));
  let definition;
  globalThis.Page = page => { definition = page; };
  async function sample(scenario) {
    api.registerPage(arm);
    let calls = 0, bytes = 0, pending = 0, peak = 0, callbackAt = 0;
    let patches = [];
    const host = { ...definition, data: structuredClone(definition.data ?? {}), setData(patch, callback) {
      const json = JSON.stringify(patch);
      patches.push(json);
      calls++; bytes += Buffer.byteLength(json);
      applyColumnPatch(this.data, JSON.parse(json));
      pending++; peak = Math.max(peak, pending);
      queueMicrotask(() => { pending--; callback?.(); callbackAt = performance.now(); });
    } };
    host.onLoad({});
    await settle();
    const seed = coupons(scenario.n);
    const startSetup = performance.now();
    host.resetBenchmark(seed);
    await settle();
    const setupMs = callbackAt - startSetup;
    assert(setupMs > 0);
    assert.equal(pending, 0);
    assert.deepEqual(canonicalColumnView(host.data, split), seed);
    const view = structuredClone(host.data);
    const expected = structuredClone(seed);
    const operation = { type: scenario.type, count: scenario.count };
    switch (scenario.type) {
      case 'hot': for (let i = 0; i < scenario.count; i++) expected[i].amount++; break;
      case 'metadata': for (let i = 0; i < scenario.count; i++) expected[i].city += '!'; break;
      case 'append':
        operation.rows = coupons(10, false, scenario.n);
        expected.push(...structuredClone(operation.rows));
        break;
      case 'remove': expected.shift(); break;
      case 'clear': expected.length = 0; break;
      case 'move': expected.push(expected.shift()); break;
    }
    calls = bytes = peak = callbackAt = 0;
    patches = [];
    const start = performance.now();
    host.applyBenchmark(operation);
    const synchronousMs = performance.now() - start;
    await settle();
    const elapsedMs = callbackAt - start;
    assert(elapsedMs > 0);
    assert.equal(pending, 0);
    assert.equal(calls, 1);
    assert.equal(peak, 1);
    assert.deepEqual(canonicalColumnView(host.data, split), expected, `${arm}/${scenario.id}/host`);
    for (const json of patches) applyColumnPatch(view, JSON.parse(json));
    assert.deepEqual(canonicalColumnView(view, split), expected, `${arm}/${scenario.id}/replay`);
    const stats = host.projectionStats?.() ?? null;
    if (stats) {
      assert.equal(stats.bytes, bytes);
      assert.equal(stats.calls, calls);
      assert.equal(stats.installs, 1);
      const structural = !['hot', 'metadata'].includes(scenario.type);
      assert.equal(stats.structures, structural ? 1 : 0);
      assert.equal(stats.strategies[arm.slice(7)], structural ? 0 : 1);
      const payload = JSON.parse(patches[0]);
      if (structural || arm === 'column-whole') {
        assert.deepEqual(Object.keys(payload), ['listData', 'listDataAmount']);
      } else if (scenario.type === 'hot' && arm === 'column-columns') {
        assert.deepEqual(Object.keys(payload), ['listDataAmount']);
        assert.equal(stats.columnFieldReads, scenario.n);
        assert.equal(stats.sparseColumnReads, 0);
      } else {
        assert.equal(Object.keys(payload).length, scenario.count);
        assert.equal(stats.columnFieldReads, 0);
      }
    }
    host.onUnload();
    await settle();
    return { id: scenario.id, elapsedMs, synchronousMs, setupMs, calls, bytes, peak, stats,
      hostVerified: true, viewVerified: true };
  }
  const results = [];
  for (let round = -3; round < 5; round++) {
    const offset = (round + 3) % cases.length;
    for (const scenario of [...cases.slice(offset), ...cases.slice(0, offset)]) {
      const measured = await sample(scenario);
      if (round >= 0) results.push({ round, ...measured });
    }
  }
  return { arm, results };
}

function childWorker(arm) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), '--worker', arm, run.id],
      { cwd: root, env: { ...process.env, NODE_ENV: 'production' }, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = '';
    const timer = setTimeout(() => child.kill('SIGTERM'), 300000);
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.stderr.on('data', chunk => { stderr += chunk; });
    child.on('error', error => { clearTimeout(timer); reject(error); });
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      if (code !== 0) reject(new Error(stderr || `Worker ${arm}: code ${code}, signal ${signal}`));
      else {
        try { resolve(JSON.parse(stdout)); } catch (error) { reject(error); }
      }
    });
  });
}

if (workerMode) {
  console.log(JSON.stringify(await worker(process.argv[3])));
} else {
  await reserveRun(run);
  const hashes = await hashFiles(root, files);
  const bundle = path.join(run.generated, 'comparison.cjs');
  await build({ bundle: true, minify: true, platform: 'neutral', conditions: ['default'], target: 'es2020',
    define: { 'process.env.NODE_ENV': '"production"' }, format: 'cjs',
    entryPoints: [path.join(root, 'benchmarks/adapters/column-comparison.mjs')], outfile: bundle });
  const generatedBundleHashes = await hashFiles(root, [path.relative(root, bundle)]);
  const workers = [];
  for (let processRun = 0; processRun < 3; processRun++) {
    for (const arm of processRun % 2 ? [...arms].reverse() : arms) {
      console.log(`Columns ${processRun + 1}/3: ${arm}`);
      workers.push({ processRun, ...await childWorker(arm) });
    }
  }
  const summary = cases.map(scenario => ({ ...scenario,
    arms: Object.fromEntries(arms.map(arm => {
      const samples = workers.filter(w => w.arm === arm).flatMap(w => w.results).filter(s => s.id === scenario.id);
      assert.equal(samples.length, 15);
      return [arm, { samples: samples.length, medianMs: quantile(samples.map(s => s.elapsedMs), .5),
        p10Ms: quantile(samples.map(s => s.elapsedMs), .1), p90Ms: quantile(samples.map(s => s.elapsedMs), .9),
        synchronousMedianMs: quantile(samples.map(s => s.synchronousMs), .5),
        setupMedianMs: quantile(samples.map(s => s.setupMs), .5),
        calls: unique(samples.map(s => s.calls)), bytes: unique(samples.map(s => s.bytes)),
        peak: unique(samples.map(s => s.peak)), stats: samples[0].stats }];
    })),
  }));
  await verifyHashes(root, { ...hashes, ...generatedBundleHashes });
  const artifact = path.join(run.results, 'comparison.cjs');
  await writeFile(artifact, await readFile(bundle), { flag: 'wx' });
  const bundleHashes = await hashFiles(root, [path.relative(root, artifact)]);
  const result = { schemaVersion: 1, runId: run.id, generatedAt: new Date().toISOString(), hashes,
    bundleHashes, generatedBundleHashes, summary, workers,
    environment: { node: process.version, cpu: os.cpus()[0].model, platform: process.platform, arch: process.arch },
    layer: 'Production Node with actual JSON stringify/parse and asynchronous callback mock; no WeChat rendering',
    methodology: {
      independentProcessesPerArm: 3, warmupRoundsPerProcess: 3, samplesPerProcess: 5,
      timing: 'Operation start through native callback return; independent host/replay validation and fixture construction outside timing',
      installation: 'Reset existing empty page through first populated-view callback; not onLoad, WXML first screen or full cold start',
      input: 'Identical seven-field business rows, prefix hot/metadata writes plus append/remove/clear/move',
      modelDifferences: 'Columns split metadata/amount and require explicit writes; public APIs also provide reactive stores/accessors. Public move uses replace because no public move method.',
      strategies: 'Forced sparse/columns/whole, structures always whole; no calibrated automatic threshold',
      sameBundle: 'All arms use one production bundle to share dependency version and build conditions',
      noOutlierRemoval: true,
    } };
  await writeFile(path.join(run.results, 'column-list.json'), JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
  const headers = '| 场景 | 公开逐行 | 公开整表 | 列 sparse | 列 columns | 列 whole |';
  const rule = '| --- | ---: | ---: | ---: | ---: | ---: |';
  const rows = summary.map(row => `| ${row.id} | ${arms.map(arm => {
    const value = row.arms[arm];
    return `${value.medianMs.toFixed(3)} / ${value.bytes}`;
  }).join(' | ')} |`);
  const setups = sizes.map(n => {
    const row = summary.find(s => s.n === n && s.type === 'hot' && s.count === 1);
    return `| ${n} | ${arms.map(arm => row.arms[arm].setupMedianMs.toFixed(3)).join(' | ')} |`;
  });
  await writeFile(path.join(run.results, 'README.md'), `# 列模型的 Node 对照

运行 ${run.id}，${result.environment.cpu} / ${process.version}。五组、30 场景，每格 15 样本，来自 3 个独立进程，各预热 3 轮、采样 5 轮，场景顺序轮转；全部 2250 个正式样本及预热均通过业务视图和实际 JSON 补丁的独立重放。源码和实际产物测量前后哈希相同。

以下每格为更新到 mock callback 完成的中位数 ms / UTF-8 B，所有组一次提交、峰值一个在途。p10/p90、同步操作时间、原始样本和读取计数见 [column-list.json](column-list.json)。

${headers}
${rule}
${rows.join('\n')}

已有空页面 reset 到首次完整视图 callback 的中位数 ms（取各表长单项热字段场景的 15 个安装样本；夹具生成在计时外）：

| 行数 | 公开逐行 | 公开整表 | 列 sparse | 列 columns | 列 whole |
${rule}
${setups.join('\n')}

列模型改变视图数据契约：元数据行与金额数组分开。策略固定，结构操作一律完整替换；公开 move 通过 replace 实现。原型没有公开行 store/accessor 的完整能力，安装不是等功能冷启动排名。数据均为七字段标量；嵌套 JSON、大字段与其他业务 schema 不由这批样本覆盖。较少字节不代表同比例减少渲染成本，Node 排序不能用于微信自动阈值。真实 WXML、GC 后堆和设备另项验证。

本目录保留实际 bundle。复跑：npm run benchmark:columns。
`, { flag: 'wx' });
  completeRun(run);
  console.log(`Saved ${path.relative(root, run.results)}`);
}
