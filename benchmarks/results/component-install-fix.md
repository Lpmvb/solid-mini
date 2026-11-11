# 组件混合安装开销：定位与修复

2026-10-14，微信开发者工具 2.02.2608080，基础库 3.16.2。公开组件已用原生 `groupSetData` 合并同页已 settle 的提交；同构建开关对照支持该修复有效。模拟器仍有原生差距，未测真机。本文是当前汇总，原始运行不改写。

## 定位依据

正式 runner 的 1000 行 install 接在同页 100 行场景之后。夹具种子含行数，因此它同时更新已有 100 行的元数据、创建 900 行，不能叫冷启动或纯追加。两框架都可能在这个场景慢，Vue Mini 不是天然无此问题。

[修复前四场景对照](component-mixed-updates-runs/2026-10-14T06-22-38-400Z-252bc9a2/probe.json) 三轮共 36 样本、81 次完整核对通过：

| 组件 | 仅更新 100 行 | 仅追加 900 行 | 混合更新并扩容 | 分开更新后追加 |
| --- | ---: | ---: | ---: | ---: |
| 原生 | 48 ms | 455 ms | 444 ms | 488 ms |
| Vue Mini | 450 ms | 4086 ms | 3961 ms | 4478 ms |
| 公开组件 | 456 ms | 508 ms | 4203 ms | 963 ms |

分开操作有完整校验/callback 栅栏，两阶段数字是计时之和，排除了中间 RPC 与校验，不是端到端耗时。公开组件能跳过未变化的旧行提交；Vue 对应路径仍提交旧行。

[另封签的实际原生调用计时](component-mixed-updates-runs/2026-10-14T06-29-08-666Z-5d353e88/probe.json) 只改变 app.js，保留全部页面与组件字节。公开组混合步骤 3315 ms，其中 100 个旧组件的原生 `setData` 同步调用累计 2561 ms，900 个新组件累计 5 ms。不能把组件计数器的递增时间当成原生调用返回时间；这里的 wrapper 在框架安装前捕获真正宿主方法。该结果定位到原生调用路径，未分别计时引擎内部求值、diff 或传输。

## 修复契约

[bridge.ts](../../src/bridge.ts) 在 Solid 自然 settle 后收集本模块的待提交桥，以 `getPageId()` 隔离页面。多个支持原生能力的同页宿主在一个 `groupSetData` 回调内分别提交；单宿主、不同页或能力缺失仍按各自路径提交。依据是微信官方 [Component typings](https://github.com/wechat-miniprogram/api-typings/blob/master/types/wx/lib.wx.component.d.ts) 对 `groupSetData` 同步调用和合并绘制边界的约定。

- 组件首帧仍在当前组件内初始化；页面初始化与全部普通更新仍走 settle，不调用全局 `flush`。
- 每个宿主仍只有一个在途请求；独立确认、失败留待下次更新、重复/迟到 callback 与卸载语义不变。
- 不把多个宿主合成一个补丁，不改变业务数据、WXML 或 fixture；独立加载的运行时副本不共享队列。
- [四项回归](../../tests/bridge-group.test.mjs) 覆盖同页聚合与独立背压、跨页/能力回退、停用宿主、原生 group 在执行回调前失败后的恢复。

## 同构建开关对照

[成功探针](component-grouping-runs/2026-10-14T06-46-20-618Z-32d446f7/probe.json) 在同一个已封签诊断工程中，只开关已有 100 个宿主的 `groupSetData`，每次还原。三轮顺序为开/关、关/开、开/关；6 个混合样本、12 次完整模型/WXML/分支/补丁重放/callback 核对，SDK exception 0，输入与在线/归档产物哈希通过。

| 能力 | 三个样本 | 中位数 | 每步提交 |
| --- | --- | ---: | ---: |
| 开启 | 740 / 663 / 643 ms | 663 ms | 1000 |
| 关闭 | 3326 / 3301 / 3386 ms | 3326 ms | 1000 |

两组均为 100 个旧组件更新、900 个新组件首写；开启时只有一个原生 group。[独立哈希/调用审计](component-grouping-audit-runs/2026-10-14T06-52-31-872Z-00cee6ff/audit.json) 中，关闭时旧组件原生调用返回累计 2547–2594 ms，开启时为 0–1 ms（Date.now 毫秒分辨率）；原生 group 自身返回约 26–27 ms。该对照支持批处理的贡献，不把它当作引擎内部算法证明。

探针第一次失败是 instrumentation 错误：[失败归档](component-grouping-runs/2026-10-14T06-41-18-685Z-18245035/probe.json)。当前 SDK 的 `groupSetData` accessor setter 实际写入 `setData`，直接赋值会破坏组件提交。审计保留 SDK 文件 SHA-256、实际代码片段，并用原 setter + 记录桩验证此行为。成功探针改用 `Object.defineProperty` 遮蔽 accessor，且断言 `setData` 没被替换；先前失败不晋级。该错误只涉及诊断，不涉及正式运行或运行时实现。

## 无计时插桩的正式复测

[修复后正式报告](wechat-column-component-runs/2026-10-14T06-36-24-378Z-91bfab93/README.md)：三组、100/1000 行、各三轮，共 162 个正式步骤、231 次完整核对，SDK exception 0，输入、66 个在线/归档产物、3 张截图通过哈希校验。

| 1000 行混合 install，最后组件 callback 中位数 | 原生 | Vue Mini | 公开组件 |
| --- | ---: | ---: | ---: |
| 修复前，同版工具 | 433 ms | 4034 ms | 4003 ms |
| 修复后 | 423 ms | 3345 ms | 717 ms |

修复前来源见 [正式报告](wechat-column-component-runs/2026-10-14T05-57-58-893Z-c6005cdd/README.md)。两次顺序运行有环境漂移，不能用二者计算精确因果加速比；因果依据以上同构建开关对照。修复后公开组 1000 行单项/元数据更新为 92/87 ms，原生为 60/59 ms；恢复显示为 335 ms，原生 246 ms，剩余差距尚未进一步拆分。

[修复后四场景探针](component-mixed-updates-runs/2026-10-14T06-34-13-712Z-0b150008/probe.json) 另有 36 样本、81 次完整核对：公开组仅更新/仅追加/混合/分阶段中位数为 50/514/694/568 ms，不与正式 runner 混成一套样本。

验证：`npm run check` 开发/默认各 64/64、严格类型、示例构建与无 DOM/queueMicrotask VM 冒烟通过；`npm run benchmark:projection:verify` 两种条件各 147/147。公开组件模拟器覆盖 `data`；`lists`、生命周期、action、挂起与错误隔离由 Node 回归覆盖，不代表完整组件 API、真实点击或设备验收。

## 复现与现场边界

- 正式入口：`npm run benchmark:columns:component -- --public-components`；先明确工程与端口，不在编译失败后换端口重试。
- 四场景入口：[probe-component-mixed-updates.mjs](../probe-component-mixed-updates.mjs)，要求 `WECHAT_CONNECT=1 WECHAT_SKIP_BUILD=1 WECHAT_PROJECT_PATH=<匹配封签工程> WECHAT_COLUMN_COMPONENT_PORT=9573`。默认三轮，`WECHAT_MIXED_ROUNDS` 可为 1–3。
- 原生计时工程：[build-wechat-component-timing.mjs](../build-wechat-component-timing.mjs)，以 `WECHAT_TIMING_BASE=<已封签工程>` 另建诊断，仅替换 app.js，不修改原工程或工具安装包。
- 同构建开关：[probe-component-grouping.mjs](../probe-component-grouping.mjs)，使用上述连接参数与计时工程，开关 100 个旧宿主后必还原。诊断结束已另行关闭计时工程并在原 9573 端口打开未插桩的修复候选；这不是编译错误恢复。
- 未解决的 `path undefined` 来源与排查优先级统一见 [PCR 当前定位](../../.agents/docs/evidence-status.md#组件首写与编译错误的当前定位)；不得借性能通过关闭该问题。
