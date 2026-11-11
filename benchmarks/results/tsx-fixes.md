# TSX 四项问题处理

2026-10-14 当前结论：初始化、返航验收器和补丁/共享运行时体积已修复并验证；历史微信 `path undefined` 的原始缺根来源仍未闭环。没有修改微信安装包或回填旧失败。

| 问题 | 改动与结果 | 范围 |
| --- | --- | --- |
| TSX 初始化 | renderer 已知路径直接进 bridge，移除第二层行 revision/connectList 投影；快照前去掉被祖先覆盖路径。1000 行首帧中位数 33.708 → 21.917 ms，约减少 35% | Node 同夹具/依赖、六对交错进程，每侧 96 新 VM，不含微信绘制 |
| 返航验收超时 | verifier 返回并等待事件 handler 的真实导航 Promise，再查路由/节点；十项一次完整通过 | 前进 RPC 1159 ms，返回 16 ms；没有增加等待预算，事件仍显式派发 |
| 补丁与包体积 | 1000 行单行补丁 104 → 73 B；应用导出使用集合裁剪，共享 runtime 121649 → 54667 B，约减少 55% | 示例总计 64257 B（无 map）；动态 namespace 使用回退全量，非上传包；首帧元数据未扁平化 |
| 旧 path undefined | 当前安装包增至 20 项对照，三种配置请求失效交错均丢弃过期值；返回浅拷贝不会被后修缓存自动修复 | 排除若干新版假说，不能替代旧 NW 故障时 main 返回值/backend raw 缓存来源与时序 |

## 证据与复现

- [初始化交错对照](tsx-cost-runs/2026-10-14T10-41-18-521Z-6e35c9d3/README.md)：同一当前 worker 实际执行前后归档；旧代码此次也约 34 ms，未重现历史 95.217 ms，不把该高波动数据作收益基准。原始样本、输入/产物哈希随附。
- [Node 三方和包体积分项](tsx-runs/2026-10-14T10-34-46-063Z-0f6f15e1/README.md)：两次独立应用构建字节一致，单行仅属性/文本叶路径，一次提交。
- [微信模拟器性能](wechat-tsx-performance-runs/2026-10-14T10-38-24-342Z-976e5ef4/README.md)：24 次挂载/72 次更新，全部真实 WXML 行节点、业务模型、在途上限和独立补丁重放通过，exception 0，恢复原工程身份。1000 行 TSX 首次 callback 117 ms / 91628 B / 1 次，单行 24 ms / 73 B；上轮为 124/26 ms，小幅差异不排除环境波动。不含完整冷加载/真机。
- [应用完整十项](wechat-tsx-app-runs/2026-10-14T10-32-57-572Z-5a22dc3d/verification.json)：属性、triggerEvent、slots、样式、状态隔离、挂卸、返航保留均通过。原只等路由和 setTimeout 方案的失败各自保留。
- [安装包实际模块的 20 项对照](wechat-compiler-artifact-runs/2026-10-14T10-41-18-482Z-f3780cc4/probe.json)、[REA 静态分析摘要](wechat-compiler-artifact-runs/2026-10-14T10-41-18-482Z-f3780cc4/rea-summary.json)：当前版本 2.02.2608080，安装包前后哈希一致，六个静态分析成员与探针哈希一致；服务依赖为桩，非原故障现场。

```sh
npm run check
npm run benchmark:projection:verify
node benchmarks/probe-tsx-cost.mjs 2026-10-14T10-00-36-746Z-a5b0b0c4 2026-10-14T10-34-46-063Z-0f6f15e1
node benchmarks/probe-wechat-compiler-artifact.mjs
```

[收尾来源核对及测试日志](tsx-fixes-audit-runs/2026-10-14T10-47-41-443Z-b2b4e5e5/README.md)：当前 Node、模拟器和应用记录的输入/产物/截图全部匹配；交错对照两臂封存产物匹配。核对不构成新测量。

完整 check 开发/默认各 85 项、类型与全部示例通过；扩展实验检查各 147 项通过。列表重排/Context/生命周期、迟到和重复 callback、失败恢复均保留回归；另加实际 CJS 符号解析、namespace 保守回退和 minified App/page 导出裁剪的执行验证。

## 尚未解决

旧错误的实参 `[undefined, '@babel/']` 已捕获，但缺根从哪里进入当时的 main/backend 边界尚无现场记录。旧堆栈是 NW 的 package.nw/core.wxvpkg，当前为 Electron app.asar，新版顺利运行或缓存保护不证明旧版已修复。当前普通缺根/配置读失败均补空串，只有注入非法 truthy 非字符串根才能在该 merge 复现 undefined，不能把注入当原始事实。下一次保留原失败窗口、原构建和端口，捕获 main 返回值、backend 缓存代次/来源、filter 捕获对象与时间；不通过盲目重开、换端口或修改工具制造“已恢复”。

真实输入和手机验收仍受已有环境约束；首帧元数据压缩、5000 行和组件 lists 模拟器覆盖、实验列/窗口集成及发布布局各自仍在 [PCR 待办](../../.agents/docs/work-plan.md#本轮执行与后续保留2026-10-14)。
