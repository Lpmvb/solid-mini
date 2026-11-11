# 复杂 TSX 示例功能验收

2026-10-19：新增 [点滴项目工作台](../../examples/tsx-workbench/README.md)，两个页面、普通函数组件、递归子任务及两个原生进度组件组合运行。业务默认导出 Solid 函数组件，使用 Context、signal、memo、Show、For 和 createList，无 setup/definePage。本轮没有修改编译器或运行时。

## 结果

| 层级 | 结果 | 证据 |
| --- | --- | --- |
| 生成产物功能测试 | 新增 5 项契约，两种模式均通过 | [测试源码](../../tests/tsx-workbench.test.mjs) |
| 完整检查 | 开发/默认各 110/110，类型、原有示例及工作台构建通过 | [原始输出](tsx-workbench-completion-runs/2026-10-19T00-51-59-184Z-236c5b65/check-output.txt)、[源码快照与汇总](tsx-workbench-completion-runs/2026-10-19T00-51-59-184Z-236c5b65/completion.json) |
| exparser 模拟器 | 31/31 检查点，SDK exception 0 | [回执](tsx-workbench-runs/2026-10-19T00-48-24-766Z-597dba8f/verification.json)、[首屏截图](tsx-workbench-runs/2026-10-19T00-48-24-766Z-597dba8f/initial.png) |
| glass-easel 模拟器 | 31/31 检查点，SDK exception 0 | [回执](tsx-workbench-runs/2026-10-19T00-49-04-508Z-fc806e39/verification.json)、[首屏截图](tsx-workbench-runs/2026-10-19T00-49-04-508Z-fc806e39/initial.png) |
| 独立离线复核 | 62 检查点，源码/产物/截图哈希、文字/顺序/尺寸、引擎/路由/PID、背压及卸载通过 | [审计](tsx-workbench-audit-runs/2026-10-19T00-49-39-913Z-505883c8/audit.json) |
| 测试工程释放 | 两工程归档；原 UI PID 均退出，自动化端点均关闭 | [exparser](tsx-workbench-release-runs/2026-10-19T00-51-12-868Z-f47913a0/release.json)、[glass-easel](tsx-workbench-release-runs/2026-10-19T00-51-33-950Z-cc88c588/release.json) |

完整检查在原生验证之前执行，收尾保存原始输出和源码快照，没有把归档动作当成第二次执行。其后只调整原生验证/关闭脚本与文档；应用、编译器、运行时和测试源码未再修改。

## 覆盖的组合行为

- 表单空值校验、trim、confirm 添加、编辑取消/拒绝空名称/保存，清空后重新添加。
- 完成统计、全部/待办/完成筛选、搜索空态、倒序后的标题顺序和事件目标。
- 倒序保留每行操作次数及深层子任务局部状态；隐藏/筛选移除后重新挂载重置局部状态，业务任务保留；被移除节点的旧事件失效。
- 深层按钮经内部原生组件 relay 返回原页面；两个独立进度组件实际 triggerEvent，分别更新父级数据；根/递归位置的默认与具名 slot 文字、正尺寸及隔离背景通过。
- 异步 loading、最后请求优先、旧结果丢弃、错误与重试、保留旧建议；卸载后迟到结果不发布、不产生晚写。
- 概览读取同一会话、返回保留状态、reLaunch 卸载；每步回调排空，观察到的每个宿主在途 setData 至多一个。

Node 产物测试另覆盖同轮修改与排序、背压期间合并、重复/迟到 callback、原生组件独立 detach。模拟器不注入重复 callback，Node 不替代原生绘制和组件自动装配。

## 事件边界与失败记录

后续已补[安卓系统输入实测](tsx-workbench-android.md)：31项视觉断言通过、2条快速输入完整性检查失败，整轮未通过。软键盘中文候选/确认及主要组合行为有手机证据；快速丢字、设备性能和桌面SDK/CDP点击根因仍开放。下面描述本报告原模拟器轮次的边界。

最终模拟器脚本通过仅存在于封签夹具的插桩登记实际宿主，在宿主自己的原生查询作用域读取 dataset，然后显式调用 tap/input/confirm handler。原生组件 triggerEvent、递归 smrelay 及其父级绑定不被替换，因此验证的是进入首个 handler 之后的组合链路和原生渲染。

它不证明真实触摸、鼠标或键盘能进入首个 handler。早期 SDK tap/CDP 合成点击未打开编辑器，尚未确定原因；不能据此断言应用物理点击已坏或已修复。输入法、焦点/软键盘、真机、真实网络与持久化均未验收；建议服务仅为本地异步示例。

7 次原生失败仍为 failed，列表及错误见 [收尾回执](tsx-workbench-completion-runs/2026-10-19T00-51-59-184Z-236c5b65/completion.json)。包括游客 AppID CLI 拒绝、作用域前缀查询错误、异步表达式序列化错误和点击未触发编辑；未拼接为成功步骤。两次收尾关闭探针因旧端点已断开、旧目标不在快照而退出；后续从在线控制工程按原回执确认旧工程 UI PID 已退出，再关闭仍在线的 glass 工程。失败回执不改写。

## 使用与后续

运行 `npm run build:tsx-workbench`，微信工具导入 `examples/tsx-workbench/` 并配置自己的 AppID。操作路径见示例 README；`npm run dev:tsx-workbench` 提供 watch，类型检查另行运行。

本报告关闭的是固定组合在模拟器显式handler派发下的检查门槛；一般递归 slot/样式/选择器透明性和任意深度兼容仍开放。后续安卓已连接并有系统输入证据，但发现快速输入丢字，下一步先定位和修复该问题，再补设备性能。TSX/WXML 性能差距继续依据 [正式基准](upstream-tsx.md) 跟踪，本轮未重测性能。
