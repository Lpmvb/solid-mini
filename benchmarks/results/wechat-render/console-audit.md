# 微信开发者工具控制台审计

环境：Stable 2.01.2510290，基础库 3.16.2，测试号项目，2026-10-13。

第一轮 264 个状态/节点检查和 75 个计时样本通过，SDK `exception` 列表为空。但完成后检查实际开发者工具控制台，发现 6 条错误、4 条警告，不能据此声称无错误。原始结果 `results.json` 保留该轮数据。

观察到的错误：

- 启动阶段 13:38:15：`routeDone with a webviewId 1 is not found`，随后一条 `SystemError (appServiceSDKScriptError)`。
- 两组渲染层错误（每组两条）：`Expected updated data but get first rendering data`，以及 `SystemError (webviewScriptError)`。控制台未显示这些条目的时间，尚不能确定具体框架或操作。

警告涉及 `getSystemInfoSync` 弃用和 HarmonyOS API 提示。

真实点击原生卡片后，节点的 `selected` 已验证 false → true → false，金额、列表模型、其他卡片均未改变。此前点击卡片容器/坐标未触发状态变化；点击可见卡片文字成功，不调用组件方法模拟点击。

后续审计在保存上述错误后清空控制台，逐项检查新增错误。

## 已编译工程复跑

在同一源码和 bundle 上，2026-10-13 13:56:11–14:01:00 再次完成整轮：264 次模型/实际节点检查、75 个计时样本、37 张自动截图均通过；SDK exception 仍为空。与首轮比较，24 个源码/依赖哈希及 72 个产物哈希全部一致。两轮样本分开保存，不混合计算中位数。

真实点击和功能组后、预热后、第二轮大列表采样期间，实际工具 AX 控制台检查均为 `Errors: 0`；复跑期间出现一条 `getSystemInfoSync` 弃用警告。没有在这些抽查中复现首轮六条错误，但这不是连续全量日志采集。

完成采样后，最后一次完整 AX 控制台审计超时；随后 SDK 9461 重连失败，工具项目重载，自动化入口消失。工具持久日志明确记录了 **14:01:22 AppService webview 非正常退出并重启**，随后工具 core 中出现 `Cannot set property 'handler' of undefined`。已抽取原文到 [console-tool-excerpt.log](console-tool-excerpt.log)。异常发生在结果于 14:01:00 成功保存后，不能删除已通过的功能/计时证据，也不能用该证据证明工具稳定性通过。

重载后的空 Native 页面控制台为 0 条错误、2 条平台警告；这是新上下文，不能用来替代旧上下文的最终审计。本轮没有找到原因，不能断定是 Solid Mini、自动化 SDK、工具版本、资源使用或 AX 读取触发。

结论：**功能渲染和真实事件验证通过；控制台错误原因及长时间工具稳定性仍未关闭。** 不据本次结果宣称生产验收完成，未做真机验证。
