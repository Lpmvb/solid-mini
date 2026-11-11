# Native / Vue Mini / Solid WXML / Solid TSX 同协议对比

> 2026-11-10：下文是10月18日源码的正式结果。此后renderer与编译器已改（原生组件固定根由WXML绘制等），TSX数字不再代表当前源码；当前只有非正式的三臂诊断（[首轮](upstream-arms-probe-runs/2026-11-10/README.md)、[列表续篇与最新数字](upstream-arms-probe-runs/2026-11-10-lists/README.md)），基准TSX页面也已改用keyed行；正式四组复测待做。

当前递归模板修正及基准文章转换后的四组正式结果已完成：564条记录，576次动态与12次静态核对，异常与RPC恢复均0。创建1000行、整表更新、4000→5000行追加的TSX/WXML为1.20/1.45/1.37倍，尚未全面同速。本轮主要修复呈现正确性，不把跨轮均值差称为该修正的提速。

## 当前同轮结果

| 操作（三轮均值ms） | Native | Vue Mini | Solid WXML | Solid TSX | TSX/WXML |
| --- | ---: | ---: | ---: | ---: | ---: |
| 清空后创建1000行 | 161.0 | 229.3 | 229.0 | 274.7 | 1.20倍 |
| 1000行全部金额更新 | 56.0 | 69.3 | 64.3 | 93.3 | 1.45倍 |
| 4000→5000行追加 | 398.3 | 456.0 | 454.3 | 622.0 | 1.37倍 |
| 1000行单项更新 | 54.3 | 64.7 | 60.0 | 30.7 | 0.51倍 |
| 1000行删除一项 | 62.0 | 62.7 | 60.7 | 81.0 | 1.34倍 |

[全部188个均值格及原始三轮](upstream-tsx-runs/2026-10-18T13-28-27-430Z-0dac4e0a/README.md)、[原始提交轨迹](upstream-tsx-runs/2026-10-18T13-28-27-430Z-0dac4e0a/results.json)、[独立审计](upstream-standard-audit-runs/2026-10-18T13-54-02-260Z-e5528b63/audit.json)、[原始编排回执](tsx-template-boundary-formal-runs/2026-10-18T13-28-03-865Z-df8659b9/rerun.json)、[独立审计及关闭恢复回执](tsx-template-boundary-formal-recovery-runs/2026-10-18T13-54-01-890Z-8bd30047/recovery.json)。旧轮次原样保留，不拼接样本或覆盖失败。

## 改动与成本边界

业务保持普通Solid函数组件、TSX、Show/For、响应式store和原生组件。当前编译器保留标量文字短路、0与空文字、override、复杂子树回退；相邻数组组只展开传输投影。跨命名模板重入时增加内部原生组件，逻辑owner/key/状态/事件/清理仍由原renderer持有；无重入路径没有额外原生实例。

[四个原生工程各8步独立审计](tsx-template-boundaries-audit-runs/2026-10-18T13-26-25-379Z-c2b89b82/audit.json)通过exparser/glass-easel递归、默认引擎直接递归和不同模板嵌套，涵盖视图合成触摸经过原生绑定与多层relay、重排叶更新、移除/隐藏重建及卸载。它不是任意深度、递归slot/样式等价性或物理输入验收；内部virtualHost/shared组件仍有id与原生查询作用域。

目标setData前和callback分段如下；前段不是纯JS自耗时，后段包含宿主等待，不能据此命名SDK内部算法。调用数和字节包含页面与子组件全部setData。

| 操作 | 目标setData前ms | setData→callback ms | TSX调用数 | TSX载荷B | WXML载荷B |
| --- | ---: | ---: | ---: | ---: | ---: |
| 清空后创建1000行 | 19.7 | 255.0 | 1001 | 166844 | 125816 |
| 1000行全部金额更新 | 15.3 | 78.0 | 1 | 125857 | 107849 |
| 4000→5000行追加 | 26.3 | 595.7 | 1001 | 667976 | 556024 |

编译短路此前两次独立同载荷诊断使整表更新减少7.6%和5.9%，不将该历史A/B当作本轮递归修正收益。[当前生成WXML CPU采样与未采用候选](tsx-optimization-investigation.md#当前增量递归边界文章一致性与采样)分别保留原始源码边界，采样窗口不参与正式排名。

## 协议与验证

沿用用户指定上游7段历史、固定随机种子、三轮轮换和算术平均；无预热剔除、裁剪或重试。无原生提交的隐藏操作耗时null，不当作0ms。Date.now从业务入口到最后一个目标setData callback，全部回调排空与两次quiet nextTick在计时之外。

正式轮次核对完整模型、逐行原生组件props、节点数量、正几何和class，没有直接读取全部正式历史的原生文字/顺序。专项原生文字、值域和递归验收不冒充全部正式历史或物理输入。Native/Vue/WXML共享原上游模板；TSX由真实编译器生成同业务结构。基准文章转换保留行内边界空格，[独立DOM审计](tsx-static-dom-audit-runs/2026-10-18T12-46-48-799Z-0a4c7373/audit.json)核对innerText及全部58元素几何/标签/id/class相同；原始格式textContent有差异，不主张PNG逐像素相同。原文章审计早于递归修正，不用其旧动态产物桥接证明新编译器；现已另建封签新工程，通过[当前源码的58元素与文字验收](tsx-current-static-acceptance-runs/2026-10-18T14-01-23-862Z-3ecaeb1e/acceptance.json)。

Apple M2、Node v24.22.0、Vue Mini 1.2.16、Solid 2.0.0-rc.14；微信工具/SDK与完整环境见原始结果。正式运行请求SDK默认组件配置，未捕获双端引擎身份；专项递归验收单独捕获两种引擎。本报告是模拟器和程序派发，不是真机、物理触控或历史iPhone XR复现。

[完整npm check](public-runtime-checks-runs/2026-10-18T13-55-35-635Z-d71322e4/checks.json)开发/默认各105项、类型及示例构建通过；[完整兼容回归](tsx-compatibility-checks-runs/2026-10-18T13-55-35-637Z-d5b29c3f/checks.json)各444项。正式编排另跑上游协议测试的两种条件，并独立审计源码/产物与每步业务证据。

Hello World全部必需文件：Native 192 B、Vue 23646 B、Solid WXML 46187 B、Solid TSX 54518 B。前三组为5文件，TSX为9文件，包含shared minified vendor和生成的3个递归helper文件；helper JS当前未随minify压缩，全部实际字节均已计入。source map不计入，与其他臂一致。这不是gzip、上传包或启动时间。TSX较递归修正前53205 B增加1313 B（2.47%），属于兼容能力的成本。

正式运行恢复原自有诊断工程后，按精确路径/构建身份[归档关闭](wechat-all-authorized-release-runs/2026-10-18T13-54-05-061Z-e392fdb8/release.json)，最终项目窗口0；[恢复回执](tsx-template-boundary-formal-recovery-runs/2026-10-18T13-54-01-890Z-8bd30047/recovery.json)complete。首次审计仍写死6项测试，新增文章回归后实际7项全通过，被旧断言拒绝；原编排和审计failed保留。审计器现按实际静态测试名和完整成功汇总核对，另有3项回归防止缺项/跳过/错误汇总；新审计通过，原始测量未重跑或改写。

最后补验也已结束：[双引擎深层递归](tsx-template-depth-audit-runs/2026-10-18T13-59-04-216Z-4520f9a6/audit.json)通过额外16/8层包装（17/9个实际传输边界），[当前文章工程最终归档关闭](wechat-all-authorized-release-runs/2026-10-18T14-01-37-561Z-d5596c8f/release.json)确认窗口0。

## 剩余工作

最高优先级仍是TSX创建、密集更新及大列表相对WXML的差距；本轮未获得新的可合入性能优化。生成脚本采样说明模板额外工作，但不能把全部差距归因于单个表达式；禁用校验、拆分分支、回退条件传参和空override候选均未采用。递归slot/样式/查询与更深层级验收、helper/vendor体积、Inspector/历史身份/path/内存及设备仍见[优先级清单](../../.agents/docs/work-plan.md#当前剩余工作的优先级)。

本报告为AI整理，未经人工vouch。递归修正前的[报告副本](tsx-template-boundary-formal-runs/2026-10-18T13-28-03-865Z-df8659b9/previous-upstream-tsx.md)和各原始运行保持不变。
