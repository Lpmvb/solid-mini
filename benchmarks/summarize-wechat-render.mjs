import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
const output = fileURLToPath(new URL('./results/wechat-render/', import.meta.url));
const root = fileURLToPath(new URL('../', import.meta.url));
const result = JSON.parse(await readFile(`${output}results.json`));
assert.equal(result.state, 'passed');
assert.equal(result.measurements.length,75);
const events = JSON.parse(await readFile(`${output}ui-events.json`));
assert.equal(events.length, 10);
for (const framework of ['native', 'vue', 'solid', 'solid-columns']) {
  const clicks = events.filter(row => row.framework === framework && row.mode === 'foreground');
  assert.deepEqual(clicks.map(row => [row.selectedBefore, row.selectedAfter]), [[false, true], [true, false]]);
}
for (const framework of ['solid', 'solid-columns']) {
  assert(events.some(row => row.framework === framework && row.mode === 'background' && row.selectedAfter === false));
}
for (const [file, expected] of Object.entries({...result.hashes,...result.bundleHashes})) {
  assert.equal(createHash('sha256').update(await readFile(`${root}${file}`)).digest('hex'),expected,`Measured source/artifact: ${file}`);
}
for (const entry of [...result.screenshots,...events]) {
  const bytes = await readFile(`${output}${entry.file??entry.screenshot}`);
  assert.equal(createHash('sha256').update(bytes).digest('hex'),entry.sha256);
}
const frameworks = [...new Set(result.correctness.map(row=>row.framework))];
const median = values => [...values].sort((a,b)=>a-b)[Math.floor(values.length/2)];
const summaries = [];
for (const framework of frameworks) for (const id of ['one100','one1000','all1000']) {
  const samples = result.measurements.filter(row=>row.framework===framework&&row.id===id);
  if (!samples.length) continue;
  assert.equal(samples.length,3);
  summaries.push({framework,id,samples:3,callbackMedian:median(samples.map(row=>row.callbackMilliseconds)),
    callbackMin:Math.min(...samples.map(row=>row.callbackMilliseconds)),callbackMax:Math.max(...samples.map(row=>row.callbackMilliseconds)),
    barrierMedian:median(samples.map(row=>row.barrierMilliseconds)),calls:samples[0].calls,bytes:samples[0].bytes,
    peak:Math.max(...samples.map(row=>row.peak))});
  assert(samples.every(row=>row.calls===samples[0].calls&&row.bytes===samples[0].bytes&&row.pending===0));
}
assert(summaries.every(row => row.calls === 1 && row.peak === 1));
await writeFile(`${output}summary.json`,JSON.stringify({environment:result.environment,correctnessChecks:result.correctness.length,
  measuredUpdates:result.measurements.length,uiClicks:events.length,
  validationStatus:{functional:'passed',realMouseEvents:'passed',consoleAudit:'incomplete after AppService restart',toolStability:'not cleared',physicalDevice:'not tested'},summaries},null,2)+'\n');
const timingCell = (framework,id) => {
  const row=summaries.find(row=>row.framework===framework&&row.id===id);
  return row ? `${row.callbackMedian} (${row.callbackMin}–${row.callbackMax})` : '—';
};
const lines = ['# 微信开发者工具真实渲染验证','',
  '**功能渲染和真实点击验证通过；控制台错误原因与工具稳定性仍未关闭。**','',
  `2026-10-13：九组通过 ${result.correctness.length} 次模型与实际 WXML 节点检查，采集 75 次更新，保存 ${result.screenshots.length} 张自动截图；另完成 ${events.length} 次模拟器实际鼠标点击。`, '',
  '环境：Apple M2 / macOS；微信开发者工具 Stable 2.01.2510290、基础库 3.16.2，iPhone 12/13 Pro 模拟器，390 × 753 逻辑像素。Solid core 2.0.0-rc.14，Vue Mini 1.2.16。生产 bundle；此结果不代表真机。','',
  '## 功能与证据','',
  '- 原生、Vue Mini、当前 Solid Mini：初始列表、单项/全量金额更新、组件选中、切换失效券、禁止选中失效券、切回时重建组件、新增、删除、清空。',
  '- 固定行投影、独立行状态、Solid/Native 数值列：上述固定列表操作；不宣称支持结构变化。两个 Native 路径组只验证其已实现的单项更新与组件选中。',
  '- 每一步独立对照业务模型，查询真正组件中的金额节点和卡片节点，校验七个业务字段、选中状态、组件数量、条件分支和正宽高，并确认原生 callback 已全部完成。金额和状态 dataset 与文本/class 使用相同表达式。',
  '- 真实鼠标点击经 cua_repl 输入，没有调用 toggleSelect：'+events.map(row=>`${row.framework}/${row.mode} ${row.selectedBefore}→${row.selectedAfter}`).join('；')+'。点击前后模型与其他行保持一致，选中样式有截图证据。',
  '- 已人工查看 Native/Vue/Solid 初始截图以及 Solid 单项更新、选中、失效券、空列表和数值列对应截图。金额 14→15、橙色选中边、灰色失效券与数量变化正确。共享 benchmark 样式中金额与有效期有重叠，三方一致；这是模板排版问题，本次没有据此宣称视觉布局全部合格。','',
  '控制台与 SDK 异常分别检查。首轮 SDK 未捕获异常，但实际控制台出现路由和渲染层错误；首轮完整证据保存在 [wechat-render-first](../wechat-render-first/README.md)。清空旧日志后，复跑抽查为 0 条错误，但采样保存结束 22 秒后工具 AppService 非正常退出并重载，最终控制台审计未完成。原因未定位，不能声称稳定性验收通过，详见 [console-audit.md](console-audit.md) 和 [工具日志原文](console-tool-excerpt.log)。','',
  `原始结果：[results.json](results.json)，业务输入：[workloads](../../shared/workloads.mjs)，真实点击：[ui-events.json](ui-events.json)。保存 ${Object.keys(result.hashes).length} 个源码/依赖文件及 ${Object.keys(result.bundleHashes).length} 个页面/组件产物 SHA-256；整轮前后哈希一致。截图 SHA-256 已核对。`, '',
  '截图：[Solid 初始](solid-initial.png)、[改单项](solid-one.png)、[选中](solid-selected.png)、[失效券](solid-background.png)、[清空](solid-empty.png)、[数值列改单项](solid-columns-one.png)。','',
  '## 初步耗时对比','',
  '单位 ms，数字为中位数（最小值–最大值），每格只有 3 个样本。每组每场景先预热 1 次，3 轮框架顺序轮转，全部样本保留。计时从业务 mutation 开始，到全局页面/组件最后一个被跟踪的原生 setData callback；夹具重置与实际节点查询在计时外。','',
  '| 实现 | 100 行改单项 | 1000 行改单项 | 1000 行改全部 |',
  '|---|---:|---:|---:|',
  ...frameworks.map(framework=>`| ${framework} | ${['one100','one1000','all1000'].map(id=>timingCell(framework,id)).join(' | ')} |`), '',
  '## 提交量','',
  '| 实现 | 1000 行单项字节 | 1000 行全量字节 |',
  '|---|---:|---:|',
  ...frameworks.map(framework=>`| ${framework} | ${['one1000','all1000'].map(id=>summaries.find(row=>row.framework===framework&&row.id===id)?.bytes??'—').join(' | ')} |`), '',
  '所有计时更新均为 1 次页面提交，最多 1 个被跟踪请求在途。没有用这一组单次更新来证明连续更新背压性能。JSON UTF-8 字节计数在所有页面采用相同 instrumentation；它也会增加少量计时成本。另保存含两轮 timer/nextTick 静默栅栏的 barrierMilliseconds，不将等待栅栏当作渲染耗时。当前 wx.getPerformance().now 返回整数毫秒，毫秒级差异与三个样本不足以支持强排名。','',
  '数值列已补充并验证对应 WXML：metadata 仍是稳定行对象，amount 为单独组件 property。它改变视图数据契约，不能混成“同一 WXML、完整 Solid 框架”的排名。字段路径和独立行原型仍只支持固定列表。当前公开运行时未改动；不能据本次三个场景宣称全面超过 Vue Mini 或最佳手写原生。','',
  '首轮完整数据保存在 [第一轮 results.json](../wechat-render-first/results.json)，本页展示第二轮的三个样本，不合并两轮或剔除慢样本。两轮都使用相同源码及产物；第二轮连接已编译、稳定运行的工程，避免把启动/重编译与采样同时进行。完整列表/数值列需要更新大量组件，减小 JSON 并未保证相同幅度的端到端收益。','',
  '## 本轮修复与复跑','',
  'SDK 0.12.1 的 Page.* RPC 在本机超时，改用公开 MiniProgram.evaluate（App.callFunction）调用页面方法和原生 SelectorQuery，导航单独使用 callWxMethod。SDK 跨执行上下文传入的数组在原生 WXML 中丢失 length；夹具在重置阶段 JSON 归一化，位于计时之外。工具 shared/private config 固定基础库 3.16.2。', '',
  '真实重开检查发现 solid-partitioned 和 native-path-batched 将 active 状态留在注册闭包中，卸载后无法复用。现按实例创建控制器，旧实例迟到回调不会释放新实例请求；10 项实验回归在 development/default production 下均通过。之前的 Node 原始结果保留，本轮这两个 adapter 的生命周期源码哈希已不同，不覆盖旧数值。','',
  '关闭旧测试工程窗口后运行 `npm run benchmark:render`（端口可设 WECHAT_RENDER_PORT）。已有编译完成的窗口可用 `WECHAT_CONNECT=1 WECHAT_SKIP_BUILD=1 WECHAT_RENDER_PORT=9461 npm run benchmark:render`。改源码后先运行 `npm run benchmark:render:build`，等工具完整编译后再连接，避免热重编译销毁自动化连接。','',
  '实际点击复跑需用 WECHAT_RENDER_PORT 指定当前自动化端口：`node benchmarks/wechat-ui-events.mjs prepare solid`，在模拟器点第一张券，再运行 `node benchmarks/wechat-ui-events.mjs verify true`；再次点击后 `verify false`。无效券使用 `prepare solid background` 和 `verify false`。对 Native/Vue/Solid/Solid 数值列各做选中、取消，加 Solid 两种表示的失效券，共 10 次。重新验证时先归档旧 ui-events.json/截图，完成后 `npm run benchmark:render:summary` 核对截图并生成报告。',''];
await writeFile(`${output}README.md`,lines.join('\n'));
console.log(JSON.stringify({checks:result.correctness.length,samples:75,uiClicks:events.length,summaries},null,2));
