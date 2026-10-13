# 微信开发者工具运行记录

2026-10-13，工具 Stable 2.01.2510290，基础库 3.16.2，`miniprogram-automator@0.12.1`，本地测试号项目。没有上传、发布或真机测量。

**功能渲染和真实事件验证通过；控制台错误原因与工具稳定性仍未关闭。**

## 本轮有效结果

- 最小原生控制项目通过：AppService 中 `ok=true`、`ping=pong`，实际 `#control` 节点 dataset/正宽高与模拟器截图已验证，见 [wechat-probe.json](wechat-probe.json)。
- 九组生产页面两轮各通过 264 次模型/实际 WXML 节点检查、75 次更新，包含 100/1000 个实际组件。两轮 24 个源码/依赖文件和 72 个产物哈希相同，数据分开保留。
- Native/Vue/Solid/Solid 数值列的真实选中与取消，加 Solid 两种表示的不可用券，共 10 次实际鼠标点击通过；没有用组件方法代替点击。
- 页面和组件最后原生 setData callback 时间、含静默栅栏的时间、调用数、字节、实际节点和截图分别保存。每场景仅 3 个样本，不推导真机或全面领先结论。
- 修复两个实验 adapter 的实例重开与旧回调隔离；10 项实验回归在开发/生产构建通过。公开运行时未修改。

完整报告：[wechat-render/README.md](wechat-render/README.md)，第二轮原始数据：[results.json](wechat-render/results.json)，第一轮归档：[wechat-render-first](wechat-render-first/README.md)。

## 自动化路径与限制

CLI 登录成功，测试号通过开发者工具“导入项目 → 测试号”取得，无需业务 AppID 或 AppSecret。shared/private project config 都固定 3.16.2，避免启动时 SDKVersion 缺失。

SDK 的 Page.* RPC 在本机超时；改用公开 MiniProgram.evaluate/App.callFunction 和原生 SelectorQuery。导航通过 callWxMethod 调用 reLaunch，再等待目标 onReady。SDK 跨上下文数组在 WXML 的 length 异常通过重置阶段 JSON 归一化解决，位于计时之外。已有工程应编译完成后再连接，避免采样与热编译重叠。

首轮 SDK exception 为空，但实际工具控制台有 6 条路由/渲染层错误。保留旧日志后清空控制台复跑，期间抽查均为 0 条错误。第二轮结果于 14:01:00 保存完成；14:01:22 工具日志记录 AppService webview 非正常退出并重启，随后工具 core 报 `Cannot set property 'handler' of undefined`，最终控制台审计中断。原因尚未定位，不能将新上下文的空控制台当作旧上下文无错误的证据。

详细错误、时间与工具日志摘录见 [console-audit.md](wechat-render/console-audit.md)。本次未完成长期稳定性、完整冷启动、内存或真机验收。

## 历史失败保留

此前游客 AppID 失败、基础库 v=undefined、最小 Native 的 Page.* RPC 超时等过程保存在 [旧状态记录](wechat-status.md.previous) 与 [旧预检结果](wechat-probe.json.previous)。[wechat-attempt.json](wechat-attempt.json) 仍是旧 runner 的失败记录，不作为性能结果；新 runner 是 `npm run benchmark:render`。
