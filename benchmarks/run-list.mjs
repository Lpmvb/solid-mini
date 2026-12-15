// Public API measurements, independent of archived fixed-list experiments.
// Every run writes a fresh benchmarks/results/public-list-runs/<id>/ ; the archived
// benchmarks/results/public-list.md is never rewritten.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { performance } from 'node:perf_hooks';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { initialState, mutate } from './shared/workloads.mjs';
import { completeRun, hashFiles, reserveRun, runPaths } from './shared/evidence.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const run = runPaths(root, 'public-list', process.argv[2] === '--worker' ? process.argv[4] : undefined);
const generated = run.generated;
const frameworks = ['native', 'vue', 'solid', 'solid-list', 'native-path-batched'];
const sourceFiles = ['src/runtime.ts', 'src/index.ts', 'src/list.ts', 'src/bridge.ts', 'src/json.ts',
  'package.json', 'package-lock.json', 'benchmarks/run-list.mjs', 'benchmarks/shared/evidence.mjs',
  'benchmarks/shared/workloads.mjs',
  ...frameworks.map(name => `benchmarks/adapters/${name}.mjs`)];
const cases = [
  ...[100, 1000, 5000].map(n => ({ id: `one${n}`, n, operations: [{ type: 'one' }], path: true })),
  { id: 'all1000', n: 1000, operations: [{ type: 'all' }] },
  { id: 'append100-to1000', n: 1000, operations: [{ type: 'append', count: 100 }] },
  { id: 'delete1000', n: 1000, operations: [{ type: 'delete' }] },
  { id: 'clear1000', n: 1000, operations: [{ type: 'clear' }] },
  { id: 'tab5000', n: 5000, background: 5000, operations: [{ type: 'tab' }] },
  { id: 'burst20-one1000', n: 1000, burst: true, path: true, operations: Array.from({ length: 20 }, () => ({ type: 'one' })) },
  { id: 'held20-one1000', n: 1000, hold: true, path: true, operations: Array.from({ length: 20 }, () => ({ type: 'one' })) },
];
const settle = () => new Promise(resolve => setImmediate(resolve));
const nativeMethods = ['createSelectorQuery', 'createIntersectionObserver', 'createMediaQueryObserver',
  'selectComponent', 'selectAllComponents', 'getTabBar', 'getPageId', 'animate', 'clearAnimation',
  'getOpenerEventChannel', 'applyAnimatedStyle', 'clearAnimatedStyle', 'setUpdatePerformanceListener',
  'getPassiveEvent', 'setPassiveEvent', 'setInitialRenderingCache', 'triggerEvent', 'selectOwnerComponent', 'getRelationNodes'];
function apply(data, patch) {
  for (const [key, value] of Object.entries(patch)) {
    const entry = /^(listData|listData2)\[(\d+)\]$/.exec(key);
    if (entry) {
      assert.ok(!Object.hasOwn(patch, entry[1]), 'conflicting parent/child paths');
      (data[entry[1]] ??= [])[Number(entry[2])] = value;
      continue;
    }
    const match = /^(listData|listData2)\[(\d+)\]\.(id|type|city|limit|amount|valid|date)$/.exec(key);
    if (match) {
      assert.ok(!Object.hasOwn(patch, match[1]), 'conflicting parent/child paths');
      assert.ok(data[match[1]]?.[Number(match[2])], 'unresolved row path');
      data[match[1]][Number(match[2])][match[3]] = value;
    } else {
      assert.ok(['listData', 'listData2', 'show2'].includes(key), `unknown path ${key}`);
      data[key] = value;
    }
  }
}
async function worker(framework) {
  let definition;
  globalThis.Page = value => { definition = value; };
  const adapter = createRequire(import.meta.url)(path.join(generated, `${framework}.cjs`));
  async function run(scenario) {
    adapter.registerPage();
    let calls = 0, bytes = 0, pending = 0, peak = 0;
    let patches = [];
    const callbacks = [];
    const host = { ...definition, data: structuredClone(definition.data ?? {}), setData(patch, callback) {
      const json = JSON.stringify(patch);
      patches.push(json); calls++; bytes += Buffer.byteLength(json, 'utf8');
      apply(this.data, JSON.parse(json));
      pending++; peak = Math.max(peak, pending);
      const done = () => { pending--; callback?.(); };
      if (scenario.hold) callbacks.push(done); else queueMicrotask(done);
    } };
    for (const method of nativeMethods) host[method] = () => {};
    async function release() { while (callbacks.length) { callbacks.shift()(); await settle(); } }
    host.onLoad?.({}); await settle(); await release();
    const setupStart = performance.now();
    host.resetBenchmark(initialState(scenario.n, scenario.background ?? 0));
    await settle(); await release();
    const setupMs = performance.now() - setupStart;
    const view = structuredClone(host.data);
    patches = []; calls = bytes = pending = peak = 0;
    const start = performance.now();
    for (const operation of scenario.operations) {
      host.applyBenchmark(operation);
      if (!scenario.burst) await settle();
    }
    if (scenario.burst) await settle();
    const beforeRelease = { calls, bytes, peak, pending };
    if (scenario.hold) await release();
    const elapsedMs = performance.now() - start;
    assert.equal(pending, 0);
    const expected = initialState(scenario.n, scenario.background ?? 0);
    for (const operation of scenario.operations) mutate(expected, operation);
    assert.deepEqual(host.data, expected, `${framework}/${scenario.id}/host`);
    for (const json of patches) apply(view, JSON.parse(json));
    assert.deepEqual(view, expected, `${framework}/${scenario.id}/independent view replay`);
    host.onUnload?.(); await settle();
    return { id: scenario.id, elapsedMs, setupMs, calls, bytes, peak, beforeRelease, hostVerified: true, viewVerified: true };
  }
  const selected = cases.filter(scenario => framework !== 'native-path-batched' || scenario.path);
  const results = [];
  for (let round = -3; round < 5; round++) {
    const offset = (round + 3) % selected.length;
    for (const scenario of [...selected.slice(offset), ...selected.slice(0, offset)]) {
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
    const offset = processRun * 2 % frameworks.length;
    for (const framework of [...frameworks.slice(offset), ...frameworks.slice(0, offset)]) {
      console.log(`Public list: process ${processRun + 1}/3, ${framework}`);
      const child = spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--worker', framework, run.id], {
        cwd: root, env: { ...process.env, NODE_ENV: 'production' }, encoding: 'utf8', timeout: 120000,
      });
      if (child.status !== 0) throw new Error(child.stderr || child.error?.message || child.stdout);
      workers.push({ processRun, ...JSON.parse(child.stdout) });
    }
  }
  const quantile = (values, p) => [...values].sort((a, b) => a - b)[Math.round((values.length - 1) * p)];
  const unique = values => { assert.equal(new Set(values).size, 1); return values[0]; };
  const summary = cases.map(scenario => ({
    id: scenario.id, hold: !!scenario.hold, frameworks: Object.fromEntries(
      frameworks.filter(framework => framework !== 'native-path-batched' || scenario.path).map(framework => {
        const samples = workers.filter(worker => worker.framework === framework).flatMap(worker => worker.results).filter(result => result.id === scenario.id);
        assert.equal(samples.length, 15);
        assert.ok(samples.every(sample => sample.hostVerified && sample.viewVerified));
        return [framework, { n: samples.length, medianMs: quantile(samples.map(s => s.elapsedMs), .5),
          p10Ms: quantile(samples.map(s => s.elapsedMs), .1), p90Ms: quantile(samples.map(s => s.elapsedMs), .9),
          setupMedianMs: quantile(samples.map(s => s.setupMs), .5),
          calls: unique(samples.map(s => s.calls)), bytes: unique(samples.map(s => s.bytes)), peak: unique(samples.map(s => s.peak)) }];
      })),
  }));
  assert.deepEqual(await hashFiles(root, sourceFiles), sourceHashes, 'sources changed during measurement');
  assert.deepEqual(await hashFiles(root, bundles), bundleHashes, 'bundles changed during measurement');
  const result = { generatedAt: new Date().toISOString(), runId: run.id, environment: { node: process.version, platform: process.platform, arch: process.arch,
    cpu: os.cpus()[0].model }, scope: 'Production Node + actual JSON serialization/parsing + callback mock; no WeChat renderer',
    hashes: sourceHashes, bundleHashes, summary, workers };
  const rows = summary.map(row => `| ${row.id} | ${frameworks.map(framework => {
    const value = row.frameworks[framework];
    return value ? `${value.medianMs.toFixed(3)} / ${value.bytes} / ${value.calls}` : '—';
  }).join(' | ')} |`);
  const setups = summary.filter(row => ['one1000', 'one5000'].includes(row.id)).map(row =>
    `| ${row.id} | ${frameworks.map(framework => row.frameworks[framework]?.setupMedianMs.toFixed(3) ?? '—').join(' | ')} |`);
  const text = `# 公开列表 API 的 Node 对比\n\n生成于 ${result.generatedAt}，run ${result.runId}。环境 ${result.environment.cpu} / ${process.version}。\n\n${result.scope}。每格 15 样本，3 独立进程，每进程预热 3 次、采样 5 次；顺序轮转。每次验证 host 和独立补丁重放 view，源码与实际 bundle 哈希在测量前后相同。每次复跑写入新的 \`results/public-list-runs/<run>\`；归档的 public-list / projection / density / node 报告与旧实验归档都不会被覆盖。\n\n每格：中位数 ms / UTF-8 字节 / setData 次数。暂扣回调场景验证背压和工作量，不用于速度排名。\n\n| 场景 | ${frameworks.join(' | ')} |\n| --- | ${frameworks.map(() => '---:').join(' | ')} |\n${rows.join('\n')}\n\n初始化列表与安装订阅的中位数 ms（已包含 JSON mock 和调度栅栏，不是冷启动）：\n\n| 场景 | ${frameworks.join(' | ')} |\n| --- | ${frameworks.map(() => '---:').join(' | ')} |\n${setups.join('\n')}\n\n公开模式保留原行对象视图契约；单行更新由 createList 独立行状态和列表字段补丁处理，追加、删除、清空先整表回退。密集更新仍遍历所有行并计算字段，尚未实现紧凑列或跳过逐行计算的批量入口。Native 路径合并参照只测支持的稀疏操作。亚毫秒差异不能推出所有环境排名；未测真机、内存和完整首屏。\n\n原始样本、p10/p90、输入哈希见 [public-list.json](public-list.json)。复跑：\`npm run benchmark:list\`。\n`;
  await writeFile(path.join(run.results, 'public-list.json'), JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
  await writeFile(path.join(run.results, 'README.md'), text, { flag: 'wx' });
  completeRun(run);
  console.log(`Saved ${path.relative(root, run.results)}/public-list.json and README.md`);
}
