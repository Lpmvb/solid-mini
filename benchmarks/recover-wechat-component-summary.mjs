// Offline recovery of a complete capture whose host summary lost arm labels.
import assert from 'node:assert/strict';
import { copyFile, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { completeRun, failRun, hashFiles, openRun, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';
import { recoverComponentMeasurements, summarizeComponentMeasurements } from './shared/component-results.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const source = await openRun(root, 'wechat-column-component', process.argv[2]);
assert(process.argv[3], 'Pass the measured runner snapshot to verify its original input hash');
const run = runPaths(root, 'wechat-component-recovery');
await reserveRun(run);
try {
  const captured = JSON.parse(await readFile(path.join(source.directory, 'results.json')));
  assert.equal(source.metadata.state, 'failed');
  assert.match(captured.error, /checkComponentControls/);
  const sourceHashes = await hashFiles(source.directory, ['results.json', 'run.json']);
  const evidence = captured.projectEvidence;
  const runner = 'benchmarks/run-wechat-column-component.mjs';
  const inputs = Object.fromEntries(Object.entries(evidence.buildInputs).filter(([file]) => file !== runner));
  await verifyHashes(root, inputs);
  await copyFile(path.resolve(process.argv[3]), path.join(run.results, 'measured-runner.mjs'));
  await verifyHashes(run.results, { 'measured-runner.mjs': evidence.buildInputs[runner] });
  await verifyHashes(root, evidence.bundleHashes);
  await verifyHashes(evidence.project, evidence.projectHashes);
  for (const shot of captured.screenshots) await verifyHashes(source.directory, { [shot.file]: shot[shot.file] });
  const measurements = recoverComponentMeasurements(captured);
  const summary = summarizeComponentMeasurements(measurements, captured.methodology);
  const hashes = await hashFiles(root, [runner, 'benchmarks/recover-wechat-component-summary.mjs',
    'benchmarks/shared/component-results.mjs', 'benchmarks/tests/component-results.test.mjs']);
  const result = { runId: run.id, state: 'passed', kind: 'recovered-summary', generatedAt: new Date().toISOString(),
    source: { runId: source.id, directory: path.relative(root, source.directory), hashes: sourceHashes,
      state: captured.state, error: captured.error }, hashes,
    recovery: 'No simulator launch, rebuild or new measurements. Ordered correctness records restore only arm labels; timings and patches remain unchanged. The original failed run remains failed. Measured inputs still match except the host runner, whose original snapshot matches the sealed input hash.',
    methodology: captured.methodology, projectEvidence: evidence,
    measurements, correctness: captured.correctness, exceptions: captured.exceptions, summary };
  const cell = value => value ? `${value.median} (${value.min}-${value.max})` : 'n/a';
  const table = summary.map(sample => `| ${sample.n}/${sample.id} | ${captured.methodology.arms.map(arm => {
    const value = sample.arms[arm.name];
    return `${cell(value.componentCallbackMs)} / ${cell(value.componentCalls)}`;
  }).join(' | ')} |`).join('\n');
  await writeFile(path.join(run.results, 'results.json'), JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
  await writeFile(path.join(run.results, 'README.md'), `# 公开组件局部首写的汇总恢复

源运行 [${source.id}](../../wechat-column-component-runs/${source.id}/results.json) 已完成 ${measurements.length} 个正式步骤、${captured.correctness.length} 次完整模型/WXML/分支/重放/回调核对，SDK exception 0，但宿主汇总把 trace.arm 轴对象覆盖到组名，原运行保留 failed。此报告仅从一一对应的有序 correctness 记录恢复组名，检查 round/n/id/节点数/轴一致，并重新核对所有同形状控制组；未启动模拟器、未重建或重新采样，时间与补丁未改。

三组使用相同属性、WXML 与首帧 revision/value 数据：原生、Vue Mini、公开 defineComponent。100/1000 行，各三轮正式样本及一轮预热，100 行另有五个结构步骤。输入、在线和归档产物及截图哈希核对通过；唯一变化的原宿主 runner 保存为 measured-runner.mjs，其哈希仍匹配源封签。恢复工具及修复后的 runner 单独封签。源归档未改写。

每格：最后组件 callback 中位数（min-max）ms / 组件提交数。Date.now 毫秒时钟；安装是已加载页面内的重置，包含原生组件创建，非设备冷启动。公开组覆盖 data；lists、生命周期、挂起与错误由 Node 回归验证，未取得该 API 的模拟器完整覆盖、物理输入或真机数据。不同组后续更新的冗余提交策略有差异，不能把所有更新性能归因于首写时机。

| 行数/步骤 | ${captured.methodology.arms.map(arm => arm.name).join(' | ')} |
| --- | ${captured.methodology.arms.map(() => '---:').join(' | ')} |
${table}

复跑采样：WECHAT_COLUMN_COMPONENT_PORT=<可用端口> npm run benchmark:columns:component -- --public-components
复核本恢复：node benchmarks/recover-wechat-component-summary.mjs ${source.id} benchmarks/results/wechat-component-recovery-runs/${run.id}/measured-runner.mjs
`, { flag: 'wx' });
  await verifyHashes(root, inputs);
  await verifyHashes(root, hashes);
  await verifyHashes(root, evidence.bundleHashes);
  await verifyHashes(evidence.project, evidence.projectHashes);
  await verifyHashes(source.directory, sourceHashes);
  completeRun(run);
  console.log(`Saved ${path.relative(root, run.results)}`);
} catch (error) {
  failRun(run, error);
  throw error;
}
