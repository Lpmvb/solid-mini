// Independent production processes; window transitions stay inside measured time.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import os from 'node:os';
import { build } from 'esbuild';
import { coupons } from './shared/workloads.mjs';
import { applyWindowPatch, checkWindowView } from './shared/window-view.mjs';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const workerMode = process.argv[2] === '--worker';
const run = runPaths(root, 'window-list', workerMode ? process.argv[4] : undefined);
const arms = ['create-list', 'bind-list', 'column-list', 'window-list'];
const sizes = [100, 1000, 5000], size = 30;
const bundle = path.join(run.generated, 'comparison.cjs');
const settle = () => new Promise(resolve => setImmediate(resolve));
const sha = text => createHash('sha256').update(text).digest('hex');
const quantile = (values, p) => [...values].sort((a, b) => a - b)[Math.round((values.length - 1) * p)];
const unique = values => { assert.equal(new Set(values).size, 1); return values[0]; };
const files = ['src/index.ts', 'src/list.ts', 'src/runtime.ts', 'src/bridge.ts', 'src/json.ts',
  'package.json', 'package-lock.json', 'benchmarks/run-window-list.mjs',
  'benchmarks/adapters/window-comparison.mjs', 'benchmarks/experimental/window-list.mjs',
  'benchmarks/experimental/column-list.mjs', 'benchmarks/shared/text-bytes.mjs',
  'benchmarks/shared/window-view.mjs', 'benchmarks/shared/column-view.mjs',
  'benchmarks/shared/workloads.mjs', 'benchmarks/shared/evidence.mjs',
  'benchmarks/tests/window-comparison.test.mjs', 'benchmarks/tests/window-list.test.mjs',
  'benchmarks/tests/column-list.test.mjs'];

async function worker(arm) {
  assert(arms.includes(arm));
  assert.equal(typeof global.gc, 'function', 'Worker requires --expose-gc');
  const { createWindowComparison } = createRequire(import.meta.url)(bundle);
  let cleanups = 0;
  function transport(record = true) {
    const trace = { calls: 0, bytes: 0, peak: 0, pending: 0, callbackAt: 0, patches: [] };
    const host = { data: {}, setData(patch, callback) {
      const json = JSON.stringify(patch);
      trace.calls++; trace.bytes += Buffer.byteLength(json);
      if (record) trace.patches.push(json);
      applyWindowPatch(this.data, JSON.parse(json));
      trace.pending++; trace.peak = Math.max(trace.peak, trace.pending);
      queueMicrotask(() => { trace.pending--; callback?.(); trace.callbackAt = performance.now(); });
    } };
    const reset = () => {
      assert.equal(trace.pending, 0);
      Object.assign(trace, { calls: 0, bytes: 0, peak: 0, callbackAt: 0, patches: [] });
    };
    return { host, trace, reset };
  }
  async function sequence(n) {
    const seed = coupons(n), expected = structuredClone(seed);
    const { host, trace, reset } = transport();
    let requestedStart = 0, visible = true;
    const replay = {};
    let controller;
    const results = [];
    async function measure(id, act) {
      reset();
      const started = performance.now();
      act();
      const synchronousMs = performance.now() - started;
      // Include the same settle boundary for operations that deliberately submit
      // nothing; callback duration is null instead of a made-up zero.
      await settle();
      const settledMs = performance.now() - started;
      assert.equal(trace.pending, 0);
      assert(trace.peak <= 1);
      const callbackMs = trace.calls ? trace.callbackAt - started : null;
      if (trace.calls) assert(callbackMs > 0);
      for (const json of trace.patches) applyWindowPatch(replay, JSON.parse(json));
      const view = checkWindowView(host.data, arm, expected, requestedStart, visible, size);
      checkWindowView(replay, arm, expected, requestedStart, visible, size);
      assert.deepEqual(controller.rows(), expected, `${arm}/${n}/${id}/model`);
      if (arm === 'window-list' && ['offscreen-one', 'hidden-update'].includes(id)) assert.equal(trace.calls, 0);
      if (id === 'install') assert.equal(trace.calls, 1);
      results.push({ id, synchronousMs, settledMs, callbackMs, calls: trace.calls,
        bytes: trace.bytes, peak: trace.peak, ...view, boundRows: controller.stats().boundRows,
        patchHashes: trace.patches.map(sha), modelVerified: true, hostVerified: true, replayVerified: true });
    }
    await measure('install', () => {
      controller = createWindowComparison(arm, host, seed, size, () => { cleanups++; });
    });
    await measure('visible-one', () => {
      expected[0].amount++; controller.update(expected[0].id, { amount: expected[0].amount });
    });
    await measure('offscreen-one', () => {
      expected[n - 1].amount++; controller.update(expected[n - 1].id, { amount: expected[n - 1].amount });
    });
    await measure('scroll-adjacent', () => { requestedStart = 1; controller.setWindow(1); });
    await measure('jump-end', () => { requestedStart = n - size; controller.setWindow(requestedStart); });
    await measure('rapid-scroll', () => {
      for (let i = 0; i < 10; i++) controller.setWindow(Math.floor((n - size) * i / 10));
      requestedStart = Math.floor((n - size) * 9 / 10);
    });
    await measure('hide', () => { visible = false; controller.setVisible(false); });
    await measure('hidden-update', () => {
      expected[0].amount++; controller.update(expected[0].id, { amount: expected[0].amount });
    });
    await measure('hidden-range', () => { requestedStart = 0; controller.setWindow(0); });
    await measure('show', () => { visible = true; controller.setVisible(true); });
    await measure('move-to-first', () => {
      const last = expected.pop();
      expected.unshift(last); controller.move(last.id, 0);
    });
    await measure('event-key-update', () => {
      const row = expected[0];
      row.amount = row.amount >= 20 ? 19 : 20;
      controller.update(row.id, { amount: row.amount });
    });
    await measure('remove-first', () => { controller.remove(expected.shift().id); });
    await measure('append', () => {
      const additions = coupons(10, false, n + 100);
      expected.push(...additions); controller.append(...additions);
    });
    await measure('clear', () => { expected.length = 0; controller.clear(); });
    controller.dispose(); controller.dispose();
    await settle();
    reset();
    controller.update(1, { amount: -1 });
    controller.setWindow(0); controller.setVisible(true);
    await settle();
    assert.equal(trace.calls, 0, 'Retained methods must stay inert after disposal');
    return { n, results };
  }
  async function gcHeap() {
    for (let i = 0; i < 3; i++) { await settle(); global.gc(); }
    await settle();
    return process.memoryUsage().heapUsed;
  }
  async function mount(n) {
    const { host, trace } = transport(false);
    const controller = createWindowComparison(arm, host, coupons(n), size, () => { cleanups++; });
    await settle();
    assert.equal(trace.pending, 0); assert.equal(trace.calls, 1);
    checkWindowView(host.data, arm, coupons(n), 0, true, size);
    return { host, controller };
  }
  const timings = [];
  for (let round = -3; round < 5; round++) {
    const offset = (round + 3) % sizes.length;
    for (const n of [...sizes.slice(offset), ...sizes.slice(0, offset)]) {
      const sample = await sequence(n);
      if (round >= 0) timings.push({ round, ...sample });
    }
  }
  const heaps = [];
  for (const n of sizes) {
    const baseline = await gcHeap();
    let frame = await mount(n);
    const mounted = await gcHeap();
    frame.controller.dispose(); frame = null;
    const released = await gcHeap();
    const hosts = [], models = [], afterCycles = [];
    const beforeCleanups = cleanups;
    for (let block = 0; block < 3; block++) {
      for (let i = 0; i < 10; i++) {
        let live = await mount(n);
        hosts.push(new WeakRef(live.host)); models.push(new WeakRef(live.controller));
        live.controller.dispose(); live.controller.dispose(); live = null;
        await settle();
      }
      afterCycles.push(await gcHeap());
    }
    const collectedHosts = hosts.filter(ref => ref.deref() === undefined).length;
    const collectedControllers = models.filter(ref => ref.deref() === undefined).length;
    assert.equal(cleanups - beforeCleanups, 30);
    assert.equal(collectedHosts, 30); assert.equal(collectedControllers, 30);
    heaps.push({ n, baseline, mounted, released, mountedDelta: mounted - baseline,
      releasedDelta: released - baseline, afterCycles, cycles: 30, cleanups: 30,
      collectedHosts, collectedControllers });
  }
  return { arm, timings, heaps };
}

function childWorker(arm) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--expose-gc', fileURLToPath(import.meta.url), '--worker', arm, run.id],
      { cwd: root, env: { ...process.env, NODE_ENV: 'production' }, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = '';
    const timer = setTimeout(() => child.kill('SIGTERM'), 300000);
    child.stdout.on('data', bytes => { stdout += bytes; });
    child.stderr.on('data', bytes => { stderr += bytes; });
    child.on('error', error => { clearTimeout(timer); reject(error); });
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      if (code !== 0) reject(new Error(stderr || `Worker ${arm}: code ${code}, signal ${signal}`));
      else { try { resolve(JSON.parse(stdout)); } catch (error) { reject(error); } }
    });
  });
}

async function main() {
  await reserveRun(run);
  try {
    const hashes = await hashFiles(root, files);
    await build({ bundle: true, minify: true, platform: 'neutral', conditions: ['default'], target: 'es2020',
      define: { 'process.env.NODE_ENV': '"production"' }, format: 'cjs',
      entryPoints: [path.join(root, 'benchmarks/adapters/window-comparison.mjs')], outfile: bundle });
    const generatedBundleHashes = await hashFiles(root, [path.relative(root, bundle)]);
    const workers = [];
    for (let processRun = 0; processRun < 3; processRun++) {
      for (const arm of processRun % 2 ? [...arms].reverse() : arms) {
        console.log(`Window ${processRun + 1}/3: ${arm}`);
        workers.push({ processRun, ...await childWorker(arm) });
      }
    }
    const ids = workers[0].timings[0].results.map(s => s.id);
    const summary = sizes.flatMap(n => ids.map(id => ({ n, id,
      arms: Object.fromEntries(arms.map(arm => {
        const samples = workers.filter(w => w.arm === arm).flatMap(w => w.timings)
          .filter(s => s.n === n).flatMap(s => s.results).filter(s => s.id === id);
        assert.equal(samples.length, 15);
        const callbacks = samples.filter(s => s.callbackMs !== null);
        assert([0, 15].includes(callbacks.length));
        return [arm, { samples: 15, medianMs: quantile(samples.map(s => s.settledMs), .5),
          p10Ms: quantile(samples.map(s => s.settledMs), .1), p90Ms: quantile(samples.map(s => s.settledMs), .9),
          synchronousMs: quantile(samples.map(s => s.synchronousMs), .5),
          callbackMs: callbacks.length ? quantile(callbacks.map(s => s.callbackMs), .5) : null,
          ...Object.fromEntries(['calls', 'bytes', 'peak', 'projectedRows', 'visibleRows', 'retainedViewBytes', 'boundRows']
            .map(key => [key, unique(samples.map(s => s[key]))])) }];
      })),
    })));
    const heaps = sizes.flatMap(n => arms.map(arm => {
      const group = workers.filter(w => w.arm === arm).flatMap(w => w.heaps).filter(h => h.n === n);
      assert.equal(group.length, 3);
      return { n, arm, mountedDelta: quantile(group.map(h => h.mountedDelta), .5),
        releasedDelta: quantile(group.map(h => h.releasedDelta), .5),
        afterCyclesDelta: [0, 1, 2].map(i => quantile(group.map(h => h.afterCycles[i] - h.baseline), .5)),
        cycles: 90, collectedHosts: group.reduce((sum, h) => sum + h.collectedHosts, 0),
        collectedControllers: group.reduce((sum, h) => sum + h.collectedControllers, 0) };
    }));
    await verifyHashes(root, { ...hashes, ...generatedBundleHashes });
    const artifact = path.join(run.results, 'comparison.cjs');
    await writeFile(artifact, await readFile(bundle), { flag: 'wx' });
    const bundleHashes = await hashFiles(root, [path.relative(root, artifact)]);
    const result = { schemaVersion: 1, runId: run.id, generatedAt: new Date().toISOString(), hashes,
      bundleHashes, generatedBundleHashes, workers, summary, heaps,
      environment: { node: process.version, cpu: os.cpus()[0].model, platform: process.platform, arch: process.arch },
      layer: 'Production Node; actual JSON transport and asynchronous callback mock, explicit V8 GC; no WXML',
      methodology: { independentProcessesPerArm: 3, warmupRounds: 3, measuredRounds: 5, windowSize: size,
        timing: 'Fixture creation outside installation; each operation through a common setImmediate boundary, callback timing separately. Show includes rebuilding subscriptions. Rapid scroll contains 10 synchronous range requests.',
        semantics: 'Controls bind all rows while scrolling/hidden. Window arm retains full business model and binds only visible rows. All arms accept identical explicit key writes, viewport and structure operations.',
        boundaries: 'Rows projected to JSON are not measured WXML nodes. Event-key-update is a model operation, not real input. HeapUsed is not device RSS. No automatic thresholds or public API changes.',
        verification: 'Every step compares full model, mock host and independent JSON patch replay against a separately mutated fixture, including viewport metadata. No-result operations have null callback time.',
        heap: 'Three GC/turn pairs, without recorded patch strings. Heap includes complete model plus bridge, subscriptions and mock view. Signed deltas retained. 30 mount/dispose cycles per process per size, cleanup once and WeakRefs for host/controller.',
        noOutlierRemoval: true } };
    await writeFile(path.join(run.results, 'window-list.json'), JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
    const rows = summary.map(s => `| ${s.n}/${s.id} | ${arms.map(arm => {
      const v = s.arms[arm];
      return `${v.medianMs.toFixed(3)} / ${v.bytes} / ${v.calls}`;
    }).join(' | ')} |`);
    const heapRows = heaps.map(h => `| ${h.n}/${h.arm} | ${h.mountedDelta} | ${h.releasedDelta} | ${h.afterCyclesDelta.join(' / ')} | ${h.collectedHosts}/${h.cycles} | ${h.collectedControllers}/${h.cycles} |`);
    const installRows = summary.filter(s => s.id === 'install').map(s =>
      `| ${s.n} | ${arms.map(arm => {
        const v = s.arms[arm]; return `${v.projectedRows} / ${v.boundRows} / ${v.retainedViewBytes}`;
      }).join(' | ')} |`);
    await writeFile(path.join(run.results, 'README.md'), `# 可见窗口的 Node 对照

运行 ${run.id}，${result.environment.cpu} / ${process.version}。四组 × 100/1000/5000 行，窗口 30 行；每格 15 样本，三个独立进程，各预热三轮、采样五轮，组/表长顺序轮转。安装计时前生成相同七字段夹具。公开逐行、公开整表与列 sparse 三组始终绑定完整列表，隐藏时仍维护完整视图；窗口原型只绑定可见行，隐藏时 detach，但保留全部业务数据。

每格为操作到统一排空栅栏的中位数 ms / 提交 UTF-8 B / 调用数。没有提交时 callback 耗时为 null，排空耗时仍报告；同步时间、callback 中位数、p10/p90 与原始样本见 [window-list.json](window-list.json)。滚动、跳转、十次同步快速切窗以及恢复显示时创建订阅的成本都在计时内。事件 key 项是重排后的显式模型写入，不能当成真实点击。

| 行数/步骤 | createList | bindList | 列 sparse | 30 行窗口 |
| --- | ---: | ---: | ---: | ---: |
${rows.join('\n')}

初始 JSON 投影行数 / 绑定行数 / 宿主常驻 JSON B（逻辑视图规模，尚未查询真实 WXML 节点）：

| 总行数 | createList | bindList | 列 sparse | 30 行窗口 |
| --- | ---: | ---: | ---: | ---: |
${installRows.join('\n')}

三次 GC/事件轮次后的 heapUsed 中位增量 B，包含完整业务模型、桥接、订阅与 mock 宿主数据；观察堆时不保留补丁字符串：

| 行数/模式 | 挂载后 | 单次释放后 | 10/20/30 次挂卸后 | 可回收宿主 | 可回收控制句柄 |
| --- | ---: | ---: | ---: | ---: | ---: |
${heapRows.join('\n')}

每进程每格 30 次挂卸，重复 dispose 不重复 cleanup；所有宿主和控制句柄 WeakRef 都可回收。每个正式/预热步骤均验证完整业务模型、mock host 与独立 JSON 补丁重放，窗口范围和可见语义以独立夹具为准。全部 ${sizes.length * ids.length * arms.length * 15} 个正式步骤通过，输入与实际 bundle 前后哈希相同，本目录保留生产产物。

这些原型改变视图数据与显示契约；不构成等功能安装排名。窗口化保留完整业务模型，不能宣称常驻内存只随窗口大小增长。Node 不包含跨线程、布局、真实滚动或设备内存；JSON 行数不等于真实首屏节点数。真实 WXML 节点、滚动/切换 callback、设备触控与真机仍另项验收。复跑：npm run benchmark:window。
`, { flag: 'wx' });
    completeRun(run);
    console.log(`Saved ${path.relative(root, run.results)}`);
  } catch (error) { failRun(run, error); throw error; }
}

if (workerMode) console.log(JSON.stringify(await worker(process.argv[3])));
else await main();
