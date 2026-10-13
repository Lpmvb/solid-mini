# 微信开发者工具控制台审计

环境：Stable 2.01.2510290，基础库 3.16.2，测试号项目，2026-10-13。

第一轮 264 个状态/节点检查和 75 个计时样本通过，SDK `exception` 列表为空。但完成后检查实际开发者工具控制台，发现 6 条错误、4 条警告，不能据此声称无错误。原始结果 `results.json` 保留该轮数据。

观察到的错误：

- 启动阶段 13:38:15：`routeDone with a webviewId 1 is not found`，随后一条 `SystemError (appServiceSDKScriptError)`。
- 两组渲染层错误（每组两条）：`Expected updated data but get first rendering data`，以及 `SystemError (webviewScriptError)`。控制台未显示这些条目的时间，尚不能确定具体框架或操作。

警告涉及 `getSystemInfoSync` 弃用和 HarmonyOS API 提示。

真实点击原生卡片后，节点的 `selected` 已验证 false → true → false，金额、列表模型、其他卡片均未改变。此前点击卡片容器/坐标未触发状态变化；点击可见卡片文字成功，不调用组件方法模拟点击。

后续审计在保存上述错误后清空控制台，逐项检查新增错误。
