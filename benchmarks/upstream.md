# Vue Mini benchmark 来源与对照口径

核查日期：2026-10-13。下列是上游实现及历史测试条件的源码核查，不是本项目的实机测试结果。

## 固定来源

Vue Mini [主仓库 README 的 Benchmark 链接](https://github.com/vue-mini/vue-mini#性能) 指向 `yangmingshan/mp-framework-benchmark`。本次读取的 benchmark 提交是 [`178c16cf51df77689b83f26c8f29fca78310cb2e`](https://github.com/yangmingshan/mp-framework-benchmark/tree/178c16cf51df77689b83f26c8f29fca78310cb2e)。其 README 声明：iPhone XR、iOS 17.5.1、微信 8.0.49，全程 100% 电量并充电，各项跑 3 次取均值，单位 ms；被测 Vue Mini 为 `1.0.0-rc.11`，Taro 为 `3.6.32`。这些是历史数据的条件，不代表当前版本和设备。[来源](https://github.com/yangmingshan/mp-framework-benchmark/blob/178c16cf51df77689b83f26c8f29fca78310cb2e/README.md)

关联实现的固定提交：

- [Vue Mini demo：`12ae56e51d1fc553f3a166dff30f562858cfd64f`](https://github.com/yangmingshan/vue-mini-benchmark/tree/12ae56e51d1fc553f3a166dff30f562858cfd64f)
- [Native demo：`c73b4276403a3d76c693145f5a19ee176b98b620`](https://github.com/yangmingshan/native-benchmark/tree/c73b4276403a3d76c693145f5a19ee176b98b620)
- [原作者计时代理：`41ba4f18119834405aecdd1f00784e25a2c17cfc`](https://github.com/hiyuki/mp-framework-benchmark/blob/41ba4f18119834405aecdd1f00784e25a2c17cfc/utils/proxy.js)

## 可复用的工作负载

页面包含可用券 `listData`、不可用券 `listData2` 和切换标记 `show2`，同一时刻只渲染一份列表。每券有 `{ id, type, city, limit, amount, valid, date }`，包含中文类型、城市、时段和日期。每个可见券是独立 `coupon-card` 原生组件。[数据](https://github.com/yangmingshan/vue-mini-benchmark/blob/12ae56e51d1fc553f3a166dff30f562858cfd64f/src/data.js)、[WXML 前身模板](https://github.com/yangmingshan/vue-mini-benchmark/blob/12ae56e51d1fc553f3a166dff30f562858cfd64f/src/pages/index/index.html)

| 场景 | 上游操作及状态 |
| --- | --- |
| 无后台列表，逐步新增 | 从空列表每次 concat 100 条，直到 1000 条 |
| 无后台列表，常用操作 | 1000 条 → 全删 → 新增 1000 → 第一条 amount++ → 所有 amount++ → shift 删除第一条 |
| 有后台列表 | 刷新后添加 1000 条不可见券，再重复上述新增及常用操作 |
| 大数据量 | 从空列表每次 concat 1000 条，直到 5000 条；再用 5000 条不可见券重复 |
| 切换列表 | 先添加 1000 条不可见券，再将 show2 翻转，触发组件树切换 |
| 局部组件更新 | 可见券数为 100、1000 时，切换某个 coupon-card 自身 selected boolean |
| 静态页面 | 大量静态文章节点，测导航/启动到 ready；不能用 Node 构造一个空 Page 代替 |

页面操作使用 Vue `ref`：新增替换数组，单项与全量更新直接修改深层对象，删除单项使用 `shift`。[页面实现](https://github.com/yangmingshan/vue-mini-benchmark/blob/12ae56e51d1fc553f3a166dff30f562858cfd64f/src/pages/index/index.js)。Native 修改后发送整个变化列表；切换只发送 `show2`，不是每次把两个列表全部发送。[Native 实现](https://github.com/yangmingshan/native-benchmark/blob/c73b4276403a3d76c693145f5a19ee176b98b620/src/pages/index/index.js)

## 计时边界与限制

页面操作在数据修改前调用 `getTime`。代理在 Page `onLoad`、Component `created` 中拦截 `setData`，每个实例记录在途调用数；该实例最后一个在途 `setData` 回调完成时计算 totalTime。它并不是所有子组件的全局完成栅栏。`setTime` 是最后完成那次调用的发送到回调时间。[代理源码](https://github.com/yangmingshan/vue-mini-benchmark/blob/12ae56e51d1fc553f3a166dff30f562858cfd64f/src/proxy.js)

局部选中场景有所区别：Vue demo 用 `watch(selected, ..., { flush: 'post' })` 测结束，Native 用组件 `setData` 回调。静态页面从 `setReadyStart` 到 `onReady`，仍在完成的 `setData` 回调可延长 readyEnd，1 秒定时器仅延迟显示结果，不计入结果。[Vue 组件](https://github.com/yangmingshan/vue-mini-benchmark/blob/12ae56e51d1fc553f3a166dff30f562858cfd64f/src/components/coupon-card/index.js)、[Native 组件](https://github.com/yangmingshan/native-benchmark/blob/c73b4276403a3d76c693145f5a19ee176b98b620/src/components/coupon-card/index.js)、[静态页](https://github.com/yangmingshan/vue-mini-benchmark/blob/12ae56e51d1fc553f3a166dff30f562858cfd64f/src/pages/static/index.js)

原始数据生成器使用 `Math.random`。新对照应保留字段和数量，改用同一确定性 fixture；同时把生成时间明确放在或放在计时范围外。Native full-list 和 path-patch 是不同基线，应分别命名。当前库与上游历史版本不同，不能把新数字与历史实机 ms 拼成速度倍率。

## 本项目对照建议

Node 可以比较生产运行时的页面/组件初始化、响应式更新到 mock `setData` 的逻辑层成本、调用次数与 `Buffer.byteLength(JSON.stringify(payload), 'utf8')`。它不包含微信跨线程传输、WXML 渲染、原生组件树以及设备差异，不能据此声称实机渲染性能胜负。保持相同 fixture、最终输出和生命周期；清空初始同步后测稳态；分别测列表整体替换与 store 深层原位修改。

在 mock 中，完成应同时满足所有 native 回调已触发、响应式任务已排空、最终视图数据与预期一致。加入延迟回调可验证合并和背压，但人为设定的延迟不应成为“更快”的依据。保留每次原始样本、预热次数、采样次数、顺序、Node/OS/CPU 版本与精确依赖版本。

本机只读检查发现微信开发者工具 `/Applications/wechatwebdevtools.app`，CLI 位于 `Contents/MacOS/cli`，`Info.plist` 中版本 `2.01.2510290`。这只说明可尝试开发者工具验证；不说明已登录、接口已开启或实机测试已完成。开发者工具结果也应与真机结果分开报告。
