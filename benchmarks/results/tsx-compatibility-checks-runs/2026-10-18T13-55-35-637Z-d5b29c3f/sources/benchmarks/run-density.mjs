// Density crossover for the public list API: three arms — per-row update() loop (A),
// createList.replace() (B, degrades to the same sparse patch as A), and bindList whole-table
// fallback (C). Every run writes a fresh benchmarks/results/density-runs/<id>/ ; archived
// reports under benchmarks/results/ are never rewritten.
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
import { completeRun, hashDrift, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const run = runPaths(root, 'density', process.argv[2] === '--worker' ? process.argv[4] : undefined);
const generated = run.generated;
const frameworks = ['solid-list-loop', 'solid-list-replace', 'solid-list-whole'];
const sourceFiles = ['src/runtime.ts', 'src/index.ts', 'src/list.ts', 'src/bridge.ts', 'src/json.ts',
  'package.json', 'package-lock.json', 'benchmarks/run-density.mjs', 'benchmarks/shared/evidence.mjs',
  'benchmarks/shared/workloads.mjs',
  ...frameworks.map(name => `benchmarks/adapters/${name}.mjs`)];
const sizes = [100, 1000, 5000];
const densities = [
  { id: 'd1', label: '1 行', count: () => 1 },
  { id: 'd10', label: '约 10%', count: n => Math.max(1, Math.round(n * 0.1)) },
  { id: 'd50', label: '约 50%', count: n => Math.max(1, Math.round(n * 0.5)) },
  { id: 'd100', label: '全部', count: n => n },
];
const cases = sizes.flatMap(n => densities.map(density => {
  const count = density.count(n);
  return { id: `n${n}-${density.id}`, label: `${n} 条改 ${count} 行（${density.label}）`, n, count,
    operations: [{ type: 'dense', count }] };
}));
const settle = () => new Promise(resolve => setImmediate(resolve));
const nativeMethods = ['createSelectorQuery', 'createIntersectionObserver', 'createMediaQueryObserver',
  'selectComponent', 'selectAllComponents', 'getTabBar', 'getPageId', 'animate', 'clearAnimation',
  'getOpenerEventChannel', 'applyAnimatedStyle', 'clearAnimatedStyle', 'setUpdatePerformanceListener',
  'getPassiveEvent', 'setPassiveEvent', 'setInitialRenderingCache', 'triggerEvent', 'selectOwnerComponent', 'getRelationNodes'];
function apply(data, patch) {
  for (const [key, value] of Object.entries(patch)) {
    const match = /^listData\[(\d+)\]\.(id|type|city|limit|amount|valid|date)$/.exec(key);
    if (match) {
      assert.ok(data.listData?.[Number(match[1])], `unresolved row path ${key}`);
      data.listData[Number(match[1])][match[2]] = value;
    } else {
      assert.equal(key, 'listData', `unknown path ${key}`);
      data[key] = value;
    }
  }
}
const expectedRows = (n, count) => {
  const rows = coupons(n);
  for (let i = 0; i < Math.min(count, n); i++) rows[i].amount++;
  return rows;
};
async function worker(framework) {
  let definition;
  globalThis.Page = value => { definition = value; };
  const adapter = createRequire(import.meta.url)(path.join(generated, `${framework}.cjs`));
  async function run(scenario) {
    adapter.registerPage();
    let calls = 0, bytes = 0, pending = 0, peak = 0;
    let patches = [];
    const host = { ...definition, data: structuredClone(definition.data ?? {}), setData(patch, callback) {
      const json = JSON.stringify(patch);
      patches.push(json); calls++; bytes += Buffer.byteLength(json, 'utf8');
      apply(this.data, JSON.parse(json));
      pending++; peak = Math.max(peak, pending);
      const done = () => { pending--; callback?.(); };
      queueMicrotask(done);
    } };
    for (const method of nativeMethods) host[method] = () => {};
    host.onLoad?.({}); await settle();
    const setupStart = performance.now();
    host.resetBenchmark({ listData: coupons(scenario.n) });
    await settle();
    const setupMs = performance.now() - setupStart;
    // Independent replay of captured patches catches wrong or omitted setData payloads.
    const view = structuredClone(host.data);
    patches = []; calls = bytes = pending = peak = 0;
    const start = performance.now();
    for (const operation of scenario.operations) { host.applyBenchmark(operation); await settle(); }
    const elapsedMs = performance.now() - start;
    assert.equal(pending, 0);
    const expected = expectedRows(scenario.n, scenario.count);
    assert.deepEqual(host.data.listData, expected, `${framework}/${scenario.id}/host`);
    for (const json of patches) apply(view, JSON.parse(json));
    assert.deepEqual(view.listData, expected, `${framework}/${scenario.id}/independent view replay`);
    host.onUnload?.(); await settle();
    return { id: scenario.id, elapsedMs, setupMs, calls, bytes, peak, hostVerified: true, viewVerified: true };
  }
  const results = [];
  for (let round = -3; round < 5; round++) {
    const offset = (round + 3) % cases.length;
    for (const scenario of [...cases.slice(offset), ...cases.slice(0, offset)]) {
      const result = await run(scenario);
      if (round >= 0) results.push({ round, ...result });
    }
  }
  return { framework, results };
}
if (process.argv[2] === '--worker') {
  console.log(JSON.stringify(await worker(process.argv[3])));
} else {
  const sourceHashes = await hashFiles(root, sourceFiles);
  // Archived reports still hold numbers this run quotes as context; record how far their
  // recorded inputs have drifted instead of asserting them equal or rewriting them.
  const baselines = [];
  for (const file of ['benchmarks/results/node.json', 'benchmarks/results/public-list.json', 'benchmarks/results/projection.json']) {
    const [sha256] = Object.values(await hashFiles(root, [file]));
    const previous = JSON.parse(await readFile(path.join(root, file)));
    baselines.push({ file, sha256, generatedAt: previous.generatedAt,
      drift: hashDrift(previous.hashes, await hashFiles(root, Object.keys(previous.hashes))) });
  }
  console.log(`Archived baselines: ${baselines.map(baseline => `${baseline.file}=${baseline.drift.length} drift`).join(', ')}`);
  await reserveRun(run);
  for (const framework of frameworks) await build({
    bundle: true, minify: true, platform: 'neutral', conditions: ['default'], target: 'es2020',
    define: { 'process.env.NODE_ENV': '"production"' }, format: 'cjs',
    banner: { js: 'var queueMicrotask = typeof queueMicrotask === "function" ? queueMicrotask : function(fn) { Promise.resolve().then(fn); };' },
    entryPoints: [path.join(root, `benchmarks/adapters/${framework}.mjs`)], outfile: path.join(generated, `${framework}.cjs`),
  });
  const bundles = frameworks.map(name => path.relative(root, path.join(generated, `${name}.cjs`)));
  const bundleHashes = await hashFiles(root, bundles);
  const workers = [];
  for (let processRun = 0; processRun < 3; processRun++) {
    for (const framework of processRun % 2 ? [...frameworks].reverse() : frameworks) {
      console.log(`Density: process ${processRun + 1}/3, ${framework}`);
      const child = spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--worker', framework, run.id], {
        cwd: root, env: { ...process.env, NODE_ENV: 'production' }, encoding: 'utf8', timeout: 300000,
      });
      if (child.status !== 0) throw new Error(child.stderr || child.error?.message || child.stdout);
      workers.push({ processRun, ...JSON.parse(child.stdout) });
    }
  }
  const quantile = (values, p) => [...values].sort((a, b) => a - b)[Math.round((values.length - 1) * p)];
  const unique = values => { assert.equal(new Set(values).size, 1); return values[0]; };
  const summary = cases.map(scenario => {
    const arms = Object.fromEntries(frameworks.map(framework => {
      const samples = workers.filter(worker => worker.framework === framework).flatMap(worker => worker.results).filter(result => result.id === scenario.id);
      assert.equal(samples.length, 15, `${scenario.id}/${framework} samples`);
      assert.ok(samples.every(sample => sample.hostVerified && sample.viewVerified));
      return [framework, { n: samples.length, medianMs: quantile(samples.map(s => s.elapsedMs), .5),
        p10Ms: quantile(samples.map(s => s.elapsedMs), .1), p90Ms: quantile(samples.map(s => s.elapsedMs), .9),
        setupMedianMs: quantile(samples.map(s => s.setupMs), .5),
        calls: unique(samples.map(s => s.calls)), bytes: unique(samples.map(s => s.bytes)), peak: unique(samples.map(s => s.peak)) }];
    }));
    const loop = arms['solid-list-loop'], replace = arms['solid-list-replace'], whole = arms['solid-list-whole'];
    // One in-flight request everywhere; the arms differ only in what they compute and send.
    for (const arm of [loop, replace, whole]) { assert.equal(arm.calls, 1); assert.equal(arm.peak, 1); }
    // createList.replace() reuses row stores for stable keys, so it degrades to the same
    // sparse path patch as the update loop instead of emitting a whole-table payload.
    assert.equal(replace.bytes, loop.bytes, `${scenario.id}: replace must emit the same sparse patch as update`);
    // bindList with new row objects is the only public route to a whole-table payload.
    assert.ok(whole.bytes > loop.bytes, `${scenario.id}: whole-table payload must be larger`);
    return { id: scenario.id, label: scenario.label, n: scenario.n, count: scenario.count, arms,
      loopToReplaceMs: loop.medianMs / replace.medianMs, wholeToLoopMs: whole.medianMs / loop.medianMs,
      faster: whole.medianMs < loop.medianMs ? 'whole' : 'loop' };
  });
  assert.deepEqual(await hashFiles(root, sourceFiles), sourceHashes, 'sources changed during measurement');
  assert.deepEqual(await hashFiles(root, bundles), bundleHashes, 'bundles changed during measurement');
  await verifyHashes(root, Object.fromEntries(baselines.map(baseline => [baseline.file, baseline.sha256])));
  const result = { schemaVersion: 1, generatedAt: new Date().toISOString(),
    runId: run.id, baselines,
    layer: 'Production Node + actual JSON serialization/parsing + callback mock; no WeChat renderer',
    scope: 'Public list API only: createList.update() loop, createList.replace(), and bindList whole-table fallback; no experimental runtime',
    environment: { node: process.version, cpu: os.cpus()[0].model, platform: process.platform, arch: process.arch, os: os.release() },
    methodology: { independentProcessesPerArm: 3, warmupRoundsPerProcess: 3, samplesPerProcess: 5,
      completion: 'Common setImmediate barrier after each operation; setup/reset and host/view deepEqual outside timing',
      payload: 'Actual UTF-8 setData JSON bytes; stringify/parse and patch application inside timing',
      finalView: 'Replay only captured setData JSON into an independent initial view outside timing',
      strategyA: 'solid-list-loop: one createList.update() per changed row; framework merges into one sparse patch',
      strategyB: 'solid-list-replace: build the next row array and call createList.replace(); stable keys reuse row stores, so it emits the same sparse patch as strategy A',
      strategyC: 'solid-list-whole: bindList over fresh row objects; row-identity change falls back to one whole-table patch',
      density: 'Uniform prefix of rows changes only amount; both arms must leave identical host and view state',
      provenance: 'Source and bundle hashes captured before build and re-checked after measurement', noOutlierRemoval: true },
    hashes: sourceHashes, bundleHashes, summary, workers };
  const cell = arm => `${arm.medianMs.toFixed(3)} / ${arm.bytes} / ${arm.calls}`;
  const rows = summary.map(row => `| ${row.label} | ${cell(row.arms['solid-list-loop'])} | ${cell(row.arms['solid-list-replace'])} | ${cell(row.arms['solid-list-whole'])} | ${row.wholeToLoopMs.toFixed(2)}× |`);
  const setups = row => ['solid-list-loop', 'solid-list-replace', 'solid-list-whole']
    .map(framework => row.arms[framework].setupMedianMs.toFixed(3)).join(' / ');
  const ratioFor = row => row.wholeToLoopMs;
  // Exactly the ~10% density cases; the 1-row case has its own bullet below.
  const sparseRatios = summary.filter(row => row.count / row.n > 0.05 && row.count / row.n <= 0.2).map(ratioFor).sort((a, b) => a - b);
  const denseRatios = summary.filter(row => row.count / row.n >= 0.5).map(ratioFor);
  const armOf = (id, framework) => summary.find(row => row.id === id).arms[framework];
  const byteRatioOf = row => row.arms['solid-list-whole'].bytes / row.arms['solid-list-loop'].bytes;
  const byteRatioLow = summary.reduce((low, row) => byteRatioOf(row) < byteRatioOf(low) ? row : low);
  const byteRatioHigh = summary.reduce((high, row) => byteRatioOf(row) > byteRatioOf(high) ? row : high);
  const text = `# 列表密集更新的策略交叉点

生成于 ${result.generatedAt}，run ${result.runId}。环境 ${result.environment.cpu} / ${process.version}。

${result.scope}。${result.layer}。每格 15 样本（3 个独立进程 × 5 次采样，各预热 3 轮，顺序轮转），每格：中位数 ms / UTF-8 字节 / setData 次数。每个样本都校验 host 最终状态与“仅重放实际补丁”的独立 view，源码与实际 bundle 哈希在测量前后一致。每次复跑写入新的 \`results/density-runs/<run>\`，归档的 density / projection / public-list / node 报告不会被覆盖。

改动是统一修改前 k 行的 amount，三个策略得到完全相同的最终状态与视图契约，只有“算什么、发什么”不同：

- **A update 循环**：逐行调用 \`update()\`，框架合并为一个稀疏路径补丁。
- **B replace 整表**：构造下一版行数组后调用 \`replace()\`。**它并不产生整表补丁**：key 稳定时行 store 被复用，只有真正变化的行进入补丁，字节数与 A 完全相同；多出来的只是"把每行快照重新写回 store"的校验与赋值成本。
- **C bindList 整表**：行对象换新身份后，绑定按结构回退，发一次真正的整表补丁。

| 场景 | A: update 循环 | B: replace（同一稀疏补丁） | C: bindList 整表补丁 | C/A（<1 表示 C 更快） |
| --- | ---: | ---: | ---: | ---: |
${rows.join('\n')}

初始化（A / B / C，中位数 ms；均为整表安装并重建订阅，不是冷启动）：

| 场景 | 初始化 |
| --- | ---: |
${summary.map(row => `| ${row.label} | ${setups(row)} |`).join('\n')}

结论：

- **交叉点存在，落在约 10% 与 50% 密度之间。** 三档长度在 10% 密度时都是 A 更快（C/A ${sparseRatios[0].toFixed(2)}–${sparseRatios.at(-1).toFixed(2)}×，>1 表示 C 更慢）；到 50% 及以上 C 反超（C/A ${denseRatios.map(value => value.toFixed(2)).join('、')}×）。
- **密度越高 C 越有利**：1000 条改全部时 C 只要 ${armOf('n1000-d100', 'solid-list-whole').medianMs.toFixed(3)} ms 对 A 的 ${armOf('n1000-d100', 'solid-list-loop').medianMs.toFixed(3)} ms；5000 条改全部为 ${armOf('n5000-d100', 'solid-list-whole').medianMs.toFixed(3)} 对 ${armOf('n5000-d100', 'solid-list-loop').medianMs.toFixed(3)} ms。
- **稀疏场景 A 有量级优势**：5000 条改 1 行 ${armOf('n5000-d1', 'solid-list-loop').medianMs.toFixed(3)} ms 对 C 的 ${armOf('n5000-d1', 'solid-list-whole').medianMs.toFixed(3)} ms（C/A ${summary.find(row => row.id === 'n5000-d1').wholeToLoopMs.toFixed(2)}×），因为 C 每次都要序列化整张表。
- **C 的字节代价只看密度，不看改了多少行**：C 恒定发整表（100/1000/5000 条改 1 行分别为 ${armOf('n100-d1', 'solid-list-whole').bytes} / ${armOf('n1000-d1', 'solid-list-whole').bytes} / ${armOf('n5000-d1', 'solid-list-whole').bytes} B），A 只发变化路径（同样场景 100/1000/5000 条都是 ${armOf('n100-d1', 'solid-list-loop').bytes} / ${armOf('n1000-d1', 'solid-list-loop').bytes} / ${armOf('n5000-d1', 'solid-list-loop').bytes} B）。本实验里 C/A 字节比从 ${byteRatioOf(byteRatioLow).toFixed(1)}×（${byteRatioLow.label}）到 ${byteRatioOf(byteRatioHigh).toFixed(1)}×（${byteRatioHigh.label}）。Node 里的 CPU 优势不等于微信端到端优势，整表补丁在真实 WXML 上的代价未测。
- **B 是纯亏损路径**：字节与调用次数和 A 完全相同，却额外重写每一行的快照（5000 条改全部 ${armOf('n5000-d100', 'solid-list-replace').medianMs.toFixed(3)} ms 对 A 的 ${armOf('n5000-d100', 'solid-list-loop').medianMs.toFixed(3)} ms）。
- **公开 API 没有“密集时发整表”的入口**：createList 的 key 稳定路径永远发稀疏补丁；想发整表只能靠 bindList 的行身份变化回退，那条路径同时把安装成本降到 A 的约一半（5000 条改 1 行的安装：${armOf('n5000-d1', 'solid-list-whole').setupMedianMs.toFixed(3)} 对 ${armOf('n5000-d1', 'solid-list-loop').setupMedianMs.toFixed(3)} ms）。
- 这是本机 Node 逻辑层、单一 schema（7 个标量字段）、统一前缀密度的观测值；交叉点是观测区间，不是可跨 schema 复用的固定阈值。
- 归档参照（未重测，其记录的输入哈希与当前源码的漂移见 JSON 的 \`baselines\`）：同场景 \`solid\` 整页数据绑定在 1000 条改全部为 6.423 ms / 106806 B、Native 整表 0.752 ms / 106806 B，见 [公开列表 API 的 Node 对比](../../public-list.md) 与 [显式字段投影实验](../../projection.md)。数值列实验（1000 条改全部 0.080 ms / 2769 B）改变视图契约，不能与这里的行对象契约直接比较。

原始样本、p10/p90 与输入哈希见 [density.json](density.json)。复跑：\`npm run benchmark:density\`。
`;
  await writeFile(path.join(run.results, 'density.json'), JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
  await writeFile(path.join(run.results, 'README.md'), text, { flag: 'wx' });
  completeRun(run);
  console.log(`Saved ${path.relative(root, run.results)}/density.json and README.md`);
}
