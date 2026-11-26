import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import os from 'node:os';
import { gzipSync } from 'node:zlib';
import { scenarios } from './shared/workloads.mjs';
import { buildNodeBundles } from './build.mjs';
import { completeRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';
const root = fileURLToPath(new URL('../', import.meta.url));
const bench = path.join(root, 'benchmarks');
const run = runPaths(root, 'node');
if (process.env.BENCH_RESULTS_DIR) run.results = path.resolve(bench, process.env.BENCH_RESULTS_DIR, run.id);
const resultsDir = run.results;
const sourceFiles = ['src/runtime.ts', 'src/index.ts', 'src/list.ts', 'src/bridge.ts', 'src/json.ts',
  'package.json', 'package-lock.json', 'benchmarks/build.mjs', 'benchmarks/run-node.mjs',
  'benchmarks/shared/workloads.mjs', 'benchmarks/shared/evidence.mjs', 'benchmarks/node-worker.mjs',
  ...['solid', 'vue', 'native'].map(f => `benchmarks/adapters/${f}.mjs`)];
const hashes = await hashFiles(root, sourceFiles);
await reserveRun(run);
await buildNodeBundles(run.generated);
const bundleFiles = [...['solid', 'vue', 'native'].map(f => `node/${f}.cjs`), ...['solid', 'vue'].map(f => `size/${f}.cjs`)]
  .map(f => path.relative(root, path.join(run.generated, f)));
const bundleHashes = await hashFiles(root, bundleFiles);
const frameworkOrder = [['native', 'solid', 'vue'], ['vue', 'native', 'solid'], ['solid', 'vue', 'native']];
const workers = [];
for (let processIndex = 0; processIndex < frameworkOrder.length; processIndex++) {
  for (const framework of frameworkOrder[processIndex]) {
    console.log(`Node production benchmark: process ${processIndex + 1}/3, ${framework}`);
    const child = spawnSync(process.execPath, [path.join(bench, 'node-worker.mjs'), framework], {
      cwd: root, env: { ...process.env, NODE_ENV: 'production', BENCH_GENERATED_NODE: path.join(run.generated, 'node'), BENCH_WARMUPS: '3', BENCH_SAMPLES: '5' },
      encoding: 'utf8', timeout: 180000, maxBuffer: 10 * 1024 * 1024,
    });
    if (child.status !== 0) throw new Error(child.stderr || child.error?.message || child.stdout);
    workers.push({ processRun: processIndex, ...JSON.parse(child.stdout) });
  }
}
const quantile = (values, p) => { const sorted = [...values].sort((a,b) => a-b); return sorted[Math.round((sorted.length-1)*p)]; };
const summary = [];
for (const scenario of [...scenarios, { id: 'component-toggle', label: '单组件选中（Node 无兄弟组件）' }]) {
  const row = { id: scenario.id, label: scenario.label, frameworks: {} };
  for (const framework of ['native', 'vue', 'solid']) {
    const results = workers.filter(w => w.framework === framework).flatMap(w => w.results).filter(r => r.id === scenario.id);
    const values = results.map(r => r.milliseconds);
    const calls = [...new Set(results.map(r => r.calls))];
    const bytes = [...new Set(results.map(r => r.bytes))];
    if (calls.length !== 1 || bytes.length !== 1) throw new Error(`Non-deterministic payload: ${scenario.id}/${framework}`);
    row.frameworks[framework] = { medianMs: quantile(values,.5), p10Ms: quantile(values,.1), p90Ms: quantile(values,.9),
      n: values.length, calls: calls[0], bytes: bytes[0] };
  }
  row.solidToVue = row.frameworks.solid.medianMs / row.frameworks.vue.medianMs;
  summary.push(row);
}
await verifyHashes(root, hashes);
await verifyHashes(root, bundleHashes);
const size = Object.fromEntries(['solid','vue'].map(framework => {
  const file = readFileSync(path.join(run.generated, 'size', `${framework}.cjs`));
  return [framework, { rawBytes: file.length, gzipBytes: gzipSync(file, { level: 9 }).length }];
}));
const result = { runId: run.id, bundleHashes, schemaVersion: 1, generatedAt: new Date().toISOString(), layer: 'Node logic + standardized mock serialization + callback microtasks',
  environment: { node: process.version, platform: process.platform, architecture: process.arch, cpu: os.cpus()[0].model, cpus: os.cpus().length, os: os.release() },
  versions: { solidMini: '0.1.0', signals: JSON.parse(readFileSync(path.join(root, 'node_modules/@solidjs/signals/package.json'), 'utf8')).version, vueMini: '1.2.16', vueReactivity: '3.5.43' },
  methodology: { isolatedProcessesPerFramework: 3, warmupRoundsPerProcess: 3, samplesPerProcess: 5, totalSamplesPerCase: 15,
    completion: 'Common setImmediate barrier after reactive and mock callback microtasks; final data deepEqual outside timing',
    payload: 'UTF-8 bytes of actual setData JSON; mock stringify/parse is inside timing',
    processOrder: frameworkOrder, noOutlierRemoval: true, nativeBaseline: 'full changed top-level list, matching upstream' },
  hashes,
  sizes: size, summary, workers };
writeFileSync(path.join(resultsDir, 'node.json'), JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
let report = '# Node benchmark 实测\n\n此表是 Node 逻辑层与模拟桥接耗时，不是微信渲染时间。每格为 15 个样本的中位数，单位 ms；新增多步场景为整组累计时间。没有剔除离群值。原始样本、p10/p90、环境与源码 SHA-256 见 [node.json](node.json)。\n\n';
report += '| 场景 | Native 全列表 | Vue Mini | Solid Mini | Solid / Vue | 次数 Native/Vue/Solid | 数据量 Native/Vue/Solid |\n|---|---:|---:|---:|---:|---|---|\n';
for (const row of summary) {
  const f = row.frameworks;
  report += `| ${row.label} | ${f.native.medianMs.toFixed(3)} | ${f.vue.medianMs.toFixed(3)} | ${f.solid.medianMs.toFixed(3)} | ${row.solidToVue.toFixed(2)}× | ${['native','vue','solid'].map(k=>f[k].calls).join('/')} | ${['native','vue','solid'].map(k=>f[k].bytes).join('/')} B |\n`;
}
report += `\n环境：${result.environment.cpu}；${process.version}；${process.platform}/${process.arch}。版本：Solid core RC.14；Vue Mini 1.2.16 / Vue reactivity 3.5.43。\n\n代表性 API 生产构建（Page、Component、signal/ref、memo/computed、store/reactive、ready、cleanup；不是整个框架全量 API）：\n\n| 实现 | minified 字节（未 gzip） | gzip 字节 |\n|---|---:|---:|\n`;
for (const framework of ['solid','vue']) report += `| ${framework} | ${size[framework].rawBytes} | ${size[framework].gzipBytes} |\n`;
writeFileSync(path.join(resultsDir, 'README.md'), report, { flag: 'wx' });
completeRun(run);
console.log(`Saved ${path.relative(root, resultsDir)}/README.md`);
