# 点滴 · 项目工作台

一个组合式 TSX 功能示例：页面持有业务数据，普通函数组件管理行内状态，递归子任务与两个原生进度组件共同工作。

在仓库根目录运行：

```sh
npm run build:tsx-workbench
```

微信开发者工具导入本目录，将游客 AppID 替换为自己的有效 AppID。编辑源码时可运行 `npm run dev:tsx-workbench`，类型检查另运行 `tsc -p examples/tsx-workbench/tsconfig.json`。

## 可以体验的功能

- 输入任务、回车添加、空名称校验；编辑、取消、保存、删除与清空后重新添加。
- 完成统计、全部/待办/完成筛选、名称搜索与无匹配空态。
- 倒序保留每行操作次数和递归子任务状态；收起、筛选移除后重新挂载会重置局部状态，任务数据保留。
- 根进度卡片通过原生自定义事件完成下一任务；递归子任务的进度卡片拥有独立状态、具名/默认插槽和隔离样式。
- 异步加载建议，保留旧建议直至新请求成功；请求乱序时仅接受最后一次结果；支持失败重试和卸载取消发布。
- 项目概览页面读取同一工作台会话；返回保留原页面状态。

建议依次操作：编辑接口任务 → 切换设计任务 → 勾选深层“检查交互” → 倒序 → 再操作该子任务及其进度卡片 → 筛选/搜索 → 收起展开 → 查看概览并返回 → 清空并添加。

## 实现约定

`workspace.ts` 负责状态、派生筛选排序和异步请求序号；`home.tsx` 提供 Context；`TaskCard.tsx` 包含逻辑组件和递归 Branch；`progress.tsx` 是构建声明的原生组件。业务仍按 Solid 函数组件写法编写，没有 setup/definePage。

排序只改变派生视图顺序，避免用尚未结算的行快照覆盖业务字段。嵌套 `For` 显式按业务 id 绑定，使用 Solid 2 的行 accessor 签名。事件闭包通过 props/accessor 读取最新值。

递归传输仍有原生作用域，页面查询跨边界使用深层选择器。本示例的插槽、样式检查仅覆盖这里的组合，不能外推任意选择器或所有递归插槽布局。

## 自动验证

```sh
node --conditions=development --test tests/tsx-workbench.test.mjs
node --test tests/tsx-workbench.test.mjs
npm run check
npm run verify:tsx-workbench
node benchmarks/verify-wechat-tsx-workbench.mjs --glass --port=9591
```

Node 测试实际编译并执行页面/原生组件产物，覆盖组合行为、请求乱序/失败/卸载、在途背压、重复与迟到回调、旧事件失效。它不会模拟微信绘制或自动装配原生组件。

模拟器验证每次生成独立封签工程，记录原生文字、顺序、尺寸、引擎、视图 PID 和当前构建。测试插桩登记页面/组件宿主，在各宿主自己的原生查询作用域中读取 dataset，再显式调用 tap/input/confirm handler；原生组件的 triggerEvent 和递归 smrelay 继续走实际绑定。它不验证用户触摸是否能进入第一个 handler；初期 SDK/CDP 点击未触发编辑的失败记录仍保留。模拟器脚本使用仓库已有 benchmark AppID，仅限本地诊断，不修改本目录的游客配置。

当前两种引擎各 31 步通过，开发/默认模式完整检查各 110 项通过；原始证据、独立审计与剩余缺口见 [验收报告](../../benchmarks/results/tsx-workbench.md)。

模拟器完成后按输出的 `verification.json` 精确归档关闭：

```sh
node benchmarks/release-tsx-workbench.mjs <verification.json路径>
```

工具可能在打开下一工程时结束上一工程的自动化端点；此时可添加 `--control=<仍在线的本示例verification.json路径>`，从已核对构建的通道核查旧工程路径/PID。脚本只归档并关闭回执对应的工程；已退出的工程只核查离线状态。

2026-10-19已在REDMI K80 Ultra（Android 16、微信8.0.79）完成ADB系统输入与截图检查：31项视觉断言通过，2条快速输入完整性检查失败，整轮未通过；逐字数字、软键盘中文候选和确认正常。快速输入丢字的排查已于 2026-11-26 结束，不补写根因。见[安卓报告](../../benchmarks/results/tsx-workbench-android.md)。列表性能与进程内存见[性能报告](../../benchmarks/results/tsx-workbench-android-performance.md)，冷启动、FPS 和独立 JS heap 不再排期。系统输入不等于人工物理触摸。这里的建议服务是本地异步示例，模拟器测试会注入乱序结果和错误；这不是线上接口或完整 Solid 兼容性证明。
