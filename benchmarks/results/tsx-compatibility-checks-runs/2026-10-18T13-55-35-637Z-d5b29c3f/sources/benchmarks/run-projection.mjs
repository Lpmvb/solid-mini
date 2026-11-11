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
import { completeRun, hashDrift, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const bench = path.join(root, 'benchmarks');
const run = runPaths(root, 'projection', process.argv[2] === '--worker' ? process.argv[4] : undefined);
const generated = run.generated;
const frameworks = ['native', 'vue', 'solid', 'solid-projection', 'solid-partitioned', 'solid-columns', 'native-columns', 'native-path', 'native-path-batched'];
const sourceFiles = ['src/runtime.ts', 'src/index.ts', 'src/bridge.ts', 'src/json.ts', 'src/list.ts',
  'package.json', 'package-lock.json', 'benchmarks/run-projection.mjs', 'benchmarks/shared/evidence.mjs',
  'benchmarks/experimental/record-projection.mjs', 'benchmarks/shared/workloads.mjs',
  ...frameworks.map(f => `benchmarks/adapters/${f}.mjs`)];
const cases = [
  ...[100, 1000, 5000].map(n => ({ id: `one${n}`, label: `${n} 条改单项`, n, background: 0, operations: [{ type: 'one' }], path: true })),
  { id: 'all1000', label: '1000 条改全部', n: 1000, background: 0, operations: [{ type: 'all' }] },
  { id: 'tab5000', label: '两份 5000 条，仅改标记', n: 5000, background: 5000, operations: [{ type: 'tab' }] },
  { id: 'burst20-one1000', label: '1000 条改单项 × 20，同一轮更新', n: 1000, background: 0, burst: true, path: true,
    operations: Array.from({ length: 20 }, () => ({ type: 'one' })) },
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
    const path = /^(listData|listData2)\[(0|[1-9]\d*)\]\.(id|type|city|limit|amount|valid|date)$/.exec(key);
    if (path) {
      assert(data[path[1]][Number(path[2])], 'Path must resolve to an existing item');
      data[path[1]][Number(path[2])][path[3]] = value;
    } else {
      assert(['listData', 'listData2', 'show2', 'listDataMeta', 'listDataAmounts', 'listData2Meta', 'listData2Amounts'].includes(key), `Unexpected patch: ${key}`);
      data[key] = value;
    }
  }
}

function canonical(data) {
  if (!Object.hasOwn(data, 'listDataMeta')) return data;
  const rows = (meta, amounts) => meta.map((row, i) => ({ ...row, amount: amounts[i] }));
  return { listData: rows(data.listDataMeta, data.listDataAmounts),
    listData2: rows(data.listData2Meta, data.listData2Amounts), show2: data.show2 };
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
    const fixture = initialState(scenario.n, scenario.background);
    const setupStart = performance.now();
    host.resetBenchmark(fixture); await settle(); await release();
    const fixtureSetupMs = performance.now() - setupStart;
    // A separate view replay prevents native writes to this.data from masking
    // omitted or incorrect setData patches. Setup and replay are outside timing.
    const view = structuredClone(host.data);
    calls = bytes = pending = peak = 0; patches = [];
    const beforeStats = host.projectionStats?.();
    const start = performance.now();
    for (const operation of scenario.operations) { host.applyBenchmark(operation); if (!scenario.burst) await settle(); }
    if (scenario.burst) await settle();
    const beforeRelease = { calls, bytes, pending, peak };
    if (scenario.hold) await release();
    const elapsedMs = performance.now() - start;
    assert.equal(pending, 0);
    const expected = initialState(scenario.n, scenario.background);
    for (const operation of scenario.operations) mutate(expected, operation);
    assert.deepEqual(canonical(host.data), expected, `${framework}/${scenario.id} host`);
    for (const json of patches) applyPatch(view, JSON.parse(json));
    assert.deepEqual(canonical(view), expected, `${framework}/${scenario.id} view replay`);
    const afterStats = host.projectionStats?.();
    const projectionWork = afterStats && Object.fromEntries(Object.entries(afterStats).map(([key,value]) => [key, key === 'initialRecords' ? value : value - beforeStats[key]]));
    const result = { id: scenario.id, elapsedMs, fixtureSetupMs, projectionWork, calls, bytes, peak, beforeRelease, finalHostVerified: true, finalViewVerified: true };
    host.onUnload?.(); await settle();
    return result;
  }
  const selected = cases.filter(c => !framework.startsWith('native-path') || c.path);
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
  // Capture inputs before compilation and refuse a result if any input or
  // measured artifact changed during the run.
  const hashes = await hashFiles(root, sourceFiles);
  const baselines = [];
  for (const file of ['benchmarks/results/node.json', 'benchmarks/results/projection.json']) {
    const baselineHashes = await hashFiles(root, [file]);
    const previous = JSON.parse(await readFile(path.join(root, file)));
    const current = await hashFiles(root, Object.keys(previous.hashes));
    const drift = hashDrift(previous.hashes, current);
    baselines.push({ file, sha256: baselineHashes[file], generatedAt: previous.generatedAt, drift });
    console.log(`Archived baseline ${file}: ${drift.length} changed inputs; this run records current inputs separately.`);
  }
  await reserveRun(run);
  const banner = 'var queueMicrotask = typeof queueMicrotask === "function" ? queueMicrotask : function(fn) { Promise.resolve().then(fn); };';
  for (const framework of frameworks) {
    await build({ bundle: true, minify: true, platform: 'neutral', conditions: ['default'], target: 'es2020',
      define: { 'process.env.NODE_ENV': '"production"' }, format: 'cjs', banner: { js: banner },
      entryPoints: [path.join(bench, `adapters/${framework}.mjs`)], outfile: path.join(generated, `${framework}.cjs`) });
  }
  const bundleFiles = frameworks.map(f => path.relative(root, path.join(generated, `${f}.cjs`)));
  const bundleHashes = await hashFiles(root, bundleFiles);
  const processOrder = [frameworks, [...frameworks.slice(2), ...frameworks.slice(0,2)], [...frameworks.slice(4), ...frameworks.slice(0,4)]];
  const workers = [];
  for (let processIndex = 0; processIndex < processOrder.length; processIndex++) {
    for (const framework of processOrder[processIndex]) {
      console.log(`Projection experiment: process ${processIndex + 1}/3, ${framework}`);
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
    for (const framework of frameworks.filter(f => !f.startsWith('native-path') || scenario.path)) {
      const samples = workers.filter(w => w.framework === framework).flatMap(w => w.results).filter(r => r.id === scenario.id);
      assert.equal(samples.length, 15, `${scenario.id}/${framework} samples`);
      assert(samples.every(r => r.finalHostVerified && r.finalViewVerified));
      result.frameworks[framework] = { n: samples.length,
        medianMs: quantile(samples.map(r => r.elapsedMs), .5), p10Ms: quantile(samples.map(r => r.elapsedMs), .1), p90Ms: quantile(samples.map(r => r.elapsedMs), .9),
        calls: unique(samples.map(r => r.calls), `${scenario.id}/${framework}/calls`),
        bytes: unique(samples.map(r => r.bytes), `${scenario.id}/${framework}/bytes`),
        peak: unique(samples.map(r => r.peak), `${scenario.id}/${framework}/peak`),
        fixtureSetupMedianMs: quantile(samples.map(r => r.fixtureSetupMs), .5),
        ...(['solid-projection','solid-partitioned'].includes(framework) ? { projectionWork: Object.fromEntries(Object.keys(samples[0].projectionWork).map(key =>
          [key, unique(samples.map(r => r.projectionWork[key]), `${scenario.id}/projection/${key}`)])) } : {}),
        finalHostVerified: true, finalViewVerified: true };
    }
    const { native, vue, solid } = result.frameworks;
    if (!scenario.hold && !scenario.burst) {
      assert.equal(vue.calls, native.calls); assert.equal(solid.calls, native.calls);
      assert.equal(vue.bytes, native.bytes); assert.equal(solid.bytes, native.bytes);
      result.vueToSolidMs = vue.medianMs / solid.medianMs;
      result.solidToNativeMs = solid.medianMs / native.medianMs;
    } else if (scenario.hold) {
      assert.equal(solid.calls, 2); assert.equal(solid.peak, 1);
      assert.equal(result.frameworks['solid-projection'].calls, 2); assert.equal(result.frameworks['solid-projection'].peak, 1);
      assert.equal(result.frameworks['solid-partitioned'].calls, 2); assert.equal(result.frameworks['solid-partitioned'].peak, 1);
      assert.equal(result.frameworks['solid-columns'].calls, 2); assert.equal(result.frameworks['solid-columns'].peak, 1);
      assert.equal(result.frameworks['native-path-batched'].calls, 2); assert.equal(result.frameworks['native-path-batched'].peak, 1);
      for (const f of ['native', 'vue', 'native-path','native-columns']) {
        assert.equal(result.frameworks[f].calls, 20); assert.equal(result.frameworks[f].peak, 20);
      }
    } else {
      assert.equal(native.calls, 20); assert.equal(result.frameworks['native-path'].calls, 20);
      assert.equal(result.frameworks['native-columns'].calls, 20);
      for (const f of ['vue','solid','solid-projection','solid-partitioned','solid-columns','native-path-batched']) assert.equal(result.frameworks[f].calls,1);
    }
    if (!scenario.hold && !scenario.burst) {
      assert.equal(result.frameworks['solid-columns'].calls,result.frameworks['native-columns'].calls);
      assert.equal(result.frameworks['solid-columns'].bytes,result.frameworks['native-columns'].bytes);
    }
    if (scenario.id.startsWith('one') || scenario.burst) {
      const path = result.frameworks['native-path-batched'];
      for (const f of ['solid-projection','solid-partitioned']) {
        assert.equal(result.frameworks[f].projectionWork.recordComputes,1);
        assert.equal(result.frameworks[f].projectionWork.leafReads,7);
        assert.equal(result.frameworks[f].bytes,path.bytes);
        assert.equal(result.frameworks[f].calls,path.calls);
      }
    }
    return result;
  });
  assert.deepEqual(await hashFiles(root, sourceFiles), hashes, 'Inputs unchanged from before build through measurement');
  assert.deepEqual(await hashFiles(root, bundleFiles), bundleHashes, 'Measured bundles unchanged');
  await verifyHashes(root, Object.fromEntries(baselines.map(baseline => [baseline.file, baseline.sha256])));
  const version = async name => JSON.parse(await readFile(path.join(root, 'node_modules', name, 'package.json'))).version;
  const result = { schemaVersion: 1, generatedAt: new Date().toISOString(), layer: 'Node logic + standardized JSON mock; no WeChat renderer',
    runId: run.id, baselines,
    environment: { node: process.version, cpu: os.cpus()[0].model, platform: process.platform, architecture: process.arch, os: os.release() },
    versions: { signals: await version('@solidjs/signals'), vueMini: await version('@vue-mini/core'), vueReactivity: await version('@vue/reactivity'), esbuild: await version('esbuild') },
    methodology: { independentProcessesPerFramework: 3, warmupRoundsPerProcess: 3, samplesPerProcess: 5,
      processOrder, completion: 'Common setImmediate barrier after each operation; setup/reset and host/view deepEqual outside timing',
      payload: 'Actual UTF-8 setData JSON bytes; stringify/parse and patch application inside timing',
      finalView: 'Replay only captured setData JSON into an independent initial view outside timing',
      nativePath: 'Explicit listData[0].amount patch, only one-item cases; no generic diff',
      nativePathBatched: 'Same known path, microtask batching and max one in-flight; stronger native baseline',
      solidProjection: 'Experimental fixed-size lists, seven declared primitive fields per record, row-level effects; page store, no structural updates',
      solidPartitioned: 'Same seven-field projection with one independent Solid store per row and explicit row setters',
      columns: 'Alternative view contract: static metadata and amounts arrays; reconstruct all original fields for host/view verification; Node model only, not WeChat template verification',
      fixtureSetup: 'Initial fixture installation including subscriptions, JSON mock and common barrier; not complete app startup',
      heldCallbacks: 'Counts, bytes, peak and correctness only; elapsed samples recorded for diagnostics, excluded from speed ranking',
      provenance: 'Source hashes captured before build and checked after measurement; measured bundle hashes also checked; archived node/projection baselines recorded as drift, never asserted equal',
      noOutlierRemoval: true, inheritsArchivedRanking: false }, hashes, bundleHashes, summary, workers };
  let report = '# 显式字段投影实验\n\n这是独立实验原型，不是公开运行时的新排名。生产构建，每格为 15 个样本的中位数 ms，来自 3 个独立进程，各预热 3 轮、采样 5 轮；顺序轮转，保留全部样本。Node 逻辑层与 JSON 模拟桥接，没有微信渲染数据。\n\n';
  report += '| 场景 | Native 整字段 | Vue Mini | 当前 Solid | 整页 store 投影 | 独立行 store 投影 | Solid 数值列 | Native 数值列 | Native 路径 | Native 路径 + 合并 |\n|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|\n';
  for (const row of summary.filter(r => !r.heldCallbacks)) {
    const f = row.frameworks;
    report += `| ${row.label} | ${frameworks.map(k => f[k] ? f[k].medianMs.toFixed(3) : '—').join(' | ')} |\n`;
  }
  report += '\n两个投影原型明确声明所有七个券字段，每行一个 effect，只校验/读取变化行的字段并比较原始 JSON 标量。没有深层遍历或相等性 JSON。它们先安装完整初始视图，并在其原生回调后建立订阅；一个使用整页 store，另一个将行拆成独立 store。数值列组将不变元数据与金额数组分开，改变视图数据契约；使用普通 signal 数组和当前桥接层。已按列重建所有原始字段验证模型一致，未验证对应微信模板。原型仅支持固定列表的字段修改和标记，不支持追加、删除、重排、嵌套字段或任意 accessor。不能据此宣称完整框架全面领先。\n\n';
  report += '| 场景 | 投影重算行数（两个原型） | 投影字段读取数 | 投影字节 | 投影调用数 | Solid 数值列字节 |\n|---|---:|---:|---:|---:|---:|\n';
  for (const row of summary) {
    const f = row.frameworks['solid-projection'];
    const partitioned = row.frameworks['solid-partitioned'];
    assert.deepEqual(f.projectionWork,partitioned.projectionWork);
    assert.equal(f.bytes,partitioned.bytes); assert.equal(f.calls,partitioned.calls);
    report += `| ${row.label} | ${f.projectionWork.recordComputes} | ${f.projectionWork.leafReads} | ${f.bytes} | ${f.calls} | ${row.frameworks['solid-columns'].bytes} |\n`;
  }
  report += '| 单项修改 | 三方整列表字节（每次） | 原生路径字节（每次） |\n|---|---:|---:|\n';
  for (const row of summary.filter(r => r.id.startsWith('one'))) report += `| ${row.label} | ${row.frameworks.native.bytes} | ${row.frameworks['native-path'].bytes} |\n`;
  report += '\n## 安装初始数据与订阅的成本\n\n这部分不在上面的更新计时内；包含初始数据安装、框架订阅、JSON mock 与通用栅栏，不等于应用冷启动。每格为中位数 ms。\n\n';
  report += '| 单项场景 | Native 整字段 | Vue Mini | 当前 Solid | 整页 store 投影 | 独立行 store 投影 | Solid 数值列 | Native 数值列 |\n|---|---:|---:|---:|---:|---:|---:|---:|\n';
  for (const row of summary.filter(r => r.id.startsWith('one'))) report += `| ${row.label} | ${frameworks.filter(k => !k.startsWith('native-path')).map(k => row.frameworks[k].fixtureSetupMedianMs.toFixed(3)).join(' | ')} |\n`;
  report += '\n## 暂扣回调的 20 次修改（1000 条）\n\n不按人为延迟回调的时间排名。\n\n| 实现 | 最终 setData 次数 | 总字节 | 最多在途 | 最终 host / 独立 view 校验 |\n|---|---:|---:|---:|---|\n';
  const held = summary.find(r => r.heldCallbacks);
  for (const framework of frameworks) {
    const f = held.frameworks[framework];
    report += `| ${framework} | ${f.calls} | ${f.bytes} | ${f.peak} | 通过 / 通过 |\n`;
  }
  const count = workers.reduce((n, w) => n + w.results.length, 0);
  report += `\n所有 ${count} 个采样的最终 host 状态及仅重放 setData 的独立 view 状态校验通过。构建前记录当前源码哈希，测量后核验源码与产物均未改变。旧报告保持原样；本次复测不继承旧排名。\n\n`;
  report += '归档对照的输入漂移（详情及前后哈希见 JSON 的 `baselines`）：\n\n';
  for (const baseline of baselines) report += `- ${baseline.file}：${baseline.drift.map(item => item.file).join('、') || '无漂移'}。\n`;
  report += `环境：${result.environment.cpu} / ${process.version} / ${process.platform}-${process.arch}。版本：Solid core ${result.versions.signals}；Vue Mini ${result.versions.vueMini} / Vue reactivity ${result.versions.vueReactivity}。\n\n`;
  report += '同轮突发以响应式稳定后的最终状态为完成标准，Native 逐次提交的版本保留更多中间状态；加入 Native 路径 + 合并组明确这一策略差异。亚毫秒差距受调度、GC、栅栏开销影响，不能作普遍排名。p10/p90、原始样本和源码哈希见 [projection.json](projection.json)。复跑：`npm run benchmark:projection`。\n';
  await writeFile(path.join(run.results, 'projection.json'), JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
  await writeFile(path.join(run.results, 'README.md'), report, { flag: 'wx' });
  completeRun(run);
  console.log(`Saved ${path.relative(root, run.results)}/README.md and projection.json`);
}
