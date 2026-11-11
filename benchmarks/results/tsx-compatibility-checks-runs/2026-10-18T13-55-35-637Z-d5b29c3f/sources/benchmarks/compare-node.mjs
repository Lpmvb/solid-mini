import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import crypto from 'node:crypto';
import { completeRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';
import { validateComparison } from './shared/comparison.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const results = path.join(root, 'benchmarks/results');
const run = runPaths(root, 'optimization');
await reserveRun(run);
const baselineFile = path.resolve(process.argv[2] ?? path.join(results, 'baseline/node.json'));
const currentFile = path.resolve(process.argv[3] ?? path.join(results, 'node.json'));
const inputFiles = [baselineFile, currentFile].map(file => path.relative(root, file));
const inputHashes = await hashFiles(root, inputFiles);
const baseline = JSON.parse(readFileSync(baselineFile, 'utf8'));
const current = JSON.parse(readFileSync(currentFile, 'utf8'));
const sha256 = data => crypto.createHash('sha256').update(data).digest('hex');
validateComparison(baseline, current);
if (baselineFile === path.join(results, 'baseline/node.json')) {
  assert.equal(sha256(readFileSync(path.join(results, 'baseline/runtime.ts'))), baseline.hashes['src/runtime.ts']);
}
assert.equal(current.summary.length, baseline.summary.length);
const rows = current.summary.map(row => {
  const before = baseline.summary.find(previous => previous.id === row.id);
  assert.ok(before, row.id);
  const { vue, solid } = row.frameworks;
  for (const framework of ['native', 'vue', 'solid']) {
    assert.equal(row.frameworks[framework].n, 15);
    assert.equal(before.frameworks[framework].n, 15);
    assert.equal(row.frameworks[framework].calls, row.frameworks.native.calls, `${row.id}: equal calls`);
    assert.equal(row.frameworks[framework].bytes, row.frameworks.native.bytes, `${row.id}: equal bytes`);
    assert.equal(row.frameworks[framework].calls, before.frameworks[framework].calls);
    assert.equal(row.frameworks[framework].bytes, before.frameworks[framework].bytes);
  }
  return { id: row.id, label: row.label, beforeSolidMs: before.frameworks.solid.medianMs,
    solidMs: solid.medianMs, vueMs: vue.medianMs, beforeToAfter: before.frameworks.solid.medianMs / solid.medianMs,
    vueToSolid: vue.medianMs / solid.medianMs, solidMedianFaster: solid.medianMs < vue.medianMs,
    // Empirical sample quantiles, not confidence intervals or a significance test.
    observedQuantilesSeparated: solid.p90Ms < vue.p10Ms,
    solidP10Ms: solid.p10Ms, solidP90Ms: solid.p90Ms, vueP10Ms: vue.p10Ms, vueP90Ms: vue.p90Ms,
    bothSubMillisecond: solid.medianMs < 1 && vue.medianMs < 1, calls: solid.calls, bytes: solid.bytes };
});
const listRows = rows.filter(row => !['tab1000', 'tab5000', 'noop', 'component-toggle'].includes(row.id));
await verifyHashes(root, inputHashes);
const report = { runId: run.id, generatedAt: new Date().toISOString(), inputHashes,
  evidence: { baseline: path.relative(run.results, baselineFile), optimized: path.relative(run.results, currentFile),
    baselineAt: baseline.generatedAt, optimizedAt: current.generatedAt },
  validation: 'Same recorded environment, dependencies, workload, adapters, build and measurement rules; report files unchanged; equal calls/bytes before and after; 15 samples per case. Historical measurements, not verification of the current worktree.',
  totalCases: rows.length, listCases: listRows.length,
  listCasesWithFasterMedian: listRows.filter(row => row.solidMedianFaster).length,
  listCasesWithSeparatedObservedQuantiles: listRows.filter(row => row.observedQuantilesSeparated).length,
  rows };
writeFileSync(path.join(run.results, 'optimization.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
let markdown = '# Node 优化前后对比\n\n';
markdown += `同一环境、依赖和计时口径，每格 15 个样本的中位数（ms）。${report.listCases} 个列表操作中，${report.listCasesWithFasterMedian} 个 Solid 中位数低于本轮 Vue；其中 ${report.listCasesWithSeparatedObservedQuantiles} 个观测到 Solid p90 < Vue p10。这是样本分位数，不能当作置信区间或微信性能结论。\n\n`;
markdown += '优化前已重新运行基线并保存源码；工作负载、adapter、生产配置、测量规则未变，三方 setData 次数及字节保持一致。\n\n';
markdown += '| 场景 | 优化前 Solid | 优化后 Solid | 本轮 Vue Mini | Vue / Solid 耗时 | Solid 优化前 / 后 |\n|---|---:|---:|---:|---:|---:|\n';
for (const row of rows) markdown += `| ${row.label} | ${row.beforeSolidMs.toFixed(3)} | ${row.solidMs.toFixed(3)} | ${row.vueMs.toFixed(3)} | ${row.vueToSolid.toFixed(2)}× | ${row.beforeToAfter.toFixed(2)}× |\n`;
markdown += '\n小于 1 ms 的结果易受调度、GC 和计时噪声影响，避免用微小差异给框架作普遍排名。Node 没有执行跨线程传输或 WXML 渲染。\n\n';
markdown += `历史输入记录互相可比；这不是当前工作树的测量。\n\n[优化前原始数据](${report.evidence.baseline}) · [优化后原始数据](${report.evidence.optimized}) · [每项分位数及校验结果](optimization.json)\n`;
writeFileSync(path.join(run.results, 'README.md'), markdown, { flag: 'wx' });
completeRun(run);
console.log(`Saved ${path.relative(root, run.results)}/README.md`);
