# 记录地图

本项目位于 `~/ai-code/solid-mini/`，是可独立打开的代码项目（原先从 `~/Documents/Codex/2026-06-16/raft-daemon-pm2-log/` 迁移而来）。记录与代码同根，链接路径都相对本目录。

**未标记的记录草稿都是 AI 累积，未经人工确认，可以自由质疑。** 人工确认后在对应位置加 `[VOUCHED @handle YYYY-MM-DD]`。

## 意图与范围

- 这个项目想成为什么、当前边界、以及明确没做的事 → [solid-mini/README.md](../../README.md)（首段：Solid 2 响应式 + 原生 WXML/WXSS，无 DOM renderer、无 TSX 编译器、未发布）；所以没有单独的 `intent.md`。
- 为什么选这个 Solid 版本、上游源码调研 → [solid-mini/docs/research.md](../../docs/research.md)
- 技术选型与不可引入的东西 → [technology-stack.md](technology-stack.md)

## 代码结构

- 运行时单元与边界（bridge、list、json、runtime 各自负责什么）→ [architecture.md](architecture.md)
- 公开 API 用法（`definePage` / `defineComponent` / 声明列表 / hooks） → [solid-mini/README.md](../../README.md)
- 运行时实现 → [src/runtime.ts](../../src/runtime.ts)、[src/bridge.ts](../../src/bridge.ts)、[src/list.ts](../../src/list.ts)、[src/json.ts](../../src/json.ts)
- 回归测试 → [tests/runtime.test.mjs](../../tests/runtime.test.mjs)、[tests/list.test.mjs](../../tests/list.test.mjs)

## 性能与基准

- 还有哪些活、按什么顺序推进、每项的验收 → [work-plan.md](work-plan.md)
- 历史测量、独立复跑、当前源码漂移与缺失覆盖面 → [evidence-status.md](evidence-status.md)；可复现核对入口 → [benchmarks/audit-evidence.mjs](../../benchmarks/audit-evidence.mjs)
- 与 Vue Mini / 原生三方对比的结论 → [solid-mini/docs/benchmark.md](../../docs/benchmark.md)
- 必要工作量推导出的成本模型与下一步顺序 → [solid-mini/docs/performance-model.md](../../docs/performance-model.md)
- 哪些优化由框架承担、哪些需要业务声明 → [solid-mini/docs/performance-frontier.md](../../docs/performance-frontier.md)
- 基准怎么跑、运行目录与归档保护怎么运作、结果都意味着什么 → [solid-mini/benchmarks/README.md](../../benchmarks/README.md)
- 公开声明列表 API 的 Node 对比 → [solid-mini/benchmarks/results/public-list.md](../../benchmarks/results/public-list.md)
- 声明列表 API 的微信模拟器实测 → [solid-mini/benchmarks/results/wechat-list/README.md](../../benchmarks/results/wechat-list/README.md)
- 密集更新该发稀疏路径还是整表、交叉点在哪 → [solid-mini/benchmarks/results/density.md](../../benchmarks/results/density.md)；复跑不再覆盖归档，而是每次写入 [benchmarks/results/density-runs/](../../benchmarks/results/density-runs/)
- 批量入口在行投影前选策略、显式成本系数与能力边界 → [work-plan.md 第 3 项](work-plan.md#3-密集更新批量入口)；行为契约 → [batch-list.test.mjs](../../benchmarks/tests/batch-list.test.mjs)；复跑 → `npm run benchmark:batch`
- 批量入口能否进入公开 API、与行 accessor/嵌套 JSON/共享 bridge 的兼容缺口 → [batch-entry-assessment.md](batch-entry-assessment.md)；含可复现检查与候选实现路径，尚无人工 API 设计裁决
- 列模型的元数据/热字段分离、显式策略与条件/点击验收缺口 → [work-plan.md 第 6 项](work-plan.md#6-通用模式与后续优化进行中)；原型 → [column-list.mjs](../../benchmarks/experimental/column-list.mjs)；行为契约 → [column-list.test.mjs](../../benchmarks/tests/column-list.test.mjs)；Node 更新/安装 → `npm run benchmark:columns`；堆与挂卸 → `npm run benchmark:resources`；真实 WXML/callback → `npm run benchmark:columns:render`（本轮整列字节减少，但 1000 行 callback 慢于公开逐行）
- 列模板的条件分支与点击事件 → [work-plan.md 第 6 项](work-plan.md#6-通用模式与后续优化进行中)；驱动 → [wechat-column-ui-driver.mjs](../../benchmarks/wechat-column-ui-driver.mjs)、模板 → [columns-rows-ui.wxml](../../benchmarks/templates/columns-rows-ui.wxml)；行为契约 → [column-ui.test.mjs](../../benchmarks/tests/column-ui.test.mjs)；运行 → `npm run benchmark:columns:ui`（`--conditions-only` 已取得 [64 次条件核对](../../benchmarks/results/wechat-column-ui-runs/2026-10-13T19-25-33-018Z-fad0c3d7/README.md)；真实点击需交互终端，会话锁定期间无法完成）
- 列模板 callback 慢耗时的同模板原生对照 → [run-wechat-column-cost.mjs](../../benchmarks/run-wechat-column-cost.mjs)；契约 → [column-cost.test.mjs](../../benchmarks/tests/column-cost.test.mjs)；运行 → `npm run benchmark:columns:cost`（六组同补丁控制、条件节点删减、全量数据但隐藏节点、提交/原生调用/callback 分段；逐次运行记录见 [工作清单](work-plan.md#当前剩余工作的优先级)）
- 列模板动态下标、命名模板和热字段对象数据边界的局部对照 → [run-wechat-column-layout.mjs](../../benchmarks/run-wechat-column-layout.mjs)；契约 → [column-layout.test.mjs](../../benchmarks/tests/column-layout.test.mjs)；运行 → `npm run benchmark:columns:layout`（七组原生、同形状逐字节补丁控制、真实 WXML 与结构核对、显式 Date.now 时钟；命名模板不是自定义组件）
- 可见窗口与隐藏时延迟绑定 → [work-plan.md 第 6 项](work-plan.md#6-通用模式与后续优化进行中)；原型 → [window-list.mjs](../../benchmarks/experimental/window-list.mjs)；行为契约 → [window-list.test.mjs](../../benchmarks/tests/window-list.test.mjs)；性能 → `npm run benchmark:window`（[2700 个正式步骤与堆/回收证据](../../benchmarks/results/window-list-runs/2026-10-13T19-45-51-776Z-3408fa72/README.md)）；微信入口 `npm run benchmark:window:render` 已取得 [612 个正式步骤与 816 次行为核对的成功报告](../../benchmarks/results/wechat-window-runs/2026-10-13T20-33-16-471Z-d8d6854b/README.md)，18 个产物与 16 张截图封签；物理触控、动态行高及设备仍未验证
- 初始化耗时、挂载/释放后堆增量与反复挂卸的回收 → [work-plan.md 第 5 项](work-plan.md#5-初始化内存资源释放node-与微信首屏已测)；复跑 → `npm run benchmark:resources`；行为契约 → [tests/resources.test.mjs](../../tests/resources.test.mjs)
- 微信首屏与应用 JS 启动（冷/暖挂载、真实 WXML 七字段、补丁重放） → [work-plan.md 第 5 项](work-plan.md#5-初始化内存资源释放node-与微信首屏已测)；正式运行 → [2026-10-13T17-42-33-080Z-6f0df034](../../benchmarks/results/wechat-startup-runs/2026-10-13T17-42-33-080Z-6f0df034/README.md)；复跑 → `npm run benchmark:startup:render`；行为契约 → [startup.test.mjs](../../benchmarks/tests/startup.test.mjs)
- 当前基础、列表与全量 API 的生产体积及范围 → [当前包体积](../../benchmarks/results/size-runs/2026-10-13T16-14-53-465Z-89104213/README.md)；复跑 → `npm run benchmark:size`；行为契约 → [size.test.mjs](../../benchmarks/tests/size.test.mjs)
- 通用大对象背压链路延迟编码的收益与边界 → [编码对比报告](../../benchmarks/results/encoding-runs/2026-10-13T20-41-05-247Z-639d492d/README.md)；复跑 → `npm run benchmark:encoding`；语义契约 → [encoding.test.mjs](../../tests/encoding.test.mjs)，不覆盖列表专用路径或设备
- 微信下表长、密度与字段大小如何选策略（已取得模拟器样本） → [work-plan.md 第 4 项](work-plan.md#4-微信密度验证已取得模拟器样本)；入口 → [benchmarks/run-wechat-density.mjs](../../benchmarks/run-wechat-density.mjs)
- 实验型 harness 每次出新的证据目录、不回归档：运行目录与 `run.json` 生命周期 → [benchmarks/shared/evidence.mjs](../../benchmarks/shared/evidence.mjs)（`runPaths` / `reserveRun` / `openRun` / `hashFiles` / `hashDrift`）；对照可比性门槛 → [benchmarks/shared/comparison.mjs](../../benchmarks/shared/comparison.mjs)；微信工程封签与产物快照 → [benchmarks/shared/wechat-evidence.mjs](../../benchmarks/shared/wechat-evidence.mjs)
- 归档保护的回归验证（`npm run benchmark:evidence`）→ [benchmarks/tests/evidence.test.mjs](../../benchmarks/tests/evidence.test.mjs)
- 归档的九组微信渲染证据（旧运行时 + 实验 adapter，**不要覆盖**）→ [solid-mini/benchmarks/results/wechat-render/README.md](../../benchmarks/results/wechat-render/README.md)

## 已经付过学费的坑

- 微信开发者工具自动化、补丁见证、归档与哈希 → [gotchas.md](gotchas.md)
