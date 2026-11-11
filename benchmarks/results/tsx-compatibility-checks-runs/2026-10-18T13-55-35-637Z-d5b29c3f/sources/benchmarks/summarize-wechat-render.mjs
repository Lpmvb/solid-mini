import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { completeRun, failRun, hashDrift, hashFiles, openRun, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const run = runPaths(root, 'wechat-render-summary');
await reserveRun(run);
try {
  const measurement = await openRun(root, 'wechat-render', process.env.WECHAT_RENDER_RUN ?? process.argv[2]);
  assert.equal(measurement.metadata.state, 'complete', 'The renderer run must be complete');
  const measurementFile = path.join(measurement.directory, 'results.json');
  const result = JSON.parse(await readFile(measurementFile));
  assert.equal(result.state, 'passed');
  assert.equal(result.runId, measurement.id);
  assert.equal(result.measurements.length, 75);
  const inputFiles = [measurementFile, path.join(root, 'benchmarks/summarize-wechat-render.mjs'),
    path.join(root, 'benchmarks/shared/evidence.mjs')];
  let events = [];
  let ui;
  if (process.env.WECHAT_UI_RUN) {
    ui = await openRun(root, 'wechat-ui', process.env.WECHAT_UI_RUN);
    assert.equal(ui.metadata.state, 'complete');
    const eventsFile = path.join(ui.directory, 'ui-events.json');
    inputFiles.push(eventsFile);
    events = JSON.parse(await readFile(eventsFile));
    assert.equal(events.length, 10, 'A full UI suite has ten clicks');
    assert(events.every(event => event.measurementRun === measurement.id && event.modelAndOtherRowsUnchanged && event.callbacksCompleted),
      'Every click is verified against this measurement');
    for (const framework of ['native', 'vue', 'solid', 'solid-columns']) {
      const clicks = events.filter(row => row.framework === framework && row.mode === 'foreground');
      assert.deepEqual(clicks.map(row => [row.selectedBefore, row.selectedAfter]), [[false, true], [true, false]]);
    }
    for (const framework of ['solid', 'solid-columns']) {
      const clicks = events.filter(row => row.framework === framework && row.mode === 'background');
      assert.deepEqual(clicks.map(row => [row.selectedBefore, row.selectedAfter]), [[false, false]]);
    }
  }
  const inputHashes = await hashFiles(root, inputFiles.map(file => path.relative(root, file)));
  await verifyHashes(root, result.bundleHashes);
  const screenshotHashes = {};
  for (const entry of result.screenshots) {
    const file = path.join(measurement.directory, entry.file);
    assert.equal(createHash('sha256').update(await readFile(file)).digest('hex'), entry.sha256);
    screenshotHashes[path.relative(root, file)] = entry.sha256;
  }
  for (const event of events) {
    const file = path.resolve(ui.directory, event.screenshot);
    assert.equal(createHash('sha256').update(await readFile(file)).digest('hex'), event.sha256);
    screenshotHashes[path.relative(root, file)] = event.sha256;
  }
  // A summary describes captured measurements. Later source changes are drift,
  // not a reason to relabel an old measurement as the current implementation.
  const drift = hashDrift(result.hashes, await hashFiles(root, Object.keys(result.hashes)));
  const frameworks = [...new Set(result.measurements.map(row => row.framework))];
  const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
  const summaries = [];
  for (const framework of frameworks) for (const id of ['one100', 'one1000', 'all1000']) {
    const samples = result.measurements.filter(row => row.framework === framework && row.id === id);
    if (!samples.length) continue;
    assert.equal(samples.length, 3);
    assert(samples.every(row => row.calls === samples[0].calls && row.bytes === samples[0].bytes && row.pending === 0));
    summaries.push({ framework, id, samples: 3, callbackMedian: median(samples.map(row => row.callbackMilliseconds)),
      callbackMin: Math.min(...samples.map(row => row.callbackMilliseconds)), callbackMax: Math.max(...samples.map(row => row.callbackMilliseconds)),
      barrierMedian: median(samples.map(row => row.barrierMilliseconds)), calls: samples[0].calls, bytes: samples[0].bytes,
      peak: Math.max(...samples.map(row => row.peak)) });
  }
  assert(summaries.every(row => row.calls === 1 && row.peak === 1));
  await verifyHashes(root, inputHashes);
  await verifyHashes(root, result.bundleHashes);
  await verifyHashes(root, screenshotHashes);
  const report = { runId: run.id, generatedAt: new Date().toISOString(), measuredAt: result.generatedAt,
    measurementRun: measurement.id, uiRun: ui?.id ?? null, environment: result.environment,
    inputHashes, bundleHashes: result.bundleHashes, screenshotHashes, drift,
    correctnessChecks: result.correctness.length, measuredUpdates: result.measurements.length, uiClicks: events.length,
    validationStatus: { functional: 'passed', realMouseEvents: ui ? 'passed' : 'not checked in this summary',
      consoleAudit: 'not verified by this script', toolStability: 'not verified by this script', physicalDevice: 'not tested' }, summaries };
  const resultLink = path.relative(run.results, measurementFile);
  const uiLink = ui ? path.relative(run.results, path.join(ui.directory, 'ui-events.json')) : undefined;
  const cell = (framework, id, type) => {
    const row = summaries.find(row => row.framework === framework && row.id === id);
    return !row ? '—' : type === 'bytes' ? row.bytes : `${row.callbackMedian} (${row.callbackMin}–${row.callbackMax})`;
  };
  const lines = ['# 微信真实渲染测量摘要', '',
    `测量于 ${result.generatedAt}，汇总于 ${report.generatedAt}。渲染运行 \`${measurement.id}\`。`, '',
    `${report.correctnessChecks} 次模型与真实 WXML 节点校验，${report.measuredUpdates} 次计时更新。真实鼠标点击：${ui ? `${events.length} 次通过` : '本次未提供独立点击证据'}。`, '',
    '模拟器测量，不推导真机结论。功能检查不等于控制台审计或工具稳定性验收；这两项需要独立证据。', '',
    `本次实际环境：\`${JSON.stringify(result.environment)}\`。构建身份：\`${result.projectEvidence?.buildId ?? 'not recorded'}\`。`, '',
    '每格 3 个样本，预热 1 轮，框架顺序轮转，不剔除离群值。计时从业务修改到最后一个被跟踪的原生 callback；夹具安装、节点查询在计时外。另保存 barrierMilliseconds，不把静默栅栏等待当渲染耗时。', '',
    '| 实现 | 100 行改单项 ms | 1000 行改单项 ms | 1000 行改全部 ms |', '| --- | ---: | ---: | ---: |',
    ...frameworks.map(framework => `| ${framework} | ${['one100', 'one1000', 'all1000'].map(id => cell(framework, id)).join(' | ')} |`), '',
    '| 实现 | 1000 行改单项 B | 1000 行改全部 B |', '| --- | ---: | ---: |',
    ...frameworks.map(framework => `| ${framework} | ${['one1000', 'all1000'].map(id => cell(framework, id, 'bytes')).join(' | ')} |`), '',
    '所有采样最终 pending 为 0；提交次数、字节和最多在途均已核对。此单次更新套件不能证明连续更新的背压表现。数值列改变 WXML 数据契约；固定列表原型不当作完整框架排名。', '',
    `测量后源码漂移：${drift.length ? drift.map(entry => `\`${entry.file}\``).join('、') : '无'}。汇总验证保存的产物与截图，历史数据不重新标记为当前源码结果。`, '',
    `[原始测量](${resultLink}) · [分位数、输入与截图哈希](summary.json)${uiLink ? ` · [独立真实点击](${uiLink})` : ''}`, '',
    '复跑汇总时显式传入 WECHAT_RENDER_RUN；可选 WECHAT_UI_RUN 指定完整的 10 次点击链。每次汇总写入新的 wechat-render-summary-runs 目录，不改动测量或旧摘要。', ''];
  await writeFile(path.join(run.results, 'summary.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
  await writeFile(path.join(run.results, 'README.md'), lines.join('\n'), { flag: 'wx' });
  completeRun(run);
  console.log(`Saved ${path.relative(root, run.results)}/README.md`);
} catch (error) {
  failRun(run, error);
  throw error;
}
