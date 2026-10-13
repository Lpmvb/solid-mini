# 微信渲染验证第一轮归档

> 历史测量归档：正文数值绑定当次输入与环境，不随复跑更新。源码漂移、覆盖面和新入口见 [性能证据现状](../../../.agents/docs/evidence-status.md)；复跑另开运行目录。

2026-10-13，开发者工具 Stable 2.01.2510290 / 基础库 3.16.2。

[results.json](results.json) 包含 264 次模型/实际 WXML 节点检查、75 个计时样本、37 张自动截图的哈希及源码/产物 SHA-256。检查通过，SDK exception 列表为空。

实际开发者工具控制台另外出现 6 条错误、4 条警告，见 [console-audit.md](console-audit.md)。不能将 SDK 异常列表为空理解为控制台没有错误。这一轮还包含启动/人工编译过程，未能从日志定位两组渲染层错误的具体操作。

首轮完成后执行的 10 次模拟器真实鼠标点击检查保存在 [ui-events.json](ui-events.json)，Native/Vue/Solid/Solid 数值列的选中与取消、Solid 两种表示的不可用券均通过。

此目录保留原始数据和截图。后续在已编译工程上完整复跑的报告位于 [wechat-render](../wechat-render/README.md)，两轮不混合计算性能中位数。
