# 记录地图

- Solid 2 RC.14除SSR/DOM外的核心支持、异步边界与平台差异 → [支持矩阵与示例](../../docs/solid2-compatibility.md)、[架构判断](architecture.md#solid-2-非-dom-核心适配)、[组合回归](../../tests/solid2.test.mjs)、[导出与共享引擎](../../tests/tsx-runtime-usage.test.mjs)。新增能力尚未复测微信模拟器/真机与性能，旧安卓输入问题继续暂停。
- 可独立导入的Solid 2交互Demo → [solid2-lab运行与操作](../../examples/solid2-lab/README.md)、[页面源码](../../examples/solid2-lab/src/home.tsx)、[四项交互回归](../../tests/solid2-lab.test.mjs)；本地模拟服务展示异步重试、乐观回滚、列表身份、Reveal与lazy，无输入排查，原生验收仍待执行。

本项目位于 `~/ai-code/solid-mini/`，是可独立打开的代码项目（原先从 `~/Documents/Codex/2026-06-16/raft-daemon-pm2-log/` 迁移而来）。记录与代码同根，链接路径都相对本目录。

**未标记的记录草稿都是 AI 累积，未经人工确认，可以自由质疑。** 人工确认后在对应位置加 `[VOUCHED @handle YYYY-MM-DD]`。

## 意图与范围

- 这个项目想成为什么、当前边界、以及明确没做的事 → [solid-mini/README.md](../../README.md)（首段：Solid 2 响应式 + 原生 WXML/WXSS，无 DOM renderer、TSX 首个切片已实现、未发布）；所以没有单独的 `intent.md`。
- 为什么选这个 Solid 版本、上游源码调研 → [solid-mini/docs/research.md](../../docs/research.md)
- 技术选型与不可引入的东西 → [technology-stack.md](technology-stack.md)

## 代码结构

- 面向开发者的中文入门与编码注意事项 → [docs/usage.md](../../docs/usage.md)：仓库内最小项目、Solid 2异步提交与For参数、props/事件读取、输入未修复边界、原生组件注册、异步清理及构建限制；API细节与证据继续链接原有README/TSX文档，不另立实现裁决。
- 运行时单元与边界（bridge、list、json、runtime 各自负责什么）→ [architecture.md](architecture.md)
- 公开 API 用法（`definePage` / `defineComponent` / 声明列表 / hooks） → [solid-mini/README.md](../../README.md)
- Solid 风格 TSX 的写法、构建、能力与剩余边界 → [docs/tsx.md](../../docs/tsx.md)；实现 → [compiler/index.mjs](../../compiler/index.mjs)、[src/renderer.ts](../../src/renderer.ts)；Node 契约 → [tsx.test.mjs](../../tests/tsx.test.mjs)；微信首个切片 → 7 次原生节点核对〔已清理〕
- 可导入微信工具的中文 TSX 示例“点滴” → [运行与文件说明](../../examples/tsx/README.md)；仅本示例的视觉约定 → [DESIGN.md](../../examples/tsx/DESIGN.md)；带样式、派生组数与重置的 9 次原生核对及截图〔已清理〕
- P1 TSX 任务列表、For 签名、单行补丁与验收缺口 → [任务示例](../../examples/tsx-tasks/README.md)、[视觉约定](../../examples/tsx-tasks/DESIGN.md)、[生成产物回归](../../tests/tsx-list.test.mjs)、14 次原生核对〔已清理〕；当前优先级 → [work-plan.md](work-plan.md#当前剩余工作的优先级)
- TSX 原生组件、多页面共享引擎、watch、原始 map 与诊断 → [应用示例](../../examples/tsx-app/README.md)、[视觉约定](../../examples/tsx-app/DESIGN.md)、[应用契约](../../tests/tsx-app.test.mjs)、[构建边界](architecture.md#tsx-原生组件与应用构建)；当前 完整十项成功〔已清理〕，导航 Promise 教训见 [gotchas](gotchas.md#tsx-编译与验证)
- 运行时实现 → [src/runtime.ts](../../src/runtime.ts)、[src/binding.ts](../../src/binding.ts)、[src/bridge.ts](../../src/bridge.ts)、[src/list.ts](../../src/list.ts)、[src/json.ts](../../src/json.ts)
- 复杂 TSX 工作台的表单/递归/Context/原生组件/异步/跨页组合 → [示例与运行](../../examples/tsx-workbench/README.md)、[5 项产物契约](../../tests/tsx-workbench.test.mjs)、[双引擎各31步报告](../../benchmarks/results/tsx-workbench.md)；完整公开检查在设备夹具编译修正后各111项。[安卓系统输入实测](../../benchmarks/results/tsx-workbench-android.md)31项视觉断言通过、2条快速输入完整性检查失败，整轮未通过；丢字归因与修复按用户要求暂停；[设备性能及进程内存](../../benchmarks/results/tsx-workbench-android-performance.md)已有实测，冷启动/FPS/独立JS heap未覆盖。[组合与验证教训](gotchas.md#复杂工作台的组合与验证)。
- 回归测试 → [tests/runtime.test.mjs](../../tests/runtime.test.mjs)、[tests/list.test.mjs](../../tests/list.test.mjs)；组件局部首写、挂起与错误隔离 → [tests/component-initial.test.mjs](../../tests/component-initial.test.mjs)

## 性能与基准

- 2026-11-10 TSX对Vue Mini：原生组件固定根由WXML绘制首帧及renderer热路径 → [机制与取舍](architecture.md#固定根由wxml绘制)、[模拟器三臂诊断与阴性对照](../../benchmarks/results/upstream-arms-probe-runs/2026-11-10/README.md)、[教训](gotchas.md#模拟器对照与模板成本2026-11-10)。43格中34格快于Vue；整表更新、删除一项、全部删除、选中仍慢。快速入口：`node benchmarks/probe-upstream-arms.mjs`（模拟器）、`node benchmarks/run-upstream-logic.mjs` / `run-component-lifecycle.mjs`（Node逻辑线程）。非正式封签运行，真机未测。
- 2026-11-10 续 keyed单属性原生行编译为列表绑定、行包装定位、惰性props → [机制与已排除方案](architecture.md#无状态原生行是数据)、[交叉对照与最终三臂结果](../../benchmarks/results/upstream-arms-probe-runs/2026-11-10-lists/README.md)、[契约](../../tests/tsx-keyed-rows.test.mjs)；43格中39格快于Vue Mini，诊断探针非正式封签，未测真机。
- 2026-11-10 Solid 2能力与新快路径（keyed行绑定、惰性逐属性signal、固定根）的组合验证 → [支持矩阵](../../docs/solid2-compatibility.md)、[5项组合契约](../../tests/solid2-surface.test.mjs)；仅Node VM，未复测模拟器/真机；部分转出API只核对导出存在。

- 基准体积、历史数据清理及可复核范围 → [当前清理说明](../../benchmarks/README.md#结果体积与历史明细清理)、[2026-10-20清理清单](../../benchmarks/results/benchmark-history-cleanup-runs/2026-10-20T08-36-00Z/cleanup.json)。8.2G降至约372M；用户明确要求删除历史数据，旧成功/失败/中断明细、源码副本与临时备份已删除；只保留历史简报/运行状态及当前正式基准、安卓报告直接引用的16个完整运行。旧链接不保证有效，历史审计不代表清理后仍可重放，遗留问题不因此关闭。依赖旧录制的部分实验回放需重新采集材料，后续应拆成独立最小夹具。

- 安卓真机列表/复杂工作台性能、挂卸进程内存与输入暂停边界 → [设备报告](../../benchmarks/results/tsx-workbench-android-performance.md)。两轮500操作、60快照、436原生列表核对完成；按id保留行使1000行更新179.37→59.51 ms，同轮原生36.85 ms，仍1.62倍，创建/清空未改善。共享进程PSS/RSS不等于Solid独占内存，输入丢字及旧预览闪退暂停未解决；无属性native空对象WXML已修复，公开check各111项。

- 当前源码文章收尾及最终窗口状态 → [新工程58元素/文字验收](../../benchmarks/results/tsx-current-static-acceptance-runs/2026-10-18T14-01-23-862Z-3ecaeb1e/acceptance.json)、[最终归档关闭，窗口0](../../benchmarks/results/wechat-all-authorized-release-runs/2026-10-18T14-01-37-561Z-d5596c8f/release.json)；[具体深层递归双引擎验收](../../benchmarks/results/tsx-template-depth-audit-runs/2026-10-18T13-59-04-216Z-4520f9a6/audit.json)，不外推slot/样式/任意深度。

- 当前跨模板递归修正、静态文章一致性、CPU采样与未采用候选 → [增量调查](../../benchmarks/results/tsx-optimization-investigation.md#当前增量递归边界文章一致性与采样)；[内部原生边界与作用域限制](architecture.md#tsx-递归模板传输边界)。四个原生工程各8步通过，公开检查各105、兼容各444；当前四组正式创建/整表/大列表为WXML的1.20/1.45/1.37倍，仍未全面同速；数字见[正式报告](../../benchmarks/results/upstream-tsx.md)，更早数字均保留原源码边界。

- 订阅校验/文字分支/回退传参的继续隔离 → [三个各63样本的单因素结果](../../benchmarks/results/tsx-optimization-investigation.md#订阅验证与模板依赖的继续隔离)。禁用校验只能作受限域参照，分支拆分无收益，条件传参使最大追加变慢；50项原生值域/恢复通过，均未合入。该诊断阶段生产与正式计时不变；随后已有CPU采样及递归修正，当前范围见增量调查，不能把两侧都发整表归因为TSX独有问题。测试窗口已归档关闭为0。

- TSX/WXML继续排查、编译优化与正式计时 → [本轮报告](../../benchmarks/results/tsx-optimization-investigation.md)、[四组正式结果](../../benchmarks/results/upstream-tsx.md)。递归修正前，相邻动态组修正与标量文字编译优化已完成四组三轮正式复测：564条记录、576动态与12静态核对，异常/恢复0；创建1000行、整表更新、大列表追加的TSX/WXML分别为1.22/1.47/1.31倍，尚未全面同速。两次独立同载荷A/B中，整表更新减少7.6%和5.9%，创建和最大追加无一致收益。46项原生值域与13产物等价核对通过，该阶段公开检查各101项、兼容各440项；动态组双引擎验收及旧阴性结果各保留边界。

- API保留导出、实际更新/卸载和gzip体积 → [当前五组结果](../../benchmarks/results/size-runs/2026-10-17T08-55-59-690Z-13037441/README.md)。基础Solid 55908 B/gzip20551 B、列表60066/22063 B、全量60749/22317 B；与最小业务tree-shaking分开，不用旧API版本差值归因本次拆分。

- Hello World最小业务体积分解与内部列表依赖拆分 → [依赖边界](architecture.md#关键判断以及为什么在那里)、原始同配置对照〔已清理〕：Solid 48452→46187 B（-2265 B，4.67%），Vue/Native不变，完整公开check已归档；不是启动/TSX/设备收益。

- Inspector轻量路由候选、异常恢复与就绪等待者边界 → [启用与回退](inspector-rollout.md)。默认关闭，固定统计字段，无逐消息载荷/事件记录；旧诊断包装不晋级默认。就绪未完成拒绝恢复，文档/所有权改变拒绝错误完成。9572原失败保留归档（窗口已授权关闭）；轻量9575公开消费者75项与9576原生录制回放组合均已独立审计，9578显式恢复双页/所有权与9579显式环境门槛、作用域取消、IB未转交请求取消已独立审计；真实导航、完整IDE与默认性能仍待验收。

- 当前公开运行时与PC13组合 → [当前组合](../../benchmarks/results/high-priority-followup.md#公开运行时与pc13组合)、[性能报告](../../benchmarks/results/inspector-route-performance.md)、[启用与回退](inspector-rollout.md)。75项消费者/取消审计及双页显式恢复通过；两项目反向顺序288正式样本仅覆盖原观察开关false，完整IDE/观察开启/自动导航与默认启用待验收。完整实验回归各440项，全部项目已归档关闭，当前窗口0。

- 录制回放的完成见证与消息代理、输入陷阱 → [候选成功与完整兼容边界](../../benchmarks/results/high-priority-followup.md#录制回放的完成见证与生命周期)。9569/9570分别按精确单窗口授权归档释放，原反例保持failed；新9571显式三方法输入候选在真实SDK实例/闭包上通过单次录制、单次回放和异步排空/精确恢复，四个complete job、PID不变、exception=0，独立审计通过。成功夹具释放后为14项目，当前容量见上一条公开组合记录；共31项针对性保护，当轮相关回归〔已清理〕开发/默认各379/379，非完整npm check。仅原生WXML诊断门槛关闭，默认性能/启用安全回退、PC13/公开运行时组合及完整IDE/物理输入仍开放。

- 当前实际消费者与IB缺口 → [默认57项与glass诊断适配72项](../../benchmarks/results/high-priority-followup.md#实际消费者验证与ib就绪缺口)。公开业务通道与完整行投影独立审计通过，glass新增IB/PC10已在线验收，临时适配精确恢复原pending Promise；默认SDK仍未修复或启用。用户授权仅释放9550旧准备失败窗口，已归档完成；其他旧现场保留。原生WXML输入候选已通过；下一项PC13/公开运行时组合、安全回退与稳定性能。

- 当前六槽直接绑定与PC13路由候选 → [实际绑定及关闭/开启/关闭对照](../../benchmarks/results/high-priority-followup.md#实际监听器绑定与pc13路由对照)。9549同构建/PID三轮共126步、183000宿主身份及1386份checkpoint独立审计通过，每轮精确恢复六原引用、原命令表和开关。5000行安装/显示较两轮关闭均值减少18.5%/25.0%；为插桩顺序诊断，候选未部署，默认稳定性能未修复。相关回归各341/341；实际消费者及动态样式见上一项；默认启用、安全回退及稳定性能仍待验收。此前[真实载荷/空回调](../../benchmarks/results/high-priority-followup.md#真实载荷与逐监听器分段)及[上下文/清理教训](../../benchmarks/results/high-priority-followup.md#执行上下文与跨桥复制微基准)保持可查，9547重入绑定失败现场不复用。
- 当前完整视图分段与中间归档 → [42步及420份checkpoint验收](../../benchmarks/results/high-priority-followup.md#完整视图分段与中间归档验收)。独立新工程9547的业务/属性/回复/FIFO/交付/六份CPU及恢复通过；5000行安装/显示8608/8404ms，尾请求至首确认1129.7/1186.5ms。[分发安装包与运行时全文对应](../../benchmarks/results/high-priority-followup.md#消息分发的安装包对应与未知帧)已核对，未见shift队列；未知帧与默认稳定性能未解决。终版相关回归各332/332。
- 9546原36步后核对超时与失败前缀 → [失败边界](../../benchmarks/results/high-priority-followup.md#视图采样对齐与核对超时)。失败保持失败、现场未复用；只读捕获时原目标/PID不变、5000行且pending为0，不倒推故障时状态。读取已细分phase并先归档再继续。
- 历史强索引保留及显式释放对照 → [索引与消息交付](../../benchmarks/results/high-priority-followup.md#回复批次间隙与历史调试索引保留)。约198万脱离节点、显式GC后堆差约1.81GiB；两轮各42步与独立控制审计通过。属于顺序诊断，清理后5000行仍约10秒，不是默认SDK修复。

- 当前视图请求到达与帧回调、队列/交付剩余边界 → [最新计时与审计](../../benchmarks/results/high-priority-followup.md#视图渲染请求到达与帧回调边界)。42步/30647请求回调及完整FIFO通过；相关回归各321/321。5000行视图请求跨度1.30/1.26秒，尾请求至首确认1.13/1.28秒，逻辑端仍有秒级等待；默认稳定性能尚未修复。

- 逻辑消息队列与视图重渲染触发 → [队列独立分析](../../benchmarks/results/high-priority-followup.md#逻辑消息队列与视图触发边界)。42步/1129475帧FIFO与ID生命周期重放通过；5000行单批约29.25万帧发送返回后仍等5.30/6.34秒，下一步测视图backend.render到达和帧回调。

- 当前请求/确认计时及逻辑队列定位 → [最新证据](../../benchmarks/results/high-priority-followup.md#渲染请求与确认发送计时)。42步独立审计、相关回归各315/315；5000行最后请求至首回调仍等待6.52/5.33秒，下一步隔离入队/实际发送和视图触发，性能修复未完成。

- 渲染确认开关三轮对照及干预未生效的边界 → [确认微任务合并](../../benchmarks/results/high-priority-followup.md#渲染确认微任务合并的实际边界)。同构建/PID/源码三轮各42步及独立业务/消息/属性/查询分析通过，相关回归各310/310；5000行每步5002次确认发送完全未减，不能据此排除确认成本或列为性能修复。下一项先补产生/发送及请求队列、分发时间边界。

- 查询等待与同步原生样式读取已分开，测量操作和后续节点核对另有消息边界 → [查询/样式分段](../../benchmarks/results/high-priority-followup.md#伪元素查询等待与原生样式分段)。两轮各42步及独立重放通过，最终相关回归各305/305；5000行各20000次查询等待中位数约6.8/8.0秒，实际同步样式读取远小于总callback。操作内另有5002条渲染确认，10001条布局查询属于后续核对；继续隔离分发/排队因果，未取得性能修复。

- 5000行首装三端采样、伪元素回复合并的阴性对照及剩余关键路径 → [首装采样与回复合并](../../benchmarks/results/high-priority-followup.md#首装采样与伪元素回复合并)。6份CPU调用树独立分析、两轮各42步业务/消息重放通过；每次安装/显示的20000条回复合为40次发送，callback仍9–10秒。不能列为性能修复或据此认定IPC发送次数是主因。下一项继续实际查询和更新确认分段，默认性能/消费者/安全回退仍开放。

- inspector候选的公开组件/内部lists/原生同形组件、带组件跨页和完整身份归档 → [组件与跨页验证](../../benchmarks/results/high-priority-followup.md#inspector-候选的公开组件与跨页验证)。三轮各42步、183200宿主见证和220213次属性尝试独立核对；公开列表轮另有4项候选持续启用的跨页检查。首装/显示仍约9秒，真实消费者、启用/回退及默认稳定性能继续开放。

- inspector重复属性通知的控制对照、过滤候选及落地缺口 → [属性通知因果对照](../../benchmarks/results/high-priority-followup.md#inspector-重复属性通知的因果对照)。两轮各42项和164781次属性尝试独立重放通过；5000行结构步骤过滤约0.33–0.35秒，恢复原分发后约11–12秒。属性表等价不代表事件流等价，安装/显示仍慢，SDK默认未改。后续[缓存v2生命周期/代际及最终代码验证](../../benchmarks/results/high-priority-followup.md#inspector-属性缓存生命周期与代际验证)已补平铺删除、重置/模式、并发文档和弱引用回收；组件及显式reLaunch见上方新证据，消费者及稳定性能仍待验收。

- inspector子节点重复遍历的诊断候选、真实消息语义及剩余慢步骤 → [三轮运行/独立审计](../../benchmarks/results/high-priority-followup.md#inspector-子节点遍历候选与真实消息核对)。同构建/PID每轮42项通过，24436条插入/删除消息独立核对；5000行install原实现18617ms、候选4868ms，单样本顺序诊断不作稳定收益估计，结构步骤仍11–13秒。候选未部署SDK或公开运行时，默认性能未关闭。

- glass-easel下TSX For列表重排、叶补丁、卸载后旧事件失效、空态重建 → [十四步运行及独立审计](../../benchmarks/results/high-priority-followup.md#tsx-for-列表兼容性补齐)。小型TSX应用/列表候选功能门槛已通过；默认SDK稳定性能、默认启用/回退和真机仍待验收。

- 最新TSX应用glass-easel兼容、十步双端身份与诊断句柄修复 → [结果与限制](../../benchmarks/results/high-priority-followup.md#tsx-原生兼容性与引擎诊断传输)、独立离线审计〔已清理〕。开发/默认相关回归各236/236；For/列表功能已另项补齐；默认SDK稳定性能与默认启用方案仍待做。旧失败目标本轮已不在快照，先前现场描述仅为历史。

- SDK随机ID覆盖两端映射的证据、显式单页glass-easel候选与默认兼容缺口 → [来源与实际引擎](../../benchmarks/results/high-priority-followup.md#逻辑端-id-来源与实际引擎选择)、[完整候选矩阵](../../benchmarks/results/high-priority-followup.md#完整引擎候选矩阵通过与剩余性能问题)。
- 5000行慢样本、显式逻辑观察控制与最新完整对比 → [显式OFF正式复测](../../benchmarks/results/high-priority-followup.md#显式逻辑观察关闭的完整矩阵)：1053样本/1599校验、4551原始任务重放、52页面恢复及两层审计通过，本轮callback/componentCallback最大6064ms；默认SDK稳定性能仍待验收。当前实验回归开发/默认各214/214。
- 诊断失误、窗口上限、运行中输入冻结与退出归因边界 → [诊断输入教训](gotchas.md#实际引擎与诊断输入边界)、[四腿封签失败与后续控制](../../benchmarks/results/high-priority-followup.md#平铺顺序对照与窗口上限)；历史失败保持原状态。

- 双表 10000 行的当前处理：原 WXML 单次虚拟元素计数 >=16000 抛错并挂起原生回调；拆为两个原生展示子组件，父组件业务/共享 bridge 不变，42 项及实际 5000+5000 行 DOM 通过。旧 exparser 十三臂在 99 正式样本/645 核对后捕获 2781/4356 原生 ID 冲突，仍失败；上述新 glass-easel 完整矩阵另存，不回填旧结果 → [修复与证据](../../benchmarks/results/high-priority-followup.md#双表渲染限制与组件拆分修复)、独立审计〔已清理〕、[历史栅栏、组件前缀及 AGENTS 更正](gotchas.md#双表与历史产物验证)。稳定性能、默认兼容方案及真机仍未完成。

- 2026-10-15 新自然反例：255/3261 宿主共享 SDK 原生 ID，作用域查询错指但实际 5000 行 DOM 全正确；DOM inspector 保留卸载节点，另有控制台消息强持有，清控制台释放约 99 MiB，固定同代 12 批查询清理后最终堆增量 +1344 B。显式调试记录控制已接入完整矩阵，实际验证与失败分开记录；9515 死视图和 9516 冲突现场均保留，尚无 SDK 部署修复或稳定耗时修复 → [最新报告](../../benchmarks/results/high-priority-followup.md#控制台保留与显式基准环境控制)、七万条独立审计〔已清理〕、[现场与诊断教训](gotchas.md#大列表身份与耗时诊断)。早先 161 批/805000 条阴性见证仍保留各自范围。

- 本轮高优先级问题：身份校验/反例归档已实现，126 项模拟器验收；SDK ID 覆盖机制已复现，历史归因仍开放；99 项耗时分段、198 项分组对照、423 项可选引擎实验均完成，尚无稳定耗时修复 → [结论与数据](../../benchmarks/results/high-priority-followup.md)、独立总审计〔已清理〕。默认引擎未改，旧失败不关闭。
- TSX属性直读、根/For内联及紧凑投影 → [架构](architecture.md#tsx-原生组件与应用构建)、[最新正式报告](../../benchmarks/results/upstream-tsx.md)、[10月17日优化47格比较](../../benchmarks/results/tsx-optimization-comparison-runs/2026-10-17T14-42-42-274Z-9a7acfc6/README.md)、[继续调查](../../benchmarks/results/tsx-optimization-investigation.md)。前轮564样本通过，仍有WXML差距；44步原生文字诊断另计。前轮编译期保护用执行产物桥接及反例审计〔已清理〕验收，本轮表达式/空值/数组修正使用新工程和新检查，不继承旧测量哈希。设备与静态文章呈现差异仍待验收。
- 用户指定的上游同协议优惠券基准 → [完整结果与边界](../../benchmarks/results/upstream-standard.md)、[协议与差异](../../benchmarks/upstream-standard/README.md)、[运行入口](../../benchmarks/run-upstream-standard.mjs)；423 样本与独立审计通过，实验回归各 161 项。保留原操作历史、三次算术平均、Native 整表更新、局部组件选中与静态页/Hello World 分项。模拟器不继承原文 iPhone XR 数据，当前公开 WXML API 结果不代表 TSX。

- 本轮“前两项”的完成与阻塞 → [收尾报告](../../benchmarks/results/component-followup.md)：公开组件 5000 行三臂 243 个正式步骤/369 次核对，内部多行 lists 48 项通过；旧编译根因、完整旧矩阵/Vue 对照超时及双表 10000 原生行视图边界仍开放；收尾来源核对〔已清理〕 保留成功与失败终态。
- TSX 初始化、返航超时、叶补丁/体积及旧 path 问题的当前处理 → [四项汇总](../../benchmarks/results/tsx-fixes.md)、[交错 CPU 对照](../../benchmarks/results/tsx-cost-runs/2026-10-14T10-41-18-521Z-6e35c9d3/README.md)、[Node/体积分项](../../benchmarks/results/tsx-runs/2026-10-14T10-34-46-063Z-0f6f15e1/README.md)、[模拟器 24 次挂载/72 次更新](../../benchmarks/results/wechat-tsx-performance-runs/2026-10-14T10-38-24-342Z-976e5ef4/README.md)、[证据边界](evidence-status.md#tsx-应用与当前成本2026-10-14)；完成与遗留统一见 [work-plan.md](work-plan.md#本轮执行与后续保留2026-10-14)
- 当前工具 2.02 的公开组件安装修复 → [定位、原生分组与同构建开关报告](../../benchmarks/results/component-install-fix.md)；[无插桩正式复测](../../benchmarks/results/wechat-column-component-runs/2026-10-14T06-36-24-378Z-91bfab93/README.md) 162 步、231 次核对；能力回退与背压契约 → [bridge-group.test.mjs](../../tests/bridge-group.test.mjs)。编译 raw 来源和剩余边界统一见 [当前定位](evidence-status.md#组件首写与编译错误的当前定位)。
- 组件属性监听重复读取 → [受控计数探针](../../benchmarks/probe-component-observers.mjs)；旧 path 当前安装包 20 项含缓存时序对照 → [只读包探针](../../benchmarks/probe-wechat-compiler-artifact.mjs)；升级后服务端口关闭 → [教训](gotchas.md#编译失败不能靠换端口当作修复)。
- 还有哪些活、按什么顺序推进、每项的验收 → [work-plan.md](work-plan.md)
- 历史测量、独立复跑、当前源码漂移与缺失覆盖面 → [evidence-status.md](evidence-status.md)；可复现核对入口 → [benchmarks/audit-evidence.mjs](../../benchmarks/audit-evidence.mjs)
- 与 Vue Mini / 原生三方对比的结论 → [solid-mini/docs/benchmark.md](../../docs/benchmark.md)
- 必要工作量推导出的成本模型与下一步顺序 → [solid-mini/docs/performance-model.md](../../docs/performance-model.md)
- 哪些优化由框架承担、哪些需要业务声明 → [solid-mini/docs/performance-frontier.md](../../docs/performance-frontier.md)
- 基准怎么跑、运行目录与归档保护怎么运作、结果都意味着什么 → [solid-mini/benchmarks/README.md](../../benchmarks/README.md)
- 公开声明列表 API 的 Node 对比 → [solid-mini/benchmarks/results/public-list.md](../../benchmarks/results/public-list.md)
- 声明列表 API 的微信模拟器实测 → [solid-mini/benchmarks/results/wechat-list/README.md](../../benchmarks/results/wechat-list/README.md)
- 密集更新该发稀疏路径还是整表、交叉点在哪 → [solid-mini/benchmarks/results/density.md](../../benchmarks/results/density.md)；复跑不再覆盖归档，而是每次写入 [benchmarks/results/density-runs/](../../benchmarks/results/density-runs/)
- 批量入口在行投影前选策略、显式成本系数与能力边界 → [work-plan.md 第 3 项](work-plan.md#3-密集更新批量入口)；行为契约 → [batch-list.test.mjs](../../benchmarks/tests/batch-list.test.mjs)；复跑 → `npm run benchmark:batch`
- 批量入口能否进入公开 API、与行 accessor/嵌套 JSON/共享 bridge 的兼容缺口 → [batch-entry-assessment.md](batch-entry-assessment.md)；含可复现检查与候选实现路径，尚无人工 API 设计裁决
- 列模型的元数据/热字段分离、显式策略与条件/点击验收缺口 → [work-plan.md 第 6 项](work-plan.md#6-通用模式与后续优化进行中)；原型 → [column-list.mjs](../../benchmarks/experimental/column-list.mjs)；行为契约 → [column-list.test.mjs](../../benchmarks/tests/column-list.test.mjs)；Node 更新/安装 → `npm run benchmark:columns`；堆与挂卸 → `npm run benchmark:resources`；真实 WXML/callback → `npm run benchmark:columns:render`（本轮整列字节减少，但 1000 行 callback 慢于公开逐行）
- 列模板的条件分支与点击事件 → [work-plan.md 第 6 项](work-plan.md#6-通用模式与后续优化进行中)；驱动 → [wechat-column-ui-driver.mjs](../../benchmarks/wechat-column-ui-driver.mjs)、模板 → [columns-rows-ui.wxml](../../benchmarks/templates/columns-rows-ui.wxml)；行为契约 → [column-ui.test.mjs](../../benchmarks/tests/column-ui.test.mjs)；运行 → `npm run benchmark:columns:ui`（`--conditions-only` 已取得 [64 次条件核对](../../benchmarks/results/wechat-column-ui-runs/2026-10-13T19-25-33-018Z-fad0c3d7/README.md)；真实点击需交互终端，会话锁定期间无法完成）
- 列模板 callback 慢耗时的同模板原生对照 → [run-wechat-column-cost.mjs](../../benchmarks/run-wechat-column-cost.mjs)；契约 → [column-cost.test.mjs](../../benchmarks/tests/column-cost.test.mjs)；运行 → `npm run benchmark:columns:cost`（六组同补丁控制、条件节点删减、全量数据但隐藏节点、提交/原生调用/callback 分段；逐次运行记录见 [工作清单](work-plan.md#当前剩余工作的优先级)）
- 列模板动态下标、命名模板和热字段对象数据边界的局部对照 → [run-wechat-column-layout.mjs](../../benchmarks/run-wechat-column-layout.mjs)；契约 → [column-layout.test.mjs](../../benchmarks/tests/column-layout.test.mjs)；运行 → `npm run benchmark:columns:layout`（七组原生、同形状逐字节补丁控制、真实 WXML 与结构核对、显式 Date.now 时钟；命名模板不是自定义组件）
- 自定义行组件、属性边界与内部 bridge 集成 → [run-wechat-column-component.mjs](../../benchmarks/run-wechat-column-component.mjs)；契约 → [column-component.test.mjs](../../benchmarks/tests/column-component.test.mjs)；运行 → `npm run benchmark:columns:component`（十三组页面/组件对照，组件自身作用域的真实节点见证与独立 callback 栅栏；公开组件局部初始化已实现；`--public-components` 三组已有 162 个正式步骤与 231 次核对的[汇总恢复报告](../../benchmarks/results/wechat-component-recovery-runs/2026-10-14T04-17-59-731Z-ef8f7183/README.md)，原汇总失败保留；`lists` 和生命周期边界有 Node 回归，模拟器结论分项记录）；节点身份诊断 → [probe-wechat-column-component-witness.mjs](../../benchmarks/probe-wechat-column-component-witness.mjs)，诊断不作为性能测量
- 可见窗口与隐藏时延迟绑定 → [work-plan.md 第 6 项](work-plan.md#6-通用模式与后续优化进行中)；原型 → [window-list.mjs](../../benchmarks/experimental/window-list.mjs)；行为契约 → [window-list.test.mjs](../../benchmarks/tests/window-list.test.mjs)；性能 → `npm run benchmark:window`（[2700 个正式步骤与堆/回收证据](../../benchmarks/results/window-list-runs/2026-10-13T19-45-51-776Z-3408fa72/README.md)）；微信入口 `npm run benchmark:window:render` 已取得 [612 个正式步骤与 816 次行为核对的成功报告](../../benchmarks/results/wechat-window-runs/2026-10-13T20-33-16-471Z-d8d6854b/README.md)，18 个产物与 16 张截图封签；物理触控、动态行高及设备仍未验证
- 初始化耗时、挂载/释放后堆增量与反复挂卸的回收 → [work-plan.md 第 5 项](work-plan.md#5-初始化内存资源释放node-与微信首屏已测)；复跑 → `npm run benchmark:resources`；行为契约 → [tests/resources.test.mjs](../../tests/resources.test.mjs)
- 微信首屏与应用 JS 启动（冷/暖挂载、真实 WXML 七字段、补丁重放） → [work-plan.md 第 5 项](work-plan.md#5-初始化内存资源释放node-与微信首屏已测)；正式运行 → [2026-10-13T17-42-33-080Z-6f0df034](../../benchmarks/results/wechat-startup-runs/2026-10-13T17-42-33-080Z-6f0df034/README.md)；复跑 → `npm run benchmark:startup:render`；行为契约 → [startup.test.mjs](../../benchmarks/tests/startup.test.mjs)
- 当前基础、列表与全量 API 的生产体积及范围 → [当前包体积](../../benchmarks/results/size-runs/2026-10-13T16-14-53-465Z-89104213/README.md)；复跑 → `npm run benchmark:size`；行为契约 → [size.test.mjs](../../benchmarks/tests/size.test.mjs)
- 通用大对象背压链路延迟编码的收益与边界 → [编码对比报告](../../benchmarks/results/encoding-runs/2026-10-13T20-41-05-247Z-639d492d/README.md)；复跑入口已于2026-11-11删除（守卫要求其余源码等于旧提交，无法再运行）；语义契约 → [encoding.test.mjs](../../tests/encoding.test.mjs)，不覆盖列表专用路径或设备
- 微信下表长、密度与字段大小如何选策略（已取得模拟器样本） → [work-plan.md 第 4 项](work-plan.md#4-微信密度验证已取得模拟器样本)；入口 → [benchmarks/run-wechat-density.mjs](../../benchmarks/run-wechat-density.mjs)
- 实验型 harness 每次出新的证据目录、不回归档：运行目录与 `run.json` 生命周期 → [benchmarks/shared/evidence.mjs](../../benchmarks/shared/evidence.mjs)（`runPaths` / `reserveRun` / `openRun` / `hashFiles` / `hashDrift`）；对照可比性门槛 → [benchmarks/shared/comparison.mjs](../../benchmarks/shared/comparison.mjs)；微信工程封签与产物快照 → [benchmarks/shared/wechat-evidence.mjs](../../benchmarks/shared/wechat-evidence.mjs)
- 归档保护的回归验证（`npm run benchmark:evidence`）→ [benchmarks/tests/evidence.test.mjs](../../benchmarks/tests/evidence.test.mjs)
- 归档的九组微信渲染证据（旧运行时 + 实验 adapter，**不要覆盖**）→ [solid-mini/benchmarks/results/wechat-render/README.md](../../benchmarks/results/wechat-render/README.md)

## 已经付过学费的坑

- AppService 历史结果的 SDK 远程句柄、254 MiB 定向释放、JSON 传输修复与未关闭的性能边界 → [当前证据](../../benchmarks/results/high-priority-followup.md#appservice-历史结果句柄与传输修复)、[gotchas](gotchas.md#大列表身份与耗时诊断)
- 组件首写时机的原生/Vue Mini/Solid 诊断与同步首写的边界 → [当前定位](evidence-status.md#组件首写与编译错误的当前定位)
- 重复 `path undefined` 编译失败：先抓原始输入，不把重新编译或换端口当修复 → [编译失败不能靠换端口当作修复](gotchas.md#编译失败不能靠换端口当作修复)
- TS7 AST API、Solid client 解析与原生尺寸查询的实付教训 → [TSX 编译与验证](gotchas.md#tsx-编译与验证)
- 微信开发者工具自动化、补丁见证、归档与哈希 → [gotchas.md](gotchas.md)
