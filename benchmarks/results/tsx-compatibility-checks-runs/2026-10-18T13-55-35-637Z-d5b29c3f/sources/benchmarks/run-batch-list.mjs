// All arms use the same seven-field model, JSON mock, callback and timing barrier.
// Forced strategies expose costs without silently choosing a density threshold.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { performance } from 'node:perf_hooks';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { coupons } from './shared/workloads.mjs';
import { archivedBaselines, completeRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const workerMode = process.argv[2] === '--worker';
const run = runPaths(root, 'batch-list', workerMode ? process.argv[4] : undefined);
const arms = [
  { name: 'public-loop', adapter: 'solid-list-loop' },
  { name: 'public-whole', adapter: 'solid-list-whole' },
  { name: 'batch-sparse', adapter: 'solid-batch-list', strategy: 'sparse' },
  { name: 'batch-whole', adapter: 'solid-batch-list', strategy: 'whole' },
];
const files = [
  'src/index.ts', 'src/runtime.ts', 'src/list.ts', 'src/bridge.ts', 'src/json.ts',
  'package.json', 'package-lock.json', 'benchmarks/run-batch-list.mjs',
  'benchmarks/experimental/batch-list.mjs', 'benchmarks/tests/batch-list.test.mjs',
  'benchmarks/shared/evidence.mjs', 'benchmarks/shared/workloads.mjs',
  ...new Set(arms.map(arm => `benchmarks/adapters/${arm.adapter}.mjs`)),
];
const cases = [100, 1000, 5000].flatMap(n => [1, Math.round(n / 10), Math.round(n / 2), n].map(count => ({
  id: `n${n}-k${count}`, n, count,
})));
const settle = () => new Promise(resolve => setImmediate(resolve));
const nativeMethods = ['createSelectorQuery', 'createIntersectionObserver', 'createMediaQueryObserver',
  'selectComponent', 'selectAllComponents', 'getTabBar', 'getPageId', 'animate', 'clearAnimation',
  'getOpenerEventChannel', 'applyAnimatedStyle', 'clearAnimatedStyle', 'setUpdatePerformanceListener',
  'getPassiveEvent', 'setPassiveEvent', 'setInitialRenderingCache', 'triggerEvent', 'selectOwnerComponent', 'getRelationNodes'];

function apply(data, patch) {
  for (const [key, value] of Object.entries(patch)) {
    if (key === 'listData') { data.listData = value; continue; }
    const match = /^listData\[(\d+)\]\.(id|type|city|limit|amount|valid|date)$/.exec(key);
    assert(match, `Unknown path ${key}`);
    assert(data.listData[Number(match[1])], `Missing row ${key}`);
    data.listData[Number(match[1])][match[2]] = value;
  }
}

async function worker(name) {
  const arm = arms.find(arm => arm.name === name);
  assert(arm);
  let definition;
  globalThis.Page = value => { definition = value; };
  const adapter = createRequire(import.meta.url)(path.join(run.generated, `${name}.cjs`));
  async function sample(scenario) {
    adapter.registerPage(arm.strategy);
    let calls = 0, bytes = 0, pending = 0, peak = 0, patches = [];
    const host = { ...definition, data: structuredClone(definition.data ?? {}), setData(patch, callback) {
      const json = JSON.stringify(patch);
      patches.push(json); calls++; bytes += Buffer.byteLength(json);
      apply(this.data, JSON.parse(json));
      pending++; peak = Math.max(peak, pending);
      queueMicrotask(() => { pending--; callback?.(); });
    } };
    for (const method of nativeMethods) host[method] = () => {};
    host.onLoad?.({});
    await settle();
    const setupStart = performance.now();
    const seed = coupons(scenario.n);
    host.resetBenchmark({ listData: seed });
    await settle();
    const setupMs = performance.now() - setupStart;
    assert.equal(pending, 0);
    assert.deepEqual(host.data.listData, seed);
    const view = structuredClone(host.data);
    calls = bytes = peak = 0;
    patches = [];
    const start = performance.now();
    host.applyBenchmark({ type: 'dense', count: scenario.count });
    await settle();
    const elapsedMs = performance.now() - start;
    assert.equal(pending, 0);
    const expected = structuredClone(seed);
    for (let i = 0; i < scenario.count; i++) expected[i].amount++;
    assert.deepEqual(host.data.listData, expected, `${name}/${scenario.id}/host`);
    for (const json of patches) apply(view, JSON.parse(json));
    assert.deepEqual(view.listData, expected, `${name}/${scenario.id}/independent replay`);
    const stats = host.projectionStats?.() ?? null;
    if (arm.strategy === 'sparse') {
      assert.equal(stats.sparseRowsVisited, scenario.count);
      assert.equal(stats.sparseFieldReads, scenario.count * 7);
      assert.equal(stats.tableFieldReads, 0);
    } else if (arm.strategy === 'whole') {
      assert.equal(stats.sparseRowsVisited, 0);
      assert.equal(stats.sparseFieldReads, 0);
      assert.equal(stats.tableFieldReads, scenario.n * 7);
      assert.equal(stats.decisions[0].wholeBytes, bytes);
    }
    if (stats) assert.equal(stats.bytes, bytes);
    assert.equal(calls, 1); assert.equal(peak, 1);
    host.onUnload?.();
    await settle();
    return { id: scenario.id, elapsedMs, setupMs, calls, bytes, peak, stats, hostVerified: true, viewVerified: true };
  }
  const results = [];
  for (let round = -3; round < 5; round++) {
    const offset = (round + 3) % cases.length;
    for (const scenario of [...cases.slice(offset), ...cases.slice(0, offset)]) {
      const result = await sample(scenario);
      if (round >= 0) results.push({ round, ...result });
    }
  }
  return { framework: name, results };
}

if (workerMode) {
  console.log(JSON.stringify(await worker(process.argv[3])));
} else {
  await reserveRun(run);
  const hashes = await hashFiles(root, files);
  const baselines = await archivedBaselines(root, ['benchmarks/results/density.json']);
  for (const arm of arms) {
    await build({
      bundle: true, minify: true, platform: 'neutral', conditions: ['default'], target: 'es2020',
      define: { 'process.env.NODE_ENV': '"production"' }, format: 'cjs',
      entryPoints: [path.join(root, `benchmarks/adapters/${arm.adapter}.mjs`)],
      outfile: path.join(run.generated, `${arm.name}.cjs`),
    });
  }
  const bundles = arms.map(arm => path.relative(root, path.join(run.generated, `${arm.name}.cjs`)));
  const bundleHashes = await hashFiles(root, bundles);
  const workers = [];
  for (let processRun = 0; processRun < 3; processRun++) {
    for (const arm of processRun % 2 ? [...arms].reverse() : arms) {
      console.log(`Batch list ${processRun + 1}/3: ${arm.name}`);
      const child = spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--worker', arm.name, run.id], {
        cwd: root, env: { ...process.env, NODE_ENV: 'production' }, encoding: 'utf8', timeout: 300000,
      });
      if (child.status !== 0) throw new Error(child.stderr || child.error?.message || child.stdout);
      workers.push({ processRun, ...JSON.parse(child.stdout) });
    }
  }
  const quantile = (values, p) => [...values].sort((a, b) => a - b)[Math.round((values.length - 1) * p)];
  const unique = values => { assert.equal(new Set(values).size, 1); return values[0]; };
  const summary = cases.map(scenario => {
    const measured = Object.fromEntries(arms.map(arm => {
      const samples = workers.filter(w => w.framework === arm.name).flatMap(w => w.results).filter(s => s.id === scenario.id);
      assert.equal(samples.length, 15);
      return [arm.name, {
        n: samples.length, medianMs: quantile(samples.map(s => s.elapsedMs), .5),
        p10Ms: quantile(samples.map(s => s.elapsedMs), .1), p90Ms: quantile(samples.map(s => s.elapsedMs), .9),
        setupMedianMs: quantile(samples.map(s => s.setupMs), .5),
        calls: unique(samples.map(s => s.calls)), bytes: unique(samples.map(s => s.bytes)),
        peak: unique(samples.map(s => s.peak)), stats: samples[0].stats,
      }];
    }));
    assert.equal(measured['batch-sparse'].bytes, measured['public-loop'].bytes);
    assert.equal(measured['batch-whole'].bytes, measured['public-whole'].bytes);
    return { ...scenario, arms: measured };
  });
  await verifyHashes(root, { ...hashes, ...bundleHashes });
  await verifyHashes(root, Object.fromEntries(baselines.map(b => [b.file, b.sha256])));
  // Preserve the exact measured bundles, so cleaning .generated leaves replayable evidence.
  const artifacts = {};
  for (const arm of arms) {
    const target = path.join(run.results, `${arm.name}.cjs`);
    await writeFile(target, await readFile(path.join(run.generated, `${arm.name}.cjs`)), { flag: 'wx' });
    Object.assign(artifacts, await hashFiles(root, [path.relative(root, target)]));
  }
  const result = {
    schemaVersion: 1, generatedAt: new Date().toISOString(), runId: run.id,
    layer: 'Production Node with actual JSON stringify/parse and callback mock; no WeChat renderer',
    scope: 'Independent scalar-only batch prototype versus public createList.update loop and bindList whole fallback; no public API change',
    environment: { node: process.version, cpu: os.cpus()[0].model, platform: process.platform, arch: process.arch, os: os.release() },
    methodology: { independentProcessesPerArm: 3, warmupRoundsPerProcess: 3, samplesPerProcess: 5,
      completion: 'setImmediate after one identical amount-update operation; setup and independent validation outside timing',
      strategies: 'Forced sparse/whole before projection; no automatically calibrated switching threshold',
      installation: 'Batch starts after complete view callback; public arms install via runtime bridge. Report separately; not cold start.',
      input: 'Same seven scalar fields, uniform prefix updates. Prototype requires its explicit write entry; public API additionally supports reactive accessors and nested JSON.',
      sparseWork: 'Prototype visits only touched keys; whole work reads the entire table but builds no child paths or per-row effects',
      noOutlierRemoval: true },
    hashes, bundleHashes: artifacts, generatedBundleHashes: bundleHashes, baselines, summary, workers,
  };
  const cell = a => `${a.medianMs.toFixed(3)} / ${a.bytes}`;
  const rows = summary.map(row => `| ${row.n} / ${row.count} | ${arms.map(a => cell(row.arms[a.name])).join(' | ')} |`);
  const setups = summary.map(row => `| ${row.n} / ${row.count} | ${arms.map(a => row.arms[a.name].setupMedianMs.toFixed(3)).join(' | ')} |`);
  const text = `# 批量入口的 Node 对照

生成于 ${result.generatedAt}，运行 ${run.id}。${result.environment.cpu} / ${process.version}。每格 15 样本，3 个独立进程，每进程预热 3 次、采样 5 次，顺序轮转。全部 ${workers.reduce((sum, w) => sum + w.results.length, 0)} 个采样均校验 host 和实际 JSON 补丁独立重放，预热也校验；源码与产物测量前后哈希相同。

原型留在 benchmarks/experimental，仅接受声明标量字段与显式批量写入，没有公开行 store/accessor 和任意嵌套 JSON 的完整能力。本次固定 sparse/whole 策略以暴露成本，不启用自动阈值。策略在行投影、路径构造之前选择，写入验证仍需处理变化字段。所有组发送一次、最多一个在途；下表中位数 ms / UTF-8 B。

| 表长 / 变化行 | 公开 update 循环 | 公开 bindList 整表 | 原型 sparse | 原型 whole |
| --- | ---: | ---: | ---: | ---: |
${rows.join('\n')}

初始化并完成首次 callback / 安装（ms，不是完整冷启动；原型没有行响应式 store 与订阅，不能称为等功能比较）：

| 表长 / 变化行 | 公开 update 循环 | 公开 bindList 整表 | 原型 sparse | 原型 whole |
| --- | ---: | ---: | ---: | ---: |
${setups.join('\n')}

每个采样均断言：原型 sparse 访问 k 行、比较 7k 字段，whole 访问 7N 字段且不构造子路径；相同形状的原型/公开补丁字节完全相等。whole 仍要生成整表，不消除 O(N) 读取和传输。源码中的成本模型仅可显式注入，测试用系数不能作为本原型或微信的校准；实际字段大小与微信 WXML/callback 成本仍需下一项验证。

这里只测 Node 逻辑层及 JSON mock。旧 density 报告未改写，引用输入的漂移见 JSON baselines。原始样本、p10/p90、计数与哈希见 [batch-list.json](batch-list.json)，本目录保留实际 bundle。复跑：npm run benchmark:batch。
`;
  await writeFile(path.join(run.results, 'batch-list.json'), JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
  await writeFile(path.join(run.results, 'README.md'), text, { flag: 'wx' });
  completeRun(run);
  console.log(`Saved ${path.relative(root, run.results)}`);
}
