import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { initialState, mutate } from './shared/workloads.mjs';
import { completeRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

// Diagnostic only: build instrumented copies, never edit runtime or ranking data.
const root = fileURLToPath(new URL('../', import.meta.url));
const bench = path.join(root, 'benchmarks');
const run = runPaths(root, 'costs', process.argv[2] === '--worker' ? process.argv[4] : undefined);
const generated = run.generated;
const sourceFiles = ['src/runtime.ts', 'src/index.ts', 'src/list.ts', 'src/bridge.ts', 'src/json.ts',
  'package-lock.json', 'package.json', 'benchmarks/profile-node.mjs', 'benchmarks/shared/evidence.mjs',
  'benchmarks/shared/workloads.mjs', 'benchmarks/adapters/solid.mjs'];
const cases = [
  ...[100, 1000, 5000].map(n => ({ id: `one${n}`, label: `${n} 条改单项`, n, background: 0, operations: [{ type: 'one' }] })),
  { id: 'all1000', label: '1000 条改全部', n: 1000, background: 0, operations: [{ type: 'all' }] },
  { id: 'tab5000', label: '两份 5000 条，仅改标记', n: 5000, background: 5000, operations: [{ type: 'tab' }] },
  { id: 'held20-one1000', label: '1000 条改单项 × 20，暂扣回调', n: 1000, background: 0,
    hold: true, operations: Array.from({ length: 20 }, () => ({ type: 'one' })) },
];
const phaseNames = ['dependencySnapshot', 'validationClone', 'equalityJSON', 'mutation', 'hostJSON'];
const emptyMeter = () => ({ times: Object.fromEntries(phaseNames.map(k => [k, 0])),
  counts: Object.fromEntries(phaseNames.map(k => [k, 0])), bindingReadsDuringMutation: 0 });
const settle = () => new Promise(resolve => setImmediate(resolve));

async function worker(mode) {
  const measured = mode === 'instrumented';
  let meter = emptyMeter(); let applying = false; let definition;
  function step(phase, fn) {
    const start = performance.now();
    try { return fn(); } finally {
      meter.times[phase] += performance.now() - start;
      meter.counts[phase]++;
      if (phase === 'dependencySnapshot' && applying) meter.bindingReadsDuringMutation++;
    }
  }
  globalThis.__solidMiniPhase = step;
  globalThis.Page = value => { definition = value; };
  const require = createRequire(import.meta.url);
  const adapter = require(path.join(generated, `${mode}.cjs`));
  async function runCase(scenario) {
    adapter.registerPage();
    const callbacks = [];
    let calls = 0; let bytes = 0; let pending = 0; let peak = 0; let patches = [];
    const host = { ...definition, data: structuredClone(definition.data ?? {}),
      setData(patch, callback) {
        const encodeAndApply = () => {
          const json = JSON.stringify(patch);
          bytes += Buffer.byteLength(json, 'utf8');
          Object.assign(this.data, JSON.parse(json));
          patches.push(json);
        };
        if (measured) step('hostJSON', encodeAndApply); else encodeAndApply();
        calls++; pending++; peak = Math.max(peak, pending);
        const done = () => { pending--; callback?.(); };
        if (scenario.hold) callbacks.push(done); else queueMicrotask(done);
      },
    };
    async function release() {
      while (callbacks.length) { callbacks.shift()(); await settle(); }
      assert.equal(pending, 0);
    }
    host.onLoad?.({}); await settle(); await release();
    host.resetBenchmark(initialState(scenario.n, scenario.background)); await settle(); await release();
    const view = structuredClone(host.data);
    calls = bytes = pending = peak = 0; meter = emptyMeter(); patches = [];
    const start = performance.now();
    for (const operation of scenario.operations) {
      applying = true;
      try {
        if (measured) step('mutation', () => host.applyBenchmark(operation));
        else host.applyBenchmark(operation);
      } finally { applying = false; }
      await settle();
    }
    const beforeRelease = { calls, bytes, pending };
    if (scenario.hold) await release();
    const elapsedMs = performance.now() - start;
    assert.equal(pending, 0);
    const expected = initialState(scenario.n, scenario.background);
    for (const operation of scenario.operations) mutate(expected, operation);
    assert.deepEqual(host.data, expected, `${mode}/${scenario.id}`);
    for (const patch of patches) Object.assign(view, JSON.parse(patch));
    assert.deepEqual(view, expected, `${mode}/${scenario.id} independent view replay`);
    assert.equal(meter.bindingReadsDuringMutation, 0, 'Phase timings would overlap mutation');
    // The next fixture is mounted before resetting the shared meter. Freeze
    // this sample now so out-of-timing setup cannot alter recorded phases.
    const result = { id: scenario.id, elapsedMs, phases: structuredClone(meter), calls, bytes, peak, beforeRelease,
      finalDataVerified: true, finalViewVerified: true };
    host.onUnload?.(); await settle();
    return result;
  }
  const results = [];
  for (let round = -3; round < 5; round++) {
    const offset = (round + 3) % cases.length;
    for (const scenario of [...cases.slice(offset), ...cases.slice(0, offset)]) {
      const result = await runCase(scenario);
      if (round >= 0) results.push({ round, ...result });
    }
  }
  return { mode, results };
}

if (process.argv[2] === '--worker') {
  console.log(JSON.stringify(await worker(process.argv[3])));
} else {
  const hashes = await hashFiles(root, sourceFiles);
  await reserveRun(run);
  const runtimeFile = path.join(root, 'src/runtime.ts');
  const source = await readFile(runtimeFile, 'utf8');
  // Both sites must exist exactly once: the tracked read, and the frame fingerprint.
  const edits = [
    ['return { data: snapshot(trackDeep(read())) };', `const phase = (globalThis as any).__solidMiniPhase;
  const raw = phase('dependencySnapshot', () => trackDeep(read()));
  return { data: phase('validationClone', () => snapshot(raw)) };`],
    ['value.encoded ??= JSON.stringify(value.data);',
      `value.encoded ??= (globalThis as any).__solidMiniPhase('equalityJSON', () => JSON.stringify(value.data));`],
  ];
  let instrumentedSource = source;
  for (const [original, injected] of edits) {
    assert.equal(source.split(original).length, 2, 'Runtime changed; update diagnostic injection explicitly');
    instrumentedSource = instrumentedSource.replace(original, () => injected);
  }
  const config = { bundle: true, minify: true, platform: 'neutral', conditions: ['default'], target: 'es2020',
    define: { 'process.env.NODE_ENV': '"production"' }, format: 'cjs',
    entryPoints: [path.join(bench, 'adapters/solid.mjs')] };
  await build({ ...config, outfile: path.join(generated, 'control.cjs') });
  await build({ ...config, outfile: path.join(generated, 'instrumented.cjs'), plugins: [{
    name: 'diagnostic-phases', setup(api) {
      api.onLoad({ filter: /[/\\]src[/\\]runtime\.ts$/ }, () => ({
        contents: instrumentedSource, loader: 'ts', resolveDir: path.join(root, 'src'),
      }));
    },
  }] });
  const bundleFiles = ['control', 'instrumented'].map(f => path.relative(root, path.join(generated, `${f}.cjs`)));
  const bundleHashes = await hashFiles(root, bundleFiles);
  const workers = [];
  for (let processIndex = 0; processIndex < 3; processIndex++) {
    for (const mode of processIndex % 2 ? ['instrumented', 'control'] : ['control', 'instrumented']) {
      console.log(`Cost diagnostic: process ${processIndex + 1}/3, ${mode}`);
      const child = spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--worker', mode, run.id], {
        cwd: root, env: { ...process.env, NODE_ENV: 'production' }, encoding: 'utf8', timeout: 180000,
      });
      if (child.status !== 0) throw new Error(child.stderr || child.error?.message || child.stdout);
      workers.push({ processRun: processIndex, ...JSON.parse(child.stdout) });
    }
  }
  const quantile = (values, p) => [...values].sort((a, b) => a - b)[Math.round((values.length - 1) * p)];
  function unique(values, name) { const set = [...new Set(values)]; assert.equal(set.length, 1, name); return set[0]; }
  const summary = cases.map(scenario => {
    const rows = workers.flatMap(w => w.results.filter(r => r.id === scenario.id).map(r => ({ mode: w.mode, ...r })));
    const instrumented = rows.filter(r => r.mode === 'instrumented');
    const control = rows.filter(r => r.mode === 'control');
    assert.equal(instrumented.length, 15);
    assert.equal(control.length, 15);
    return { id: scenario.id, label: scenario.label, n: 15,
      control: { medianMs: quantile(control.map(r => r.elapsedMs), .5), p10Ms: quantile(control.map(r => r.elapsedMs), .1), p90Ms: quantile(control.map(r => r.elapsedMs), .9) },
      instrumented: { medianMs: quantile(instrumented.map(r => r.elapsedMs), .5),
        phaseMedianMs: Object.fromEntries(phaseNames.map(k => [k, quantile(instrumented.map(r => r.phases.times[k]), .5)])),
        counts: Object.fromEntries(phaseNames.map(k => [k, unique(instrumented.map(r => r.phases.counts[k]), `${scenario.id}/${k}`)])),
        bindingReadsDuringMutation: unique(instrumented.map(r => r.phases.bindingReadsDuringMutation), 'overlap') },
      calls: unique(rows.map(r => r.calls), `${scenario.id}/calls`), bytes: unique(rows.map(r => r.bytes), `${scenario.id}/bytes`),
      peak: unique(rows.map(r => r.peak), `${scenario.id}/peak`), finalDataVerified: rows.every(r => r.finalDataVerified),
      finalViewVerified: rows.every(r => r.finalViewVerified),
    };
  });
  const hash = value => createHash('sha256').update(value).digest('hex');
  assert.equal(hash(await readFile(runtimeFile)), hash(source), 'Diagnostic must not change runtime');
  await verifyHashes(root, hashes);
  await verifyHashes(root, bundleHashes);
  const result = { runId: run.id, bundleHashes, schemaVersion: 1, generatedAt: new Date().toISOString(), purpose: 'Cost diagnostic, not framework ranking or WeChat rendering',
    environment: { node: process.version, cpu: os.cpus()[0].model, platform: process.platform, architecture: process.arch },
    methodology: { processesPerMode: 3, warmupsPerProcess: 3, samplesPerProcess: 5, instrumentation: 'Three timers inside a diagnostic copy of readValue; timed mutations and native mock JSON; source unchanged',
      dependencySnapshot: 'Accessor + public deep(): deep witness tracking and Solid snapshot, not dependency tracking alone',
      validationClone: 'Strict recursive JSON validation, normalization and clone', equalityJSON: 'JSON.stringify fingerprint',
      hostJSON: 'Mock JSON.stringify, UTF-8 byte measurement, JSON.parse and Object.assign',
      timing: 'Mutate + common setImmediate; held case includes releasing callbacks; setup/reset/final assert outside timing',
      finalView: 'Replay only actual setData JSON into an independent initial view outside timing',
      limitations: 'Independent phase medians do not add to total median. Residual includes scheduler, bridge, timers and barriers; not GC-isolated. Control bundle has no phase timers. No outlier removal.' },
    hashes, summary, workers };
  let report = '# 更新成本分段诊断\n\n这是生产构建的 Node 成本定位，不是微信渲染数据，也不替代框架排名。每行每模式 3 个进程 × 5 次采样，预热 3 轮；全部保留。控制组没有分段计时，诊断组对运行时副本插桩，源码未修改。\n\n';
  report += '| 场景 | 控制总耗时 | 插桩总耗时 | 写入 | deep + Solid 快照 | 校验 + 复制 | 相等性 JSON | mock JSON | 字节 |\n|---|---:|---:|---:|---:|---:|---:|---:|---:|\n';
  for (const row of summary) {
    const p = row.instrumented.phaseMedianMs;
    report += `| ${row.label} | ${row.control.medianMs.toFixed(3)} | ${row.instrumented.medianMs.toFixed(3)} | ${p.mutation.toFixed(3)} | ${p.dependencySnapshot.toFixed(3)} | ${p.validationClone.toFixed(3)} | ${p.equalityJSON.toFixed(3)} | ${p.hostJSON.toFixed(3)} | ${row.bytes} |\n`;
  }
  report += '\n单位 ms。各阶段是分别取中位数，不能直接相加还原总中位数；未列部分含调度、桥接、计时开销、通用异步栅栏及 GC。`deep` 包括访问 accessor、遍历订阅和 Solid 自带快照。mock JSON 包括编码、UTF-8 计数、解码与赋值。\n\n';
  const held = summary.find(r => r.id.startsWith('held'));
  report += `暂扣回调时，${held.instrumented.counts.dependencySnapshot} 次 deep、${held.instrumented.counts.validationClone} 次校验/复制、${held.instrumented.counts.equalityJSON} 次相等性 JSON，最终 ${held.calls} 次 mock JSON / setData，最多 ${held.peak} 个在途。所有 ${workers.reduce((n, w) => n + w.results.length, 0)} 个采样均在计时后验证最终数据。\n\n`;
  report += `环境：${result.environment.cpu}，${process.version}，${process.platform}/${process.arch}。原始样本与源码哈希见 [costs.json](costs.json)。复跑：\`npm run benchmark:profile\`。\n`;
  await writeFile(path.join(run.results, 'costs.json'), JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
  await writeFile(path.join(run.results, 'README.md'), report, { flag: 'wx' });
  completeRun(run);
  console.log(`Saved ${path.relative(root, run.results)}/README.md`);
}
