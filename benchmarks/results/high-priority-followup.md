# 高优先级问题处理：身份见证与大列表耗时

## 公开运行时与PC13组合

当前完整实验回归：[开发/默认各440/440](tsx-compatibility-checks-runs/2026-10-17T12-13-42-966Z-3953b163/checks.json)通过，包含当前任务增量持久化与审计保护；公开运行时此前完整npm检查各85项、类型与三个TSX示例通过，二者不混计。

2026-10-17当前：9575公开组合、9576录制回放、9578导航前显式恢复双页及9579环境/作用域取消/IB排队请求取消75项均已独立审计。候选仍默认关闭；真实导航自动取消、观察开启的性能及完整IDE未验收。[启用与回退](../../.agents/docs/inspector-rollout.md)。

用户最新明确授权“继续完成 关闭所有”：原15项目含9572/9580已[逐一归档关闭](wechat-all-authorized-release-runs/2026-10-17T09-40-15-440Z-2d4effe4/release.json)，本轮新建工程也在完成后关闭，[最终回执](wechat-all-authorized-release-runs/2026-10-17T12-36-28-559Z-e049114f/release.json)确认当前项目窗口0。归档保留失败状态，不再使用旧窗口保留或满额作为当前阻塞。

[无逐消息诊断的PC13性能报告](inspector-route-performance.md)及独立审计完成：两个新工程执行相反四轮顺序，共384步/288正式样本，原观察开关均false。5000行安装中位数491.5→272 ms，叶更新37→39 ms，不是全面改善，也不覆盖观察开启、TSX、组件、完整IDE或设备。旧9580提交回执超时和9581宿主持久化中断保持failed，不拼接其样本。宿主已改为原子当前任务日志与轻量进度，终态完整输出，逐份独立审计。

[TSX同协议第四组正式报告](upstream-tsx.md)完成564条测量记录、576动态/12静态校验及独立审计，三轮算术平均。前台列表4000→5000行步骤Native/Vue/Solid WXML/Solid TSX为370.7/453.3/452.0/907.0 ms，TSX创建/整表更新/切换仍需优化；9条无提交记录不当作0。Hello World实际minified五文件Solid 46187 B、Vue 23646 B、Native 192 B，TSX六文件含vendor51495 B；[此前同配置重建优化](hello-world-optimization-runs/2026-10-17T08-51-23-888Z-963c4dbd/analysis.json)减少2265 B（4.67%），不推导启动性能。

剩余事项及优先级统一维护在[当前工作计划](../../.agents/docs/work-plan.md#当前剩余工作的优先级)。以下为逐次历史背景，窗口状态和授权以上文为准，历史测量和失败记录不改。

[9572原失败](inspector-consumers-runs/2026-10-17T04-46-42-687Z-e6b5fb53/probe.json)在第一轮dynamic-style调用报`Data bindings accept only plain objects and arrays`，未进入PC13开启轮。原因是自动化RPC行对象来自另一realm，本地测试却先在目标VM内重建，遗漏真实调用边界。标量已更新而rows仍空，不能称零业务或把异常归因PC13。原失败状态、输入和产物不改。

[最新只读复核及独立副本](inspector-public-consumer-failure-runs/2026-10-17T04-51-33-016Z-163c5e04/capture.json)核对135份输入、73份工程产物、原构建与app/view/ui PID 31444/31511/31415，实际15项目；没有重试、stop、restore、导航或关闭。Debugger已关闭，但六槽wrapper、sink和就绪适配仍保留，关闭将结束此失败现场。待用户明确单窗口授权后才可运行[释放辅助](../release-authorized-inspector-public-failure.mjs)，参数必须由capture.source及其封签工程派生，不手写project路径；其他非devtools目标/URL/PID必须不变，devtools消失另列且不认领归属。

修正：诊断`consumerApply`只接JSON字符串，在页面内JSON.parse形成目标realm对象，公开框架校验不放宽。独立[业务重放](../shared/inspector-public-consumer.mjs)从请求重建预期，另重放真实原生补丁，核对callback、data及完成状态；完整auditor把每个业务步骤与唯一submission ID及固定请求关联。独立审查还发现完整auditor残留旧传参协议断言，已统一；补齐跨realm对象拒绝、延迟callback、叶更新/重排/清理、错误补丁/空补丁以及借用/错序提交等6项针对性测试。

[新完整auditor复核旧原生72项](inspector-consumers-audit-runs/2026-10-17T04-51-46-287Z-fbab5654/audit.json)通过，仅证明旧原生协议兼容，未新增业务或证明public组合。新public夹具在线三轮和完整独立审计已完成，见下方最新证据。后续默认方案还须处理：候选观测错误后全量转发却无法卸载的回退缺口、诊断events/载荷捕获不适合长期驻留、就绪Promise等待者与文档生命周期。先完成组合门槛，不将现有诊断wrapper或就绪适配直接默认化。

修正后[相关回归](tsx-compatibility-checks-runs/2026-10-17T04-51-46-287Z-72908c0a/checks.json)开发/默认各385/385通过。[新工程离线准备](inspector-public-consumer-preparation-runs/2026-10-17T04-54-00-743Z-08745977/preparation.json)直接执行封签生产JS产物，以字符串RPC、异步自然调度及延迟原生callback完成三轮15个job/15次真实补丁；每次先观察pending，最后清空并精确恢复setData、删除安装方法，保留引用失活。源码/副本/工程/产物哈希均复核。它使用VM宿主，尚不代表微信SDK、DOM或PC13在线通过。下一轮只复用该回执给出的精确project，设置WECHAT_SKIP_BUILD=1且不设置WECHAT_CONNECT，不手写生成路径。[汇总复核及完整npm check日志](inspector-public-consumer-followup-runs/2026-10-17T04-55-56-360Z-f9e0ca76/review.json)归档了本轮较早执行通过的完整检查：开发/默认各85项、类型/CommonJS/示例构建；后续仅修改benchmark审计/准备脚本，没有冒充最终所有文件修改后的重跑。第一次日志打包误用TAP格式断言而失败，原failed保留，修正对实际spec报告格式的检查后新归档通过。

较早诊断组合：[9573在线三轮72项](inspector-consumers-runs/2026-10-17T05-11-00-525Z-d55f6e6f/probe.json)及[完整独立审计](inspector-consumers-audit-runs/2026-10-17T05-11-20-377Z-20a79501/audit.json)通过，开启轮跳过130次无关回调，15个公开业务提交均完成，PC10/IB及完整投影、恢复与同PID通过。只证明诊断组合正确性，未证明稳定耗时或轻量候选。当前生产产物使用[新封签准备](inspector-public-consumer-preparation-runs/2026-10-17T05-05-01-236Z-fa097f99/preparation.json)，不再使用上段较早工程。

[9548重新独立审计](inspector-child-list-audit-runs/2026-10-17T05-09-55-985Z-dd25505f/audit.json)及[实时复核释放](inspector-consumers-release-runs/2026-10-17T05-10-45-242Z-b5c73468/release.json)通过，全部其他项目目标/URL/PID不变，9572保留；15槽中存在已成功恢复夹具，先前只考虑关闭失败窗口而漏掉它。首轮只读检查在错误隔离上下文读取公共getCurrentPages，未关闭；修正到已验证公共上下文后才释放。

轻量候选已实现固定统计、默认关闭、精确六引用/本次publisher绑定门槛及异常停用恢复；就绪诊断适配拒绝pending恢复及跨文档/所有权错误完成。[当时21项针对性测试与各399项回归](tsx-compatibility-checks-runs/2026-10-17T05-05-01-224Z-30fcef3d/checks.json)、[实际六回调源码102次离线重放](inspector-pc13-route-replay-runs/2026-10-17T05-05-01-224Z-a083c072/replay.json)通过；它们不替代在线轻量消费者、录制/跨页和稳定性能。[晋级方案](../../.agents/docs/inspector-rollout.md)。

轻量候选失败背景：[9574原运行](inspector-consumers-runs/2026-10-17T05-14-17-947Z-f423573d/probe.json)第一轮关闭25项完成，开启轮6项完成，pull-start为第7项已归档但路由持续开启断言失败，不能算完整75项。候选已完成85次跳过后将真实PC3判为未知形状，停用并恢复六原引用，业务仍完成下拉、行投影未变；这既不是原SDK下拉故障，也不是候选在线通过。原因是原生PC2/PC3消息仅有command、无data，而旧离线样例都补了data。新版仅放行这两种已观察无data形状，PC13/未知消息仍保守回退。

[9574只读归档](inspector-public-consumer-failure-runs/2026-10-17T05-16-07-458Z-b5a55d12/capture.json)核对138输入、73产物及原PID。用户明确授权仅关闭9574后，[释放回执](inspector-public-authorized-release-runs/2026-10-17T06-16-38-778Z-cbf6d3f5/release.json)确认15→14，其余项目目标/URL/PID不变；9572和其他失败现场不动。原运行保持failed。

9574修正时[相关回归开发/默认各404/404](tsx-compatibility-checks-runs/2026-10-17T05-16-45-205Z-5d255ce7/checks.json)通过，源码与归档封签复核。另有[失败前缀独立复核](inspector-bounded-consumer-followup-runs/2026-10-17T05-18-58-876Z-dd4f9acb/review.json)：原状态failed，31个完成步骤+1个已归档失败步骤共32份完整行投影，8个公开业务提交/原生补丁与回调，真实PC2/PC3形状、新114重放及下一工程均复核；onlineGateClosed=false，未将前缀或离线通过写为75项在线完成。随后授权及新在线结果见下；未改AGENTS.md。

[9575轻量候选在线](inspector-consumers-runs/2026-10-17T06-16-49-799Z-c2a686f6/probe.json)与[独立审计](inspector-consumers-audit-runs/2026-10-17T06-17-14-370Z-f61ca476/audit.json)三轮各25项共75项通过，15个公开业务提交、完整行投影、IB/PC10、未知形状自动回退与后续publish均通过，开启轮跳过135次无关回调，六引用精确恢复，异常0、PID不变。[成功释放](inspector-consumers-release-runs/2026-10-17T06-17-27-259Z-bb2bb642/release.json)后继续下一门槛。

[9576录制回放组合](inspector-record-replay-runs/2026-10-17T06-19-53-018Z-097c0fc7/probe.json)与[独立审计](inspector-input-candidate-audit-runs/2026-10-17T06-20-17-332Z-54f71c5f/audit.json)通过：完整SDK/preload/WAWebview源码及六槽绑定重新获取；业务期间仅固定路由统计，无逐监听器事件捕获。点击和输入各一次录制及一次回放，恰四个complete业务job，延迟回调已排空，路由持续开启且跳过250次无关调用，最终精确恢复原六引用和SDK方法、PID不变。[成功释放](inspector-input-candidate-release-runs/2026-10-17T06-20-30-972Z-1ce30840/release.json)后为14项目。原生WXML显式输入候选结果不代表物理输入、公开运行时录制或完整IDE。跨页/文档/所有权、支持环境及稳定性能仍开放。

9577原所有权探针失败保持failed，138输入/77产物已归档；用户明确回复“继续 关闭”后，[仅释放9577](inspector-route-lifecycle-authorized-release-runs/2026-10-17T08-15-04-539Z-a95f29fb/release.json)，15→14，其他非devtools目标/URL/PID不变，9572保留。根因及精确SDK原回调回归见gotchas；未重试或恢复原失败业务。

新[9578双页生命周期](inspector-route-lifecycle-runs/2026-10-17T08-15-19-320Z-cdfe813c/probe.json)及[独立审计](inspector-route-lifecycle-audit-runs/2026-10-17T08-15-40-984Z-261f9f1a/audit.json)通过：两页实际pageId为5/7、视图221/222，每页重新核对三份完整运行时源码并绑定六引用，共12次新绑定；各有一个原生tap任务、真实callback/DOM及40次无关调用跳过。第一页精确恢复后才navigateTo；两次受控所有权丢失均停用、保留包装不再统计、不覆盖外部表，测试夹具随后仅恢复自身受控替换，不能称候选恢复外部状态。两页句柄/断点/订阅清理、Debugger关闭，AppService/UI PID跨页相同，异常0。[成功夹具释放](inspector-route-lifecycle-release-runs/2026-10-17T08-16-27-676Z-0ec5f975/release.json)核对两页实时业务及DOM、原构建和PID，两个视图均退出，其余项目不变，当前14项目。此项关闭显式调用方恢复协议的双页门槛；自动导航取消、完整IDE、公开运行时输入及稳定性能仍开放。

9578阶段验证：[开发/默认各414/414相关回归](tsx-compatibility-checks-runs/2026-10-17T08-18-11-325Z-bab63c43/checks.json)通过，含新增双页审计的缺页/旧文档/外部状态覆盖/额外业务/目标PID反例。[本轮汇总复核](inspector-route-lifecycle-followup-runs/2026-10-17T08-20-00-617Z-71cd3b47/review.json)核对9577单窗口授权释放、9578双页证据与独立审计、138输入/77产物、两个视图释放和各414项封签日志；9572及其余非devtools目标未变，当前14项目。完整`npm run check`是此前410项阶段实际执行的通过回执，原始输出未归档，本轮只重跑相关benchmark/TSX回归。自动生命周期、IB取消、默认启用及稳定性能门槛仍开放。

2026-10-16 更新。旧 exparser 逻辑端随机 ID 冲突已定位；沿实际工具发送链路确认路由单页配置缺启用字段后，在单页 JSON 显式声明，候选工程两端已实际启用 glass-easel 的递增/回收分配器。同一封签工程先完成 42 项/61000 宿主双端身份验证，再完成完整十三组 **1053 个正式样本、1599 项校验**及独立审计，其中 1353 项组件校验累计核对 1710520 个宿主。**显式关闭逻辑观察的完整十三组复测及两层独立审计已通过，本轮未出现旧矩阵的15–25秒样本**；所有正式步骤的 callback/componentCallback 最大为6064ms，5000行完整组件安装仍约2.8–5.0秒。公开运行时与默认引擎未改，默认SDK稳定性能、兼容方案和历史退出原因仍未关闭；旧失败保留。[最新完整数据与边界](#显式逻辑观察关闭的完整矩阵)。

## 已落实的改动

- [共享行见证](../wechat/component/witness.mjs) 同时采集宿主 props 的预期业务 ID、SDK 原生节点 ID、真实查询结果。[驱动](../wechat-column-component-driver.mjs) 除原有缺失/重复检查，还拒绝一一互换的错误查询与原生节点 ID 冲突。
- 驱动在抛错前保存全部 rendered/measured 反例；[正式 runner](../run-wechat-column-component.mjs) 将其作为 component-witness-failure.json 单独写入结果并封签。SDK 私有 ID 仅作诊断，不变成公开运行时依赖；SDK 不提供该字段时不凭空声称检查过原生 ID。
- [126 次模拟器检查](component-identity-guards-runs/2026-10-14T15-22-21-421Z-8539aad4/probe.json) 覆盖 Native、公开 data 组件和公开 lists 组件，100/1000/5000 行各完整 14 步：安装、更新、元数据、范围、隐藏及恢复、重排、删增与清空。每个可见行都取得了真实宿主 ID，数量与唯一数量一致；独立审计重新执行完整模型/props/WXML 分支/补丁重放门槛。它是一轮正确性验收，不是三轮性能复测。
- 新增上游 runner 的显式 `--component-framework glass-easel` 实验开关，三臂在同一 app 配置下执行；默认不写 componentFramework。构建契约覆盖默认保持、全局 opt-in 和非法值在创建工程前拒绝。实验结果另建目录，不覆盖原标准结果。

## 身份问题：证据和剩余边界

[原失败](wechat-column-component-runs/2026-10-14T13-30-56-322Z-aa5a1a65/results.json) 保持失败。旧只读现场记录了 5000 个宿主、4999 个返回 ID：逻辑宿主 269 查询得到 1356；当时没有保存宿主原生节点 ID，无法事后证明是否发生 SDK ID 冲突。

对本机 SDK 3.16.2 的 WAWebview.js 只读提取发现，旧引擎 allocNodeId 用 32 位 Math.random 派生字符串，直接 Map.set，没有冲突检查。[实际代码片段的受控重放](sdk-node-identity-runs/2026-10-14T15-01-03-434Z-00741fca/probe.json) 固定随机数后生成两个 40000000，查询前一个 ID 返回后一个节点；另有 5000 个不冲突的控制分配。原包 SHA256、成员偏移、片段与探针哈希均有封签，未修改安装包。理想独立均匀 ID 的单批 5000 分配碰撞概率约 0.29%；页面节点总数与实际随机流不同，此值不是实际故障率。

这是可复现的 SDK 风险机制，**不是旧失败的根因证明**。[原封签构建的 42 步重放及 12 次查询扫描](component-query-identity-runs/2026-10-14T14-51-33-818Z-018f4bd1/diagnostic.json) 在全并发/32 并发均未复现，不能据此关闭历史失败。新保护解决的是误接受和证据缺失；它不修补微信内部节点分配器。

### 原构建反复挂卸与独立复核（2026-10-15）

新增 [原构建诊断入口](../probe-component-native-identity.mjs)，复用原 9515 构建 73237326-51ba-4252-b948-f3a2ef01a6be，不改应用或 SDK。对 Native 5000 行安装及反复隐藏/显示，临时用保存描述符的 Query.in 包装同步取得宿主原生 ID、属性预期 ID 与实际查询结果；finally 恢复方法。每批完整原始数据封签，首次错查/冲突立即二次读取同一现场，记录失败并停止，避免导航丢失现场。

[首轮 65 批](component-native-identity-runs/2026-10-15T00-08-17-633Z-f80b2b99/probe.json) 共 325000 条宿主见证，均为 5000 个不同原生 ID 与正确返回 ID，exception/recovery 均为 0；[独立逐行审计](native-identity-audit-runs/2026-10-15T00-13-13-820Z-9e3886a5/audit.json) 通过。8 次 ID 跨批复用涉及已经卸载的前批节点，不能当作同批覆盖反例。结束恢复原路由，原失败、应用产物和输入哈希不变。这是原构建上的阴性诊断，仍不能证明旧失败已修复。

[扩大运行](component-native-identity-runs/2026-10-15T00-12-17-889Z-1e7d31d0/probe.json) 计划 256 次隐藏/显示，但仅前 96 批完成，共 480000 条完整见证；第 96 次显示后的第 97 批 __nativeIdentityScan 查询未返回，300000ms 后按原预算记为失败。AppService 仍能响应，组件 pending 为 0，不能把它写成组件安装卡死或完成 257 批。该轮已完成批次的 26 次跨批 ID 复用仍非同批冲突。

[不发出视图查询的现场捕获](component-query-stall-runs/2026-10-15T00-22-12-694Z-a031f078/snapshot.json) 从已有 witness 闭包取得真实宿主：在 Query.in 处用专用异常提前终止，finally 恢复捕获前的描述符；没有伪造任何查询返回值。5000 个宿主原生 ID 各不相同、均不等于页面 ID，预期 ID 与组件数据一致；原查询 job 仍 running。它只能排除采样时的这些宿主间 ID 冲突，不能证明悬挂查询已返回、排除其他视图节点冲突或证明旧错查的根因。计数集合中的实例只是统计/witness 包装，不是宿主；先前按其 properties 读取的失败诊断保留在 component-native-stall-runs，不用作宿主证据。

[最终独立审计](native-identity-audit-runs/2026-10-15T00-26-07-294Z-5a7b024b/audit.json) 重放两轮共 161 个完整批次、805000 条见证，并核对超时现场；来源状态保留一轮 complete、一轮 failed。审计通过指证据一致，不是失败变成功；第 97 批只有宿主状态，没有完整查询见证，不加入 805000 条计数。旧探针源码与其依赖已在审计 inputs 目录逐字节封存，原失败与原应用产物不变。

此次悬挂也暴露了自有诊断缺口：仅依赖 AppService 查询函数的 finally，无法在查询回调永久缺失时恢复临时方法，且整批 Promise.all 会丢失已完成查询的位置。当前 [扫描 helper](../shared/native-identity-scan.mjs) 已增加逐条结果、独立取消/恢复入口；runner 在失败时另发有界清理 RPC，归档 pending-scan.json，清理失败单列，仍保持失败。现有四项回归覆盖丢失回调、迟到结果、正常完成和拒绝；真实工具已用新版 helper 完成下述独立扫描。它们是诊断可靠性验证，不是 SDK 查询或性能修复。旧挂起 job 及其临时包装仍保留，未导航或重开旧现场。

[当前诊断来源与验证封签](native-identity-followup-checks-runs/2026-10-15T00-28-42-551Z-e8afa5fa/checks.json) 保存新版六项输入及完整测试日志：`npm run benchmark:projection:verify` 开发/默认各 166 项通过，包括新增三项清理回归；另核对原失败哈希、原构建/产物、旧扫描输入快照和 SDK 包字节均未改，9515 仍保留同一挂起 job。六个受影响说明文件的 496 个本地链接已检查通过，`git diff --check` 通过。此前 `npm run check` 的 85 项证据来自上一轮，本轮未改公开运行时，也未将旧完整检查冒充重新执行。

另一条候选机制已有独立边界：[实际 SDK glass-easel 后端分配器重放](sdk-component-allocator-runs/2026-10-15T00-18-02-359Z-01ec32fd/probe.json) 保存 WAServiceMainContext.js 的工厂及后端绑定片段。该分配器递增分配、回收后按栈复用；控制实验保持 5000 个活跃 ID，256 批共 640000 次释放/再分配，无活跃 ID 冲突。它只证明提取代码在受控生命周期下的行为；未证明既有配置实验实际执行这套代码，也未据此修改默认引擎。不能将任意同名压缩变量、app.json 配置或跨批复用当成实际运行时引擎证明。

### 自然身份冲突与实际视图内存（2026-10-15）

[退出现场捕获](wechat-renderer-exit-runs/2026-10-15T01-20-51-889Z-2e26c71e/capture.json) 确认原视图 webContents 757 的 PID 为 0，AppService PID 46075 仍存活。Crashpad minidump 的结构化注解为 `Ineffective mark-compacts near heap limit`，进程 PID 67601 的创建时间与扩大诊断相符；由于未保留历史 757→67601 直接映射，只能确认相关渲染器 OOM，不能将关联写成精确归因。原查询不返回不等于组件 pending 未完成。原始 dump 未复制入仓库，只保留允许的元数据、偏移及 LLDB 核对。

在独立目录复制原封签工程，只改变 project.config.json 的 projectname；所有应用文件字节保持不变，9515 不操作。9516 的实际视图为 webContents 762/PID 94253，通过工具已发出的 IPC 服务 attachDebugger，再取得真实 CDP 堆、DOM 与采样 profile。[首轮内存诊断](native-view-memory-runs/2026-10-15T01-22-42-616Z-52473a4b/probe.json) 计划无查询/有查询各 12 批，但在无查询第 5 批达到 512 MiB 诊断上限而失败，保留 interrupted.cpuprofile/heapprofile，不把计划量或中断样本当正式结果。另有 [GC 后保留确认](native-view-memory-gc-runs/2026-10-15T01-23-46-428Z-3083d161/gc.json) 与 [实际运行源封签](native-view-runtime-sources-runs/2026-10-15T01-24-52-287Z-a308c2bf/sources.json)。该 16.67 秒 CPU 采样中 GC 自耗时约 948 ms，含强制诊断开销，不能由此解释旧协议某个慢样本。

[第一轮保留链对照](native-inspector-retention-runs/2026-10-15T01-27-51-465Z-995686dd/probe.json) 以 SDK inspector tree 的真实父链识别断开节点；只删调试索引，保留所有当前连接节点。初始 175000 条断开映射删除并 GC 后：

| 指标 | 删除前 | 删除后 |
| --- | ---: | ---: |
| JS 已用堆，B | 442436376 | 114689820 |
| 浏览器 DOM 节点 | 390085 | 65085 |
| 仍连接的调试映射 | 35004 | 35004 |

仅此操作释放约 312.6 MiB JS 堆与 325000 个 DOM 节点，证明调试索引是一个实际强持有源。开启观察时每次挂卸后 GC 仍增加 65000 个 DOM 节点；停观察后六次控制的 DOM 均停在 325085，但后五个间隔堆仍增长 24547496 B。重新启用又恢复 DOM 增长。该轮完成 3 次开启、6 次关闭、2 次反转，共 11 次完整扫描/55000 条正确见证，随后触及上限，**运行保持 failed，原计划第 12 次没有完成**。准确旧 runner 已 [单独封存](native-inspector-retention-inputs-runs/2026-10-15T01-29-31-620Z-e96b7ae0/inputs.json)。停观察本身不会清除已经保留的旧映射。

[第二轮对照](native-inspector-retention-runs/2026-10-15T01-29-32-043Z-3e3e2cc7/probe.json) 增加每臂开始前同样的断开索引清理，以控制累计基线；前三次开启扫描正确，首次关闭扫描捕获自然冲突后立即失败停止。没有注入随机数或更改分配器，也不能据此声称关闭观察导致 ID 冲突。[自然现场完整归档与复读](native-identity-collision-runs/2026-10-15T01-32-38-910Z-bcb4a975/capture.json) 中，宿主业务 ID 255/3261 的原生 ID 都为 `3fa84967`，255 的作用域查询两次均返回 3261。独立浏览器 DOM 的 5000 行数据、顺序、七字段、32px 行高及 HIGH/LOW 分支全部正确；错误发生于查询映射，未观察到对应视图行被改写。

[实际运行分配器与查询映射](native-identity-mapping-runs/2026-10-15T01-39-14-054Z-e089f517/capture.json) 确认当前视图的 allocNodeId 直接 `_idNodeMap.set`，API 查询与该 Map 返回同一个对象；无 SDK 文件或运行中分配器补丁。旧 269→1356 的原生 ID 依旧缺失，新反例不能倒填旧历史。9516 保留本次自然冲突，后续不隐藏/显示或导航抹掉它。

[独立完整模型审计](native-view-findings-audit-runs/2026-10-15T01-35-10-134Z-7e43e479/audit.json) 重新生成 fixture，核对 10000 条自然错查见证、全部 5000 行实际 DOM、先前 55000 条正确对照和清理前后计数；它通过只证明证据一致，两个 retention 来源仍 failed。[各 167 项开发/默认回归日志封签](native-identity-followup-checks-runs/2026-10-15T01-23-29-100Z-ad0945d6/checks.json) 明确是已完成测试的归档，没有冒充新的测试执行。

为分离额外 JS 堆增长，[固定同代查询对照](native-query-retention-runs/2026-10-15T01-40-11-943Z-5949fea3/probe.json) 不挂卸、不改节点、不清缓存，前三次无查询 GC 后堆约 265426128 B；六次完整查询后为 283356800 B，DOM 始终 130085，所有查询都保持原自然反例，不视为正确性能样本。分配 profile 的主要保留分配位于工具 preload 的 `_dispatchMessage` 与 `_onTransfer`。[实际堆图](native-query-heap-runs/2026-10-15T01-43-11-508Z-53199dd1/capture.json) 后续已完成下节的控制台持有链核对；原始堆只在仓库外临时目录，不复制请求值或配置到记录。

### 控制台保留与显式基准环境控制

[脱敏堆根分析](native-query-retainers-runs/2026-10-15T01-56-32-734Z-55be4352/analysis.json) 的八条大数组路径都经过 GC roots → Global handles → DevTools console → 带 command/data 的消息对象。它是可达性路径分析，不是 dominator 或 retained bytes 计算；大回调表不能凭数量直接归为查询泄漏。

[仅清控制台对照](native-console-retention-runs/2026-10-15T01-51-15-562Z-c344eeaf/probe.json) 中，同一代 5000 个业务行、原错查与调试映射均保留，强制 GC 后：

| 指标 | 清理前 | 清理后 |
| --- | ---: | ---: |
| JS 已用堆，B | 278535108 | 175086552 |
| 浏览器 DOM 节点 | 130085 | 130085 |
| 当前行数 | 5000 | 5000 |

释放 103448556 B（约 98.66 MiB）；随后两轮完整查询再清控制台另释放 3532148 B。[固定同代十二轮清理对照](native-query-cleanup-runs/2026-10-15T01-56-33-862Z-08d7ffed/probe.json) 含三次无查询控制和 12×5000 查询，每次只清控制台并强制 GC，不挂卸、不改分配器。基线 182807180 B、末次 182808524 B，最终增量 +1344 B；DOM 始终 130085，回调表始终 135045 项，不能说查询让它增长。统计回调表的 Object.keys 在 GC 后分配临时数组，中间波动包含观察开销；最终增量也不是对任意工作负载的零泄漏证明。自然错查 255→3261 全程保留。

[独立审计](native-query-cleanup-audit-runs/2026-10-15T02-00-11-104Z-d951b6c2/audit.json) 核对 70000 条完整查询见证、两端真实 5000 行 DOM、八条堆根路径、控制/回调表数量和输入哈希通过；来源的错查仍是错查，审计通过不把它当作正确性能样本。

[控制器](../shared/wechat-debug-records.mjs) 与 [完整矩阵 runner](../run-wechat-column-component.mjs) 已增加显式 `--release-debug-records`。每个空页面挂载前暂停 DOM inspector，见证通过后在计时外清控制台，并仅用 tree.deleteNode 释放与全部根断开的调试索引；保留全部连接的正向、逆向与伪节点映射，离页恢复原观察状态。不强制 GC、不替换 SDK 分配器、不改业务/样本/见证，默认不开启。它控制模拟器调试环境，不是微信 SDK 或生产部署修复，比较双方必须同选项。

实际验证保留以下阶段，均不能代替完整成功：

- [初次新工程启动失败](wechat-column-component-runs/2026-10-15T01-59-10-975Z-d9f8e8eb/results.json) 在 App 注册前超时，无样本；[原窗口捕获](wechat-startup-capture-runs/2026-10-15T02-01-48-121Z-2feb13a8/capture.json) 与 [错误控制台](wechat-startup-console-runs/2026-10-15T02-03-26-006Z-d61c893b/capture.json) 记录 launch error undefined。它没有证明旧 path 错误复发。
- [同窗口一次带记录的启动 action](wechat-startup-stages-runs/2026-10-15T02-11-26-717Z-0edb0ea8/probe.json) 中当前 renderer/main/backend 根均正确，所观察服务调用完成且临时包装恢复；main 代理方法没有被记录，不能把缺失事件当作该调用未执行。action resolved 后 AppService 仍 about:blank。[只补安装包 reload 的成功 continuation](wechat-startup-continuation-runs/2026-10-15T02-13-25-460Z-d2c2faa6/recovery.json) 才使原构建 2780f3d7-84a3-4f15-a539-d1f33b055298、startup 页面和 SDK 3.16.2 核对通过。没有新开窗口或重新编译；这是恢复，首次 undefined 的原触发点仍未确定。
- [第一次控制器验证](wechat-column-component-runs/2026-10-15T02-14-13-706Z-28d7c266/results.json) 完成 flat-local/100 的 14 次预热核对后失败：索引 504≠4，证明暂停观察后查询仍会登记节点；不能要求索引总数恒定。[第二次](wechat-column-component-runs/2026-10-15T02-16-08-900Z-360664a3/results.json) 又因把 idNodeMap 的 {node,pseudoType} 包装误当节点，在初始化失败，无核对。两版源码分别 [封存 v1](wechat-debug-control-inputs-runs/2026-10-15T02-15-31-258Z-ce599aad/inputs.json)、[封存 v2 及实际结构](wechat-debug-control-inputs-runs/2026-10-15T02-17-51-853Z-5bbc3c92/inputs.json)，不回填旧哈希。
- 当前版本已有 [六项控制器契约](../tests/wechat-debug-records.test.mjs)，覆盖不改业务节点、恢复开关、拒绝错误工程/死视图、清理失败、连接索引增长、逆向包装和伪节点。开发、默认两种条件的最新实验回归各 173/173，通过日志封存在下述失败审计中。

#### 完整矩阵的新失败与迟到回调

[同工程十三臂运行](wechat-column-component-runs/2026-10-15T02-18-24-189Z-848e8ff2/results.json) 已终止为 failed：全部十三臂、三个规模的预热和结构核对通过；正式 round 0 到 Vue 5000 install 时，页面回调超过 45000 ms 门槛。实际接受 234 个正式步骤、780 次核对，未达到完整 1053/1599，不能汇总三轮性能排名。此前内部 bridge 5000 的预热和正式首轮通过，不关闭全部历史缺口。

[原页面只读捕获](component-callback-failure-runs/2026-10-15T02-32-21-255Z-a6eab8ac/capture.json) 显示同一视图进程仍活，后来已有 5000 行、HIGH/LOW 各 2500，组件和页面 pending 均归零；唯一页面提交的 callback-started 为 **152991 ms**。它证明迟到确认，不证明失败步骤当时已通过完整身份/字段见证；原失败和失败 job 保持原样。观察恢复成功，调试索引各 checkpoint 均无断开节点；显式控制仍不足以保证本工作负载按门槛完成。

AppService 当时已用堆约 568 MB。[三个 GC 控制与仅清该 AppService 控制台的三个 GC 观察](appservice-console-retention-runs/2026-10-15T05-05-32-190Z-bef568fd/probe.json) 中，清理前末次 569379404 B，清理后末次 569355004 B，仅释放 **24400 B**；控制变化 8144 B，业务数据、模型、实例、计数和失败 job 完全一致。这不支持把此处约 543 MiB 保留归因于该控制台；不能把视图控制台的旧阳性对照泛化到 AppService，也尚未证明该堆量导致迟到回调。

[独立失败审计](component-callback-failure-audit-runs/2026-10-15T05-08-30-447Z-2130dcbc/audit.json) 通过：逐项验证 780 次是原协议的精确前缀、234 个实际正式步骤、下一步正是失败 install、已完成清理的计数/恢复、迟到回调、负对照、原产物与最新 173/173 双条件日志。审计通过不是矩阵通过。

#### AppService 历史结果句柄与传输修复

当前结论：SDK 的 Runtime 适配器在按值返回对象时仍保留远程句柄；删除 `getApp().__benchmarkLongCalls` 中的已完成任务不足以释放其结果。已修复基准 helper 的对象返回通道，尚未据此关闭 5000 行超时或完整矩阵。

[完整 AppService 快照](appservice-heap-runs/2026-10-15T05-22-56-765Z-cbd44239/capture.json) 共 1117380524 B、1066 块，SHA-256 为 `0eaa64a094885095518b5f533732d785d21869d4c5577ff6a7e4238457640cb2`；原始内容留仓库外，前端直接写私有文件并核对哈希，订阅已释放、任务已删除，业务前后完全一致。[解析](native-query-heap-analysis-runs/2026-10-15T05-23-44-942Z-2639266e/analysis.json)、[根路径](native-query-retainers-runs/2026-10-15T05-24-23-778Z-5d9411b9/analysis.json) 和 [形状计数](appservice-heap-shapes-runs/2026-10-15T05-25-55-501Z-367453ac/analysis.json) 指向实际 AppService 的 `__inspectee__._inspectee.adapters.Runtime._contextManager.remoteIdToObjectMap`。最短强路径是定位证据，不是 dominator 保留字节计算。

[定向释放对照](appservice-witness-retention-runs/2026-10-15T05-32-21-248Z-f8e67b88/probe.json) 只通过适配器原有 `releaseObject` 释放 794 个已完成历史快照任务句柄，合计 997240 行见证数据，未清空整个注册表：

| 观察 | GC 后 usedSize |
| --- | ---: |
| 控制 1 | 567431048 B |
| 控制 2 | 567430996 B |
| 控制 3 | 567431048 B |
| 释放后 1/2/3 | 301069136 B |

释放 **266361912 B（约 254.0 MiB）**，控制变化仅 52 B；DOM 仍为 249，业务数据、模型、组件状态、计数、失败 job、AppService/视图 PID 均保持不变。剩余约 287.1 MiB 尚未全部归因，不能把这次诊断释放当作正式性能收益或完整内存修复。

[真实 SDK 小对象对照](appservice-result-transport-runs/2026-10-15T05-32-59-484Z-477a9ff3/probe.json) 中，三次对象返回新增三个远程句柄，等价的三次 JSON 字符串返回不增加句柄；只释放探针自有句柄后恢复基线。由此将 [长任务轮询](../wechat-long-call.mjs) 与 [普通方法/页面状态 helper](../wechat-appservice.mjs) 改为在 AppService 内等待结果、编码为原始 JSON 字符串，在宿主解码。页面测量方法、时钟、45 秒回调栅栏和错误保留规则未改；编码在页面计时外，方法仍只提交一次，序列化失败保留任务供诊断。

[修改后实际 helper 验证](appservice-long-call-transport-runs/2026-10-15T05-36-03-248Z-63895320/verification.json) 对两个方法 helper 各读取三次 5000 行模型，再读当前页面数据：全部结果一致，远程句柄注册表始终为 4713，原失败场景不变。基准 methodology 新增 `resultTransport`，后续正式复跑需明确此传输条件。测试覆盖完整结果、异步等待、undefined/空值、丢失任务、SDK 超时恢复、序列化错误和不重提操作，见 [普通 helper 契约](../tests/wechat-appservice.test.mjs)、[长任务契约](../tests/wechat-long-call.test.mjs)。

[独立审计](appservice-result-transport-audit-runs/2026-10-15T05-40-03-213Z-1809bb7b/audit.json) 通过：重新计算 794 个不同句柄、997240 行和 266361912 B 的差值，核对 DOM/业务/失败任务一致、三次对象与三次字符串的句柄差异、两个实际 helper 各三次 5000 行结果及页面读取，并封存源码与开发/默认各 **186/186** 的完整实验回归日志。旧 helper 的历史字节由逆向应用本次补丁重建，精确匹配原两项探针的封签哈希，另存入审计目录；明确区分历史输入和当前修复。传输变更后的首次完整回归有四项旧格式夹具失败；更新协议夹具，并将导航测试改为 VM 执行真实回调后，才取得上述全通过结果，未改应用掩盖夹具错误。

失败同样保留：[首次大块传输失败](appservice-heap-runs/2026-10-15T05-09-17-457Z-ff042878/capture.json) 有 64 块在 RPC 返回前出队后丢失，不能解析作完整快照；其 [临时队列已退役](appservice-heap-retirement-runs/2026-10-15T05-21-15-153Z-cc151589/retirement.json)，但旧订阅 dispose 未验证、9516 普通自动化通道尚未恢复，实际进程/业务仍在。后续完整快照用独立健康通道、前端逐块直写，不再传大块数据。[首次句柄探针](appservice-witness-retention-runs/2026-10-15T05-32-10-730Z-0a9d8474/probe.json) 在 CDP 可选参数校验处失败，尚未释放任何句柄；修正为不传 undefined 参数后才执行上述对照。

#### 双表历史产物的同标准复核

[独立复核](wechat-dual-list-boundary-runs/2026-10-15T05-07-41-215Z-f764d48c/probe.json) 在当前工具、显式调试记录控制下运行历史“两表同时可见”的逐字节相同应用，包含其历史打包运行时；只有目录和工程名隔离，不是当前源码的框架性能样本。100/1000 行的两套实际列表、字段、布局、分支、JSON 重放、共享提交及卸载核对通过；5000+5000 行仍在 install 的原回调栅栏失败，实际完成 29 项。更正此前“45 秒”的表述：历史封签 bundle 实际为 **600 次轮询，每次至少等待 10 ms**，并非 45 秒墙钟；当前源码的 45000 ms 不适用于历史产物。9515/9516 原现场不变，9518 新失败也保留。后续拆分渲染的通过结果见下一节，不改写这次失败。

该复核的 [首次入口失败](wechat-dual-list-boundary-runs/2026-10-15T05-06-42-228Z-c0924b16/probe.json) 是验证器漏了原入口已有的 JSON 归一化，跨环境对象被 plain-object 检查拒绝；[错误版本封存](wechat-dual-list-probe-inputs-runs/2026-10-15T05-07-40-850Z-2806b995/inputs.json) 后修正，仅重连同工程，没有换端口、重建或改应用来伪装修复。

#### 双表渲染限制与组件拆分修复

结论：这份历史 WXML 的单次渲染虚拟元素计数触发了编译产物的 `>=16000` 保护。保持父组件持有 `createList` / `bindList` 和共享 bridge，改为两个原生子组件分别渲染后，100/1000/5000 三种规模的 **42 项全部通过**，包括两张 5000 行列表同时显示、叶补丁、隐藏更新、混合提交、重排、删增、清空、重建和卸载。它解决的是该验证夹具的渲染组织边界，不是通用 SDK 修复或新的性能排名；历史打包运行时保留，当前 TSX 与真机不在本项结论内。

原产物的 [JSON 传输复核](wechat-dual-list-boundary-runs/2026-10-15T05-54-52-047Z-83464407/probe.json) 仍失败于第 30 项，29 项被接受，SDK exception 事件为空。不能因此假定视图没有抛错：[原现场 CPU/DOM](dual-list-callback-failure-runs/2026-10-15T05-59-34-194Z-39601d02/capture.json) 显示数据已收齐而两表 DOM 均为 0，视图 7592 个样本中 7590 个空闲；[原生更新流程](dual-list-flow-stall-runs/2026-10-15T06-02-25-485Z-aac051a1/capture.json) 停在 iteratorRunning=true、pendingCallbacks=[4]、递归更新层级 1，最后的收尾指令未消费。[保留的视图控制台](dual-list-debugger-errors-runs/2026-10-15T06-04-34-736Z-fb3aa2d7/capture.json) 明确报告 `Dom limit exceeded` 并定位第二张列表。实际 consumeFlow / doUpdates 在抛错时没有 finally 复原这些标志，后续完成回调未被发送；没有手动推进流程或补发回调。

[原编译函数离线重放](dual-list-dom-limit-runs/2026-10-15T06-12-35-107Z-7862a2c4/probe.json) 直接使用原视图捕获的工厂，未改工具或限制值：

| 主表行数 | 副表行数 | 单次虚拟元素计数 | 结果 |
| ---: | ---: | ---: | --- |
| 100 | 100 | 401 | 通过 |
| 1000 | 1000 | 4001 | 通过 |
| 5000 | 0 | 15001 | 通过 |
| 0 | 5000 | 5001 | 通过 |
| 5000 | 5000 | 16000 | 抛出 Dom limit exceeded |

计数在每个模板渲染入口重置，统计的是虚拟元素构造次数，不能说微信整体只允许 16000 个物理 DOM 节点。[实现](../shared/dual-list-render-roots.mjs) 只改历史父组件 WXML/组件注册及见证查询的组件作用域，新增一个纯原生行展示组件，业务模型、父组件提交及 600×10ms 栅栏不变；产物修改反向还原时必须精确匹配原 bundle。[完整 42 项](wechat-dual-list-boundary-runs/2026-10-15T06-14-04-588Z-7a7ba158/probe.json) 和 [额外原生 DOM 核对](dual-list-render-roots-runs/2026-10-15T06-20-36-628Z-28f87c7e/verification.json) 分开归档，后者逐行验证实际 10000 行的数据、唯一身份、顺序、24px 行高与 HIGH/LOW，父组件 install 仍只有一帧。所有被监控旧现场的进程身份不变。

复现时用一个确定空闲的端口（不能复用保留现场）：`node benchmarks/probe-wechat-dual-list-boundary.mjs --port=<空闲端口> --release-debug-records --split-render-roots`。省略最后一个选项仍执行原样失败产物；不会自动换端口重试。

#### 新完整矩阵的自然身份冲突

JSON 传输修复后的 [十三臂运行](wechat-column-component-runs/2026-10-15T05-41-41-132Z-9c0f8e36/results.json) 完成全部 **546 次预热/结构核对**，随后接受 **99 个正式样本、累计 645 次核对**。在 split-component-scalar/5000/install 拒绝 4999 个唯一原生 ID；本次回调约 1.1 秒到达，错误是身份冲突，不是回调超时。对照输入中 71 个应用文件字节相同，仅 app.js 的构建标记变化；[输入记录](component-result-transport-inputs-runs/2026-10-15T05-42-20-151Z-38c72169/inputs.json) 的数值字段为 71，其 scope 文字误含“94”，不能取文字中的 94 当数量。

[只读反例捕获](component-identity-failure-runs/2026-10-15T05-54-32-473Z-0117e008/capture.json) 确认宿主 2781/4356 共用 `4c3c7142`，复读两者均返回 4356，实际分配器 Map 指向后者；独立浏览器 DOM 的 5000 行七字段、顺序、布局及分支全正确。矩阵保持 failed，不能拼接不同失败运行凑满 1053 个正式样本。

[独立审计](dual-list-identity-audit-runs/2026-10-15T06-22-15-962Z-8bd9962f/audit.json) 重新生成模型与完整协议前缀，核对 645/99、冲突宿主与 DOM、双表 29 项失败前缀、42 项修复见证、编译工厂重放、CPU、流程/控制台、10000 行实际 DOM、调试控制恢复和输入/产物哈希，通过。新诊断脚本均通过语法检查；本轮未改公开运行时，186/186 双条件实验回归仍指上一轮实际执行，未冒充新执行。

本轮验证器的失败也保留：错误读取不存在的 listModel 方法；离线工厂路径漏 `./`；首次额外 DOM 核对漏掉原生子组件的 class 前缀。后者 [失败](dual-list-render-roots-runs/2026-10-15T06-19-25-783Z-775a7c5b/verification.json) 后只读原场景，按真实组件根与 `exparser:info-class-prefix` 核对，没有重新提交业务。教训与 AGENTS.md 的记录边界一并写入 [PCR gotchas](../../.agents/docs/gotchas.md#双表与历史产物验证)，不写入 AGENTS.md。

## 逻辑端 ID 来源与实际引擎选择

当前结论：冲突起于逻辑端的旧 exparser 分配器；只改视图端不能修复上游身份。最初四个候选仍实际运行 exparser；随后沿实际路由发送链路确认单页输入缺字段，显式单页声明后才实际启用 glass-easel。当前 42 项双端身份验证及完整十三组 1053/1599 模拟器矩阵与独立审计均通过；不能作为旧 SDK 已修复、默认引擎已迁移或稳定性能结论。

[原冲突现场的双端只读捕获](sdk-id-origin-runs/2026-10-15T06-36-16-818Z-f4d79e14/capture.json) 中，逻辑端与视图端均为 5000 个宿主、4999 个唯一 ID；2781/4356 共用 `4c3c7142`，两端映射均只指向 4356。业务和已记录的进程保持不变。实际逻辑函数的位置指向 WASubContext.js，完整运行脚本与安装包该成员的 518691 字节逐字节相同，SHA-256 为 `7a587c1debcbd4b268fd2d92069a7fec26666baa48ff1174d90a7f3391b10b21`。[提取片段](sdk-id-origin-runs/2026-10-15T06-36-16-818Z-f4d79e14/excerpts.json) 同时钉住随机 ID 生成、无检查 Map.set 和 FLOW_ALLOC_NODE_ID 发送路径；实际旧引擎不是先前独立重放的 glass-easel 后端分配器。

[独立审计](sdk-id-origin-audit-runs/2026-10-15T06-52-18-580Z-d6dc8d7d/audit.json) 复核两端现场、运行/安装包字节、原始输入与产物，以及实际逻辑函数的受控重放：固定随机输入，两次均生成 `40000000`，第二次覆盖首次映射。受控重放证明机制，现场捕获证明自然发生；没有向现场注入分配器、修改随机源或修复失败。旧 269→1356 仍缺当时原生 ID，不能倒推为已证实的同一历史根因。

| 封签候选 | 配置请求 | 实际结果 |
| --- | --- | --- |
| [9522](component-engine-runs/2026-10-15T06-37-53-593Z-4bd8c2bb/probe.json) | componentFramework=glass-easel | exparser；兼容编译未启用，未开始行操作 |
| [9523](component-engine-runs/2026-10-15T06-43-05-547Z-aa9519ea/probe.json) | 再加顶层 glassEaselWebview=true | exparser，compatible=false，0 项行核对 |
| [9524](component-engine-runs/2026-10-15T06-45-02-516Z-621a75ca/probe.json) | 再加 lazyCodeLoading=requiredComponents | compatible=true，实际仍 exparser，0 项行核对 |
| [9525](component-engine-runs/2026-10-15T06-46-14-581Z-f63a650d/probe.json) | 启用字段放入 app.window，保留懒加载 | 初次自动化连接超时，原运行保持 failed；重连同一已加载窗口只观察启动/空页面选择，实际仍 exparser |

前三版输入分别封存于 [9522 输入](component-engine-inputs-runs/2026-10-15T06-42-25-558Z-bdb9bbf3/inputs.json)、[9523 输入](component-engine-inputs-runs/2026-10-15T06-45-00-933Z-709666f9/inputs.json)、[9524 输入](component-engine-inputs-runs/2026-10-15T06-46-13-740Z-c8cf8eac/inputs.json)；当前版和诊断源码见下述检查封签。配置差异不是 SDK 修复，四次均没有正式耗时样本。

[同窗口实际选择谓词捕获](component-engine-selection-runs/2026-10-15T06-49-26-346Z-e178b0cd/capture.json) 通过一次条件断点观察空的 native-value-component 页面：兼容编译为 true，feature=1、CS=true、FZ=false、permission=0、experiment=false、versionGate=false；进入谓词的 `e.page?.window?.glassEaselWebview` 为 undefined。实际选择仍为 exparser。运行的 MainContext.js 与安装包成员哈希一致，断点已移除、订阅已释放。这次历史观察将范围收窄到实际选择输入；后续发送端定位与单页候选见下一节，没有修改旧 SDK。

只读编译器分析确认非懒加载与懒加载编译分支不同，但语法分析不能证明实际引擎已启用。[定向 REA 结果](sdk-id-origin-audit-runs/2026-10-15T06-52-18-580Z-d6dc8d7d/rea-summary.json) 为两模块解析成功，语义覆盖未知；此前整包分析堆耗尽的失败不改写成成功。

本轮实际验证与 [114 份输入及日志封签](component-engine-checks-runs/2026-10-15T06-53-56-692Z-d68be137/checks.json)：组件局部开发/默认各 14/14；完整实验回归在 `--test-concurrency=1` 下开发/默认各 **187/187**，测试及超时门槛未变。此前 `npm run benchmark:projection:verify` 的并行开发回归为 186/187，一项夹具子进程触及原 30000 ms 期限，默认回归未执行；失败日志另存，不能声称该命令通过，也不能把并发负载当成已证实的失败原因。本轮没有重新执行公开 `npm run check`，没有新增完整矩阵成功、稳定性能或真机结论。

### 实际路由输入与单页启用

[实际发送与 SDK 入口捕获](wechat-route-input-runs/2026-10-15T11-14-42-738Z-0e144dbd/capture.json) 的真实调用栈是 `triggerAppRoute → AppserviceMessager.triggerOnEvent`，工具侧从 `simulator.appConfig.page[path]` 取单页配置；发送方法入口和 SDK 入口的 `page.window` 均只有 `usingComponents`。因此缺字段已经存在于工具发送端，而非仅凭 SDK 下游解析推测。早先静态找到的两个 Navigator 原型没有运行在这条路径上；更早的配置生成/合并环节没有完整归因。[独立审计](glass-easel-engine-audit-runs/2026-10-15T11-26-16-181Z-780d7acb/audit.json) 验证两份实际运行模块包含安装包精确成员，哈希差异来自 Node 包装，并复核断点/订阅清理。

据此新增 `pageGlassEaselWebview` 构建选项，只在显式请求时向每个页面 JSON 写入 `glassEaselWebview:true`，保留原有懒加载与框架请求。[9526 原始诊断](component-engine-runs/2026-10-15T11-16-45-726Z-aceb6a3a/probe.json) 已确认两端实际 glass-easel，但诊断脚本误从 `_activeContext()` 读取分配器，提前失败，0 项行核对；原结果保持 failed，110 份原始构建输入已完整封存。修正为读取实际 `renderBackend._elementIdGen` 后，复用原工程、原端口，未重编译或重开；实际函数为递增及释放后回收，旧随机分配器为 null。

[首次继续的 42 项](component-engine-continuation-runs/2026-10-15T11-20-11-520Z-8b9dab0a/probe.json) 通过字段、布局、查询和原有门槛，但原见证只读旧引擎属性，glass-easel 的 `nativeIds` 为 0，因此不作为完整原生身份验收。新增只读后端见证后，[第二次完整 42 项](glass-easel-identity-runs/2026-10-15T11-24-30-977Z-f0364dbe/probe.json) 逐项核对逻辑 ID/反向映射、视图自身 ID/反向映射及实际 DOM 数据顺序与 32px 行高，累计 61000 个宿主见证全部通过。包括 100/1000/5000 行安装、可见/隐藏更新、恢复、重排、删除、追加、清空；没有 SDK 补丁、随机源修改或碰撞后重试。

独立审计还核对 9525/9526 的产物差异仅为所有单页 JSON 的一个启用字段和 App 构建标记，业务 JS、模板、组件及回调栅栏字节不变。新增身份契约覆盖 ID 缺失、重复、两端错配、反向映射覆盖与真实 DOM 数据错误，允许不同生命周期复用释放后的 ID。完整十三组矩阵入口复用该封签工程，并在每页确认实际引擎、每个组件样本核对双端原生身份；未放宽原时间或正确性门槛。

历史诊断另保留：首次静态原型断点未命中；一次把观察订阅放在将被暂停的同一 UI，观察器随之冻结导致 20 秒超时，后由独立 UI 恢复并重做捕获。它们是诊断错误，不能归为 SDK 应用故障。此候选没有旧引擎的 DOM inspector 适配器，不能直接套用旧 `--release-debug-records` 控制，也不能拿两种控制环境的耗时直接算净收益。

当前完整实验回归开发/默认各 **195/195**，测试与超时门槛未改；[123 份当前输入、源码与日志封签](glass-easel-engine-checks-runs/2026-10-15T11-28-09-105Z-d656bef7/checks.json) 同时保存此前各 187/187 的日志，二者不混为同版源码。旧并行开发 186/187 失败和原封签继续保留；本轮没有执行公开 `npm run check`。

完整矩阵复用命令：`WECHAT_COLUMN_COMPONENT_PORT=9526 node benchmarks/run-wechat-column-component.mjs --engine-probe=benchmarks/results/glass-easel-identity-runs/2026-10-15T11-24-30-977Z-f0364dbe/probe.json`。它只重连与该证据匹配的既有工程，要求完整双端身份候选通过；不是默认构建入口，也不允许拿首次没有原生 ID 的 42 项结果替代。

### 完整引擎候选矩阵：通过与剩余性能问题

[完整矩阵结果](wechat-column-component-runs/2026-10-15T11-27-20-352Z-f3b35de9/results.json) 及[逐格报告](wechat-column-component-runs/2026-10-15T11-27-20-352Z-f3b35de9/README.md) 在同一 9526 封签工程完成全部十三组、三个规模、一轮预热和三轮正式采样：**1053 个正式样本、1599 项正确性校验、52 次实际引擎捕获、13 张截图、SDK exception 0**。1353 项组件校验逐次执行双端原生身份见证，累计 1710520 个宿主通过；这是跨步骤累计量，不是同时存在或全程唯一的节点数。原模型、页面视图、七字段、分支、32px 行高、精确补丁、独立重放和页面/组件 callback 栅栏均未放宽。111 份实际构建/运行输入与在线/归档产物前后哈希匹配；本轮没有 `--release-debug-records`、强制 GC、SDK 补丁或碰撞后重试。

共有 **23 次自动化 RPC 超时后恢复**；只继续查询原 job，没有重发业务操作或剔除对应耗时。这些记录全部保留，不能把 exception 0 表述为工具通道零异常。[独立离线审计](component-engine-matrix-audit-runs/2026-10-15T11-59-20-341Z-3c6de403/audit.json) 核对全部必需单元恰好一次、52 次两端实际 glass-easel 和递增分配器、全部组件样本身份覆盖、输入/产物/截图哈希，并从全部三轮原值重算 27 格 × 13 组的中位数和 min/max。审计自身源码及完整运行日志也已封存；它核对覆盖与汇总，不是独立重放 1710520 条原生映射。

5000 行仍有明显慢样本，以下每格按第 1/2/3 轮列出全部毫秒原值；组件确认包含本组件组最后一条原生 callback，不用页面 callback 冒充全部组件完成。

| 组 | 安装：页面 callback | 安装：组件全部确认 | 单行更新：组件全部确认 |
| --- | --- | --- | --- |
| Native value | 3391, 3765, 19163 | 3415, 3788, 19186 | 33, 29, 37 |
| Vue Mini | 17780, 3084, 3620 | 18033, 3229, 3780 | 46, 40, 42 |
| 公开 defineComponent | 3196, 3218, 3018 | 3318, 3369, 3165 | 45, 46, 42 |
| 公开组件 lists | 17824, 4682, 4674 | 18349, 4819, 4715 | 49, 45, 49 |

页面 flat-local 安装原值也为 1664, 16048, 15388 ms；可见慢样本并不限于 Solid 组。三轮模拟器数据不能证明稳定性能修复或组间普遍胜负；本轮环境与旧显式清理环境不同，不能据此计算引擎切换的净收益。下一门槛是在当前实际引擎与同一业务上捕获慢样本的阶段/CPU/分配证据，再做单变量对照；SDK 旧随机分配器兼容方案、剩余历史内存保留/超时因果、旧 path 原因和真机门槛继续开放。原 exparser 矩阵的失败状态保持不变，不拼接样本或回填成功。

本轮审计脚本首次在已完成断言后的自归档处将 `import.meta.url` 字符串误作文件路径，导致 ENOENT；[失败审计](component-engine-matrix-audit-runs/2026-10-15T11-59-01-550Z-d120b5d1/audit.json) 和匹配其哈希的原脚本已保留。改用 Node 支持的 URL 对象后上述新审计通过，未改矩阵输入、测量、断言或历史结果；此错误不归因 SDK。经验记入 PCR，AGENTS.md 保持无差异。

### glass-easel 慢样本与逻辑端观察器

当前结论：显式 glass-easel 候选的身份矩阵已通过；独立逻辑观察控制已完成完整十三组复测和两层审计，本轮未见15–25秒慢样本，但默认SDK稳定性能和原AppService退出原因仍未关闭。[完整复测](#显式逻辑观察关闭的完整矩阵)。平铺观察开关的两种顺序虽均有明显耗时差，四腿实验仍因运行中编辑封签runner而最终输入校验失败，不能晋级完整通过。[新诊断、失败和实现边界](#平铺顺序对照与窗口上限)。新增 [四组、三轮阶段诊断](glass-easel-stages-runs/2026-10-15T12-04-44-828Z-ec52ef16/probe.json) 完成 **12 个 5000 行安装样本、324 项原正确性校验、12 次双端实际引擎捕获**，全部通过。每页保留 100/1000/5000 的原九步历史、45 秒 settle 与 300 秒操作预算；减少跨页组数并加入 CPU/分配采样、官方更新阶段和 10ms 心跳，所以这些数值只用于定位，不能当无插桩正式 benchmark。原始补丁、快照、全部宿主双端身份和 profile 文件另存并哈希封签，未强制 GC、清控制台、删调试索引或修改 SDK。

[离线阶段分析](glass-easel-stage-analysis-runs/2026-10-15T12-15-24-140Z-ad8f85f9/analysis.json) 显示两个不同层次：原生调用同步返回本身已慢，且逻辑线程心跳被长时间阻塞；多数对应 CPU 样本在注入 inspector 的 onChildListChanged 子树中。以下毫秒数均为单个原始诊断样本；CPU 列是采样 timeDelta 权重，覆盖 profile 窗口，不能与阶段毫秒精确相加减。

| 样本（0 起算轮次） | 页面 callback | 组件全部确认 | 原生调用返回 | 最大逻辑心跳间隔 | 观察回调子树采样 ms |
| --- | --- | --- | --- | --- | --- |
| flat-local / 0 | 18055 | 无组件 | 14468 | 15128 | 10701.742 |
| Native value / 0 | 3082 | 3449 | 262 | 601 | 0 |
| Native value / 2 | 21936 | 22046 | 16365 | 17284 | 11873.474 |
| Vue Mini / 1 | 6120 | 6589 | 3069 | 3598 | 0 |
| 公开组件 / 1 | 20663 | 21317 | 14652 | 16747 | 11456.381 |

Native value / 2 的官方更新记录中，pending→updateStart 为 18815 ms，updateStart→updateEnd 为 914 ms；对应快样本 / 0 为 1581/738 ms。flat-local 的监听能力存在但记录数组为空，不补造阶段值。Vue / 1 的较慢样本没有该观察器热子树，说明它不能解释所有剩余成本。

[实际热帧源码捕获](glass-easel-observer-runs/2026-10-15T12-16-20-858Z-31c5e33e/capture.json) 及[聚焦代码证据](glass-easel-observer-code-runs/2026-10-15T16-17-23-641Z-a1c054fa/code.json) 绑定 AppService 875、真实上下文 12、scriptId 76、736249 B 注入源码及其 SHA-256。DOM/Exparser 两个适配器共享逻辑树且观察开启；`onChildListChanged` 在父 ID 已登记后，对每个变更重新 `getChildren`，遍历虚拟节点，部分路径还 `indexOf` 找兄弟。实际 CPU 链路由 setData/WXML 插入进入该回调。源码存在随孩子数量增长的重复遍历机制；尚不能把全部耗时精确分配给单行算法或直接宣称普遍复杂度已测定。

[REA 摘要](glass-easel-observer-runs/2026-10-15T12-16-20-858Z-31c5e33e/rea-summary.json) 对这份实际注入脚本解析成功、零解析失败；语义图达到节点上限后截断，存在大量未知，不能称全链路验证。未找到与安装 ASAR 成员逐字节一致的来源；当前来源是实际运行脚本，而不是已确证安装包成员。完整 SDK/注入脚本保留仓库外，库内仅存哈希和必要片段。

观察开关对照的前两次失败分别归档。首次在完整文档异步伪元素查询处超时，18 项已通过、5000 安装尚未执行；[失败记录](glass-easel-observation-control-runs/2026-10-15T12-22-44-718Z-7c2607df/probe.json) 保留。[独立通道恢复](glass-easel-document-recovery-runs/2026-10-15T16-14-34-381Z-5db4874d/recovery.json) 使用一次真实 backend render，116 ms 后原生回调到达，1000 行业务、trace、观察状态和进程未变，原自动化通道恢复，仅删除本探针的两个方法。第二次在已有 CPU 采样下修改间隔被拒，仍未执行 5000 安装；[原失败与恢复状态](glass-easel-observation-control-runs/2026-10-15T16-15-12-049Z-a1a1a2c6/probe.json) 保留。后续对照不新增或停止未知来源的 CPU 采样，文档登记及真实渲染收尾均放在计时外。这些诊断失败不能算应用失败，也不能被后来成功回填。当前尚无稳定性能修复、默认引擎修改或真机结论。

第三次 [观察开关对照](glass-easel-observation-control-runs/2026-10-15T16-16-49-442Z-c7e12442/probe.json) 只完成 **79/432 项校验、3/16 个安装样本、2 次观察状态恢复确认**，仍为 failed。flat-local 的唯一完整 ON→OFF 对照为页面 callback **34438/1791 ms**、原生同步返回 **30796/57 ms**、最大逻辑心跳间隔 **31727/236 ms**；实际业务补丁逐字节相同、模型相同，两次安装均通过完整行字段/分支/行高和独立补丁重放。Native value 的第三个样本只有 ON，页面/组件确认 **42872/42892 ms**，没有 OFF，不把两种确认时间冒充开关对照。随后 `hidden-range` 涵盖的业务、查询、身份或状态读取阶段中某处超时，因未保存精确子阶段，不能定位为该业务步骤执行失败。

[部分样本独立审计](glass-easel-observation-audit-runs/2026-10-15T16-24-30-567Z-d4670e07/audit.json) 仅对上述已落盘部分完成：核对严格协议前缀、全部三个原始安装（含 Native 全 5000 个双端映射）、平铺成对补丁/调用数/字节、两次已确认恢复，以及失败源与样本哈希。审计明确 `measurementState=failed`、`completeExperiment=false`；审计完成不使实验通过。当前只有顺序单对，反向轮次未执行，既有 profiler 状态未知，不计算稳定净收益，也不拼接早先两次失败。

[独立进程见证](glass-easel-exit-runs/2026-10-15T16-23-18-725Z-eca6748f/capture.json) 两次确认 AppService 875 的 PID 为 **0**，而实际视图 948/PID76564、UI874/PID99228 仍存活。目标已退出，无法补做观察器恢复；第三组不能写 restored，也未重启或以新窗口替代现场。该时间新产生的 dump 记录 PID99248、创建于 11:16:51、崩溃于 16:19:25 UTC；[只读 LLDB 分析](glass-easel-crash-analysis-runs/2026-10-15T16-25-33-532Z-126846f2/analysis.json) 显示 **EXC_BAD_ACCESS，code=1，地址 0x0**，无 `v8-oom-location` 注解，不能写成 OOM。仅四个未命名/稀疏符号栈帧，最近符号偏移很大，不能从显示的近邻符号命名崩溃函数；缺故障前875→99248直接映射，时间关联也不等于进程或观察器致崩因果。这与旧9515的视图退出/OOM关联是两个现场。

[两个同模型原生子代理的只读独立复核](glass-easel-observation-review-runs/2026-10-15T16-26-28-165Z-9b06df40/review.json)结论一致：变量是整条 inspector 链路；完整 getDocument 与一次 render 不证明后续异步查询/UI队列已排空，reset 不取消既有 Promise；恢复应先归档证据、确认原 job 状态，并只归还自身拥有的资源。Paseo CLI/配置工具不可用，使用原生回退，不宣称不同模型族委员会。子阶段/job与恢复边界的落地见下节；下一项仍需补轻量消息/收尾见证，再在健康独立目标缩为 flat 单臂 AB/BA。保持原45秒/300秒门槛，避免无条件 reset/full-tree 流量扩散。该诊断不修改框架默认行为，稳定性能、崩溃原因和正式全协议复测继续开放。

#### 长任务归档与失败保全

已补 [长任务阶段与结果钩子](../wechat-long-call.mjs)：原 API 保留只提交一次、JSON 字符串轮询；诊断可记录唯一 job ID、提交/轮询/结果完成/归档/释放阶段，错误带最后已知业务和释放状态。结果归档钩子完成后才删除目标 job；归档失败保留原结果，释放回执丢失只记录请求已发出，不误写为业务未完成或保证 job 仍在。释放后的日志钩子失败时，宿主错误的非枚举 benchmarkLongCallResult 保留已完成值，避免丢掉最后副本。[该 helper 的十一项回归](../tests/wechat-long-call.test.mjs)及[逐 job 档案四项回归](../tests/wechat-job-archives.test.mjs)通过，覆盖删除/篡改、错配、未确认释放及删除字段降级绕过。[最终完整实验回归](glass-easel-diagnostic-checks-runs/2026-10-15T16-40-01-000Z-97dcae39/checks.json)串行执行，开发/默认各 **204/204**，输入前后哈希一致，日志和相关源码已封签。先前199/199、203/203属于修补前版本，保留各自范围。最初档案篡改测试13/14通过，是测试误以为校验器错误文案含hash；改为断言稳定错误码后才通过，未放宽档案校验。这是诊断传输验证，没有新性能数值，公开 check 未重跑。

[观察对照入口](../probe-glass-easel-observation-control.mjs)已接入：逐项记录业务、快照、属性、身份及状态子阶段，业务/快照/属性结果先分别落盘并哈希，再释放 job。切换前持久化目标身份与原观察状态；成功分支仅恢复原观察标志，不额外 resetDocument；失败不再尝试恢复，而是留下含原基线的待独立检查现场。恢复和最终校验各自记录阶段，避免误报setup。恢复前还要求全部自有长任务已返回，且独立读取的 PID 与本轮初始 PID 相同；这仍不是异步 inspector/UI 队列排空证明，完整全树对照也没有重新执行。

[真实退出检查](glass-easel-observation-control-runs/2026-10-15T16-34-32-307Z-16e1681f/probe.json)已运行：独立通道读到原875的PID为0，入口按预期拒绝，业务/快照 job、安装样本和恢复次数均为0，未连接原目标自动化通道或对其求值。这是退出检查的成功验证，该运行自身仍按 failed 归档。

旧失败实验的审计改为核对原归档脚本并显式列出当前 helper/诊断入口漂移，其他未审阅输入漂移继续拒绝；不改旧 hash。新格式显式标记版本2，强制逐job文件哈希、ID/方法/归档及释放状态一一对应；仅固定已核对原脚本hash可走旧格式，不能靠删jobs字段绕过。[更新审计](glass-easel-observation-audit-runs/2026-10-15T16-40-12-061Z-97091436/audit.json)仍只确认三个原样本、一个平铺顺序对和原79项前缀，不晋级为完整实验。下一门槛仍是异步消息/收尾见证、健康独立目标的平铺 AB/BA，再考虑正式全协议复测；稳定性能及崩溃归因未关闭。上述更新写入 PCR 主题记录，AGENTS.md 保持无差异。

#### 平铺顺序对照与窗口上限

结论限于诊断：四个独立封签工程、独立 AppService，原 100/1000/5000 九步历史，ON/OFF 再 OFF/ON 的 **108 项业务校验、216 个先归档后释放任务、116 个收尾见证**均完成，原始数据独立复核。整次实验仍是 [failed](glass-easel-observation-abba-runs/2026-10-15T16-55-01-499Z-5e3372b7/probe.json)：最终封签发现执行期间修改了 `run-wechat-column-component.mjs`，这是操作者误判输入范围造成的失败；不能回填成功，也不放宽正式验收。[失败终态诊断审计](glass-easel-observation-abba-audit-runs/2026-10-15T21-14-40-180Z-2857dd58/audit.json)显式列出该唯一输入漂移，保持 `measurementState=failed`、`completeExperiment=false`，其余输入、在线/归档产物、业务重放、成对补丁和所有 job 档案均核对。原始 check 文件的哈希由审计首次封存，不冒充失败 finalizer 已封签。

| 顺序/观察 | 5000 行 callback ms | 原生同步返回 ms | 最大 10ms 心跳间隔 ms |
| --- | ---: | ---: | ---: |
| 第一对 ON | 13534 | 10421 | 11003 |
| 第一对 OFF | 1593 | 50 | 215 |
| 第二对 OFF | 1465 | 46 | 205 |
| 第二对 ON | 13958 | 10777 | 11336 |

每腿只在空文档登记一次，初始已发送节点均为4，SDK相关函数源码哈希一致；自有监听只保存消息名和计数/时间，ON 两腿各累计28308条消息，OFF为0。每次 ON 的5000安装操作窗口包含9003条attributeModified、1001条characterDataModified、4001条childNodeInserted及1条childNodeRemoved；整腿消息量不能全归给安装。见证要求两次真实 backend render 回调、既有登记 Promise 完成和至少200ms无新观察消息；这不证明全局 inspector/UI 队列排空。自有监听和逐步额外 render 改变诊断环境，不能把差值当纯观察器净成本或正式收益；本轮还执行过短暂 Node 契约测试，宿主负载未隔离。

第一对成功后释放自己的两个工程，再运行反向一对以适应工具窗口上限；驻留工程负载存在边界，ABBA顺序不能消除它。最初 [启动失败](glass-easel-observation-abba-runs/2026-10-15T16-46-29-033Z-d8940e42/probe.json)只完成前54项，[其部分审计](glass-easel-observation-abba-audit-runs/2026-10-15T16-52-35-060Z-3dcbbbe7/audit.json)不晋级通过。随后 [CLI输出捕获](glass-easel-observation-abba-runs/2026-10-15T16-52-14-592Z-620b86a6/probe.json)确认code10“已经打开多个项目窗口”；CLI竟返回退出码0，SDK又丢弃输出，错误被误写为服务端口/连接问题。新的 [CLI控制契约](../tests/wechat-cli-control.test.mjs)覆盖内容报错、关闭回执与真实目标退出的区别以及不重复提交关闭；首次释放脚本因过早检查退出失败，记录保留，后续只轮询该请求，不重复关闭已退出工程。

两批成功诊断腿分别在 [首对释放记录](glass-easel-completed-pair-release-runs/2026-10-15T16-54-21-123Z-a3b8ba99/release.json)和 [四腿结束后释放记录](glass-easel-completed-pair-release-runs/2026-10-15T21-14-58-947Z-48d47729/release.json)核对精确工程、原进程身份及实际退出；原失败目标875/PID0、948/PID76564、874/PID99228保持不变。没有关闭、重启失败窗口或把新工程成功替代原崩溃原因。

[正式 runner](../run-wechat-column-component.mjs)新增显式 `--glass-easel --disable-logical-observation`，与旧 `--release-debug-records` 分开且互斥。它只关闭实际逻辑上下文中 DOM/Exparser 共享树观察，保留 adapter.enabled/mode；没有全树登记、索引删除、清控制台、事件监听、心跳或额外 render 栅栏。所有臂/预热一致应用，原样保留45秒/300秒、结构步骤、三轮及双端身份门槛。长任务逐项归档后释放，失败记录 deferredCleanup，禁止恢复、导航或重提交。控制绑定PID、context、实际页面/树引用和唯一token，实时检查空视图，切换前持久化原状态；checkpoint异常锁定，恢复前检查自己仍持有禁用状态。[七项契约](../tests/wechat-logical-observation.test.mjs)覆盖重入、同路由换pageId、状态漂移、进程/路由变化、未收尾、落盘失败和失效空视图。实现仍是显式模拟器环境控制，未修复 SDK 默认观察器或证明真机收益。

[当前完整实验回归](logical-observation-checks-runs/2026-10-15T21-15-58-518Z-7e22dbbb/checks.json)开发/默认各 **214/214**，串行执行，相关输入前后哈希一致，日志及五项相关源码另存。新的 [完整十三组复测](wechat-column-component-runs/2026-10-15T21-17-39-037Z-b85f4603/results.json)已完成，两层审计通过，具体样本与边界如下；不引用诊断值填入正式表。明确移除 `WECHAT_SKIP_BUILD`/`WECHAT_CONNECT`，锁定45000/300000预算及单次启动；完整输入实际有114项，包含基础扫描外的builder补充项及新控制模块，运行期间不再编辑。公开 `npm run check` 本轮未重跑。

#### 显式逻辑观察关闭的完整矩阵

结论：显式 `--glass-easel --disable-logical-observation` 的 [正式运行](wechat-column-component-runs/2026-10-15T21-17-39-037Z-b85f4603/results.json)完成 **1053 个三轮正式样本、1599 项校验、52 次双端实际引擎捕获、1353 项组件身份核对（1710520 个宿主）、13 张截图**，SDK exception和RPC超时恢复均为0。原45秒/300秒预算、三个规模、业务九步和预热结构步骤保留，114项实际输入前后封签一致；没有CPU/分配采样、心跳、事件监听、全树登记、控制台清理、调试索引删除或额外render见证。长任务归档发生在页内时钟之外，宿主总运行时间不作为callback耗时。

[引擎/身份/封签与三样本汇总审计](component-engine-matrix-audit-runs/2026-10-15T22-23-39-784Z-0ced1f73/audit.json)和[全部原始任务重放审计](logical-observation-matrix-audit-runs/2026-10-15T22-23-47-440Z-7bcabdfd/audit.json)均通过。后者核对4551份任务档案的哈希、关联和顺序，重放1599次业务模型/快照/组件模型并逐项重建1053个完整测量对象；52个逻辑控制均有4个禁用态检查点且已恢复各自原观察状态，无deferred清理。

以下是5000条数据的安装三样本，单位ms、按各自round 0/1/2排列；组件组使用全部组件确认的 `componentCallbackMs`，页面组使用 `callbackMs`。窗口组实际仅渲染30行，单独标明。旧列来自[上一完整引擎候选矩阵](wechat-column-component-runs/2026-10-15T11-27-20-352Z-f3b35de9/results.json)，观察状态未被强制为ON；新列显式OFF。两轮的宿主负载、运行历史和结果归档策略有边界，不能从差值计算纯观察器净成本、严格ON/OFF因果量或生产收益。

| 组 | 实际WXML行 | 旧候选三样本 | 本轮显式OFF三样本 |
| --- | ---: | --- | --- |
| flat-local | 5000 | 1664 / 16048 / 15388 | 1635 / 1526 / 1655 |
| split-index | 5000 | 15255 / 1613 / 1606 | 1533 / 1699 / 1692 |
| flat-component | 5000 | 3271 / 3205 / 3203 | 2925 / 2864 / 3354 |
| split-component-hot | 5000 | 3596 / 3665 / 3657 | 3386 / 3382 / 3393 |
| split-component-scalar | 5000 | 19630 / 20981 / 4854 | 4784 / 4752 / 4983 |
| framework-split-component | 5000 | 3052 / 2997 / 4626 | 2815 / 2810 / 3351 |
| column-list-component | 30 | 28 / 29 / 112 | 28 / 28 / 27 |
| native-value-component | 5000 | 3415 / 3788 / 19186 | 2903 / 3089 / 3000 |
| native-deferred-component | 5000 | 12522 / 25547 / 2979 | 2767 / 2812 / 3027 |
| vue-split-component | 5000 | 18033 / 3229 / 3780 | 2985 / 3038 / 3314 |
| framework-sync-component | 5000 | 3244 / 18564 / 19788 | 3079 / 2958 / 3309 |
| public-component | 5000 | 3318 / 3369 / 3165 | 3133 / 3069 / 3235 |
| public-list-component | 5000 | 18349 / 4819 / 4715 | 3083 / 3050 / 3620 |

本轮所有正式步骤的callback/componentCallback最大为 **6064ms**，出现在标量属性组件5000行的show；该步骤三样本为5937/5999/6064ms。旧矩阵的15–25秒异常量级在本轮未出现，但完整5000行组件安装仍约2.8–5.0秒，不能把“没有旧尖峰”当作全部开销消失或无限期稳定证明。最高优先级仍是默认SDK环境下的稳定性能与glass-easel兼容/默认启用验收；现有控制是显式模拟器测量选项，未修改公开运行时、SDK包或默认引擎。

[正式运行后的只读现场核对](retained-failed-targets-runs/2026-10-15T22-24-37-182Z-14d1139e/witness.json)通过独立健康9518通道只查询目标元数据/PID：旧875仍为PID0，948/PID76564、874/PID99228保持不变；没有在失败目标执行脚本、恢复、关闭或重启。旧四腿封签失败、AppService退出归因、内存/普通查询通道及旧path原始证据缺口继续保留。用户暂无手机，真机和物理输入仍未验收。复现命令与两层审计入口已补入[基准说明](../README.md)，PCR进度只更新主题记录，AGENTS.md无差异。

### TSX 原生兼容性与引擎诊断传输

2026-10-16：显式glass-easel下的[新建TSX应用完整验收](wechat-tsx-app-runs/2026-10-16T02-27-38-092Z-1626798a/verification.json)通过十项业务检查、十次逻辑/原生节点核对和三次实际双端引擎捕获，异常0。覆盖双实例隔离、属性及嵌套属性、子事件、具名/默认插槽、实际隔离样式、Show卸载/重建、多页事件及返回。WeakMap身份见证显示primary实例1卸载后变为3、secondary始终为2；原生ID18合法复用，返回仍为实例3。自有WeakMap已删除。AppService/UI PID保持11485/11469，首页视图11518返航不变，另一页视图11568。

[引擎诊断真实SDK传输对照](component-engine-transport-runs/2026-10-16T02-18-23-392Z-72fabd37/verification.json)发现并修复诊断自身的句柄保留：旧helper三次捕获从0累积10/20/30个，改为外层等待后JSON字符串信封传输，三次均维持原30个且ID集合完全不变。业务、路由、构建及三个PID不变；没有GC、释放对照生成句柄或重开工程。旧helper重建哈希与历史完整矩阵输入一致。首份异步归档实际已是修改版，已保留scope-correction，不冒充before。

[独立离线审计](tsx-native-compatibility-audit-runs/2026-10-16T02-35-20-421Z-ccb6ad69/audit.json)逐项重放十步原始数据、全栈实例连续性、双端ID正反映射、插槽/实际样式、共享vendor引用、实际引擎与PID；65项源码/运行依赖、22项在线及归档产物、截图和真实SDK对照输入均匹配。新增验证相关回归的[封签运行](tsx-native-checks-runs/2026-10-16T02-29-48-456Z-fb2a8108/checks.json)开发/默认各236/236通过，包含全部实验测试及6项TSX应用契约；它不是公开check全部重跑，也不覆盖新审计器本身。

此前保留的9540场景在父值4、子原生文本暂为2时验收失败；[同现场只读复查](retained-tsx-native-runs/2026-10-16T02-26-35-536Z-b4cee530/probe.json)已收敛到4，未重发动作。新增有界原生只读等待仅允许数据/文本延迟，身份等错误立即失败。新9541完整运行无pending重试。失败场景未重开，原始失败不晋级。

历史目标现状更正：2026-10-15的旧875/948/874现场见证只证明当时状态；本次真实SDK快照三者均已不存在，不能继续描述为当前仍存活。没有证据归因其消失原因。本次新建工程的成功不修复旧退出或path根因。

边界：本次是显式glass-easel应用功能验收和诊断传输修复，未改SDK包、公开运行时及默认引擎；未关闭逻辑观察，不测性能。TSX For/列表兼容、默认SDK稳定性能、5000行残余成本、剩余内存/退出因果和真机仍开放。复现离线审计：`node benchmarks/audit-tsx-native-compatibility.mjs <TSX verification.json> <transport verification.json> <checks.json>`。

#### TSX For 列表兼容性补齐

2026-10-16：[新建glass-easel列表工程](wechat-tsx-tasks-glass-runs/2026-10-16T02-42-01-657Z-acc161ad/verification.json)十四项实际WXML业务、十四次逻辑/原生身份核对及[独立离线审计](tsx-tasks-glass-audit-runs/2026-10-16T02-42-19-224Z-6837b91e/audit.json)通过。覆盖单行叶补丁、带本地状态的重排、移位后旧handler、删除后旧handler失效、输入/新增、Show隐藏/重建、旧重建handler失效、空态及空态后延迟创建。初始三行实例1/2/3在重排后保持身份；删除实例1后，新任务为实例4且合法复用ID39；Show重建为实例5/6/7，清空后实例8合法复用ID79。实际DOM顺序/字段/尺寸、每个双端正反ID映射均核对，零行仅在明确隐藏/空态允许。

60项源码/运行依赖及10项在线/归档产物封签，实际两端为glass-easel，AppService/视图/UI PID为23934/23950/23911且前后未变，异常0；自有WeakMap已移除。单行变更仅有5个第0行叶路径及统计字段，没有整行、整表或其他行覆盖。截图已实际查看，初始三项、空输入和禁用添加按钮正常。这是功能兼容性，不是5000行性能或物理输入结论。

前两份结果均保留：9542在第二步被过时“必须整行.node”断言拒绝，实际叶补丁与节点正确；9543十四步通过但snapshot.expected存的是可变数组引用，离线审计失败，不能作为完整封签通过结果。后续改为采集时structuredClone，另建9544完成本次完整运行，未重开失败9542场景，也未回填9543。编译器/运行时未改动，教训写入PCR。

下一门槛仍是默认SDK稳定性能、默认启用/回退方案及5000行剩余成本。当前小型TSX应用与For示例补齐了候选的功能门槛，不代表所有应用或设备兼容性，也不关闭历史超时、退出、内存及path根因。

列表验证修正后的[相关回归](tsx-compatibility-checks-runs/2026-10-16T02-42-56-690Z-92320f19/checks.json)开发/默认各 **242/242**，包含全部实验测试及TSX应用6项、列表6项；源码归档与两次测试前后封签、日志哈希匹配。这不是完整公开check，没有将原236项日志替新helper背书。

### inspector 子节点遍历候选与真实消息核对

2026-10-16：已实现仅用于诊断的 [候选回调](../experimental/inspector-child-list.mjs)。父节点已发送且子节点已展开、模式为 `shadow-skip-virtual` 时，通过真实 `parentIndex` 和相邻透明虚拟节点寻找前驱，避免每次子节点通知都枚举整个父节点。未知/未展开节点、其他模式或无法确认的父链退回原回调；整批位置预检在任何消息发出之前完成。SDK 安装包、公开运行时及默认引擎均未改变。

先对已捕获且有哈希的真实 SDK 方法做 [18 组离线重放](inspector-child-work-runs/2026-10-16T02-53-43-924Z-281c1e15/replay.json)：5000 次合成逐条追加、父节点已展开时，原实现父级枚举及 `indexOf` 各访问 12502500 项，候选父级枚举和 `indexOf` 均为0，局部虚拟节点枚举4999次，插入消息逐字节相同。未展开的计数路径保持原实现，仍可能有二次增长；此重放不模拟完整格式化、真实通知频率或实际耗时。首次计数遗漏生成器递归的失败另存，未回填。

真实工具使用同一显式 glass-easel 构建、AppService/视图/UI PID **39845/39936/39820**，依次完成 [候选](wechat-inspector-child-list-runs/2026-10-16T03-01-19-552Z-ce3c2aac/probe.json)、[原实现](wechat-inspector-child-list-runs/2026-10-16T03-05-24-274Z-eb201fe3/probe.json)、[候选消息独立核对](wechat-inspector-child-list-runs/2026-10-16T03-09-53-722Z-a712a9b3/probe.json)。每轮100/1000/5000行各14步，共42项业务/实际WXML/补丁重放、84个原始任务归档，保持原45秒settle及300秒操作预算。三轮分别通过 [候选审计](inspector-child-list-audit-runs/2026-10-16T03-04-05-708Z-cd4de1a7/audit.json)、[原实现审计](inspector-child-list-audit-runs/2026-10-16T03-07-26-922Z-75e14e3b/audit.json)、[消息轮业务审计](inspector-child-list-audit-runs/2026-10-16T03-11-45-343Z-63692d6c/audit.json)。成功分支恢复自有描述符、观察器及原适配器状态；异常0，三轮PID相同。

[跨轮及消息独立审计](inspector-child-list-comparison-runs/2026-10-16T03-12-31-034Z-2f353b74/audit.json)核对原始任务、同构建/产物/引擎、两轮每步各类消息数量一致；第三轮由独立全子节点枚举生成预期，核对 **12218条插入和12218条删除，共24436条**实际消息的节点、父节点及前驱ID，错误和预期消息待处理数均0。格式化保持真实SDK `_getCDPNode`，没有用替身消息充当通过。该场景未覆盖全部插槽、组件、未展开状态及其他inspector模式；“预期消息待处理数0”和200ms静默栅栏不证明所有全局异步队列已排空。

以下为5000行的各一次实际callback，单位ms。原实现运行发生在候选之后，同一工程保留执行历史、宿主负载未隔离，两版runner的复用准备不同；这不是平衡的严格A/B，也不是稳定收益估计。

| 步骤 | 原实现 | 候选 | 原实现枚举返回子节点项数 | 候选枚举返回子节点项数 |
| --- | ---: | ---: | ---: | ---: |
| install | 18617 | 4868 | 25025000 | 20000 |
| show | 4980 | 4966 | 30002 | 20000 |
| move | 11623 | 12682 | 5005 | 4 |
| remove | 11694 | 12618 | 5000 | 0 |
| append | 11962 | 11296 | 10012 | 8 |

真实install两轮均5000次通知、5000条插入；枚举返回项数含格式化所需枚举，不等于独立原生DOM节点数。候选显著减少此安装路径的重复工作，但show及结构步骤仍慢。候选move/remove/append分别还有45005/44996/44996条attributeModified消息，同步调用段约6.2–6.5秒；这是下一项分解线索，尚未证明这些消息的纯因果成本。第三轮消息oracle重新进行全枚举，5000行install为18710ms，**不得混入性能比较**。

两项预检失败单独保留：[9545](wechat-inspector-child-list-runs/2026-10-16T02-56-49-851Z-7d00659b/probe.json)错误地假定默认开启inspector，安装候选前被拒；其实际DOM/Exparser及观察状态为false。本次9546三轮起始状态均为true，不可互相推广。[手写复用路径错误](wechat-inspector-child-list-runs/2026-10-16T03-04-59-379Z-0c7f9377/probe.json)发生在连接前，0业务任务；入口现直接从已完成且已审计记录派生工程路径，取消手写路径。失败目标不关闭或重开。

为释放窗口，仅关闭已完成独立审计的自有9541和9544工程：[9541释放核验](audited-tsx-app-release-runs/2026-10-16T02-55-11-828Z-bc960dca/release.json)、[9544释放核验](audited-tsx-app-release-runs/2026-10-16T03-00-30-141Z-f3043446/release.json)均确认精确构建、产物、目标/PID匹配、目标实际消失，其他工程目标/PID不变。9546成功场景保留，可在审计和身份校验后复用；没有借成功工程覆盖旧失败。

新增9项候选/消息oracle契约覆盖局部前驱、虚拟节点、批次回退、500次确定性增删移位，以及错误前驱和消息未送达拒绝清理；最新[相关回归封签](tsx-compatibility-checks-runs/2026-10-16T03-12-47-159Z-bfa49e19/checks.json)开发/默认各251/251通过，源码和日志前后哈希匹配。这不是完整公开 `npm run check`。

上述子节点候选后的结构慢步骤已进一步完成下节的重复属性通知对照；两项均仍是诊断候选，SDK默认和公开框架没有部署这些修改。默认SDK稳定性能、组件成本、glass-easel默认启用/回退及历史/真机缺口仍开放。

### inspector 重复属性通知的因果对照

2026-10-16：5000行结构操作的主要慢路径已缩小到重复属性消息分发。夹具的重排/删除/追加按原协议发送整表，不能改为稀疏更新冒充同标准提速；glass-easel产生properties通知后，SDK viewer和observeRoots读取当前属性并同步转发给CDP监听器，没有比较此前已发送值。实际[source capture](glass-easel-observer-runs/2026-10-15T12-16-20-858Z-31c5e33e/capture.json)绑定运行时SHA-256 `4cd125dd609df5f43462ff3dffa9ea15b90a1387e264764bdfd9542a716b5090`；本轮统计真实调用，未用合成消息推断频率。

先完成[全消息属性计时](wechat-inspector-child-list-runs/2026-10-16T03-21-15-041Z-5e76a843/probe.json)及[42项业务审计](inspector-child-list-audit-runs/2026-10-16T03-23-32-349Z-2ae05fef/audit.json)：5000行move为45005条属性通知，值全部与此前CDP载荷相同；remove/append各44996条，其中44994条相同、2条改变。同步属性回调约6.2–6.4秒，其中同步消息分发约6.1–6.3秒。计时为包含下游调用的同步段，不能解释为独占CPU或完整异步前端耗时。

随后使用同一构建、目标及PID **39845/39936/39820**，完成[显式过滤候选](wechat-inspector-child-list-runs/2026-10-16T03-24-16-182Z-15e240a1/probe.json)与[恢复全消息对照](wechat-inspector-child-list-runs/2026-10-16T03-26-16-610Z-39899eb6/probe.json)。两轮都保留上节的子节点候选、相同业务/WXML/补丁及属性探针代码，仅 `--filter-attributes` 不同。过滤只跳过已知节点且与此前CDP载荷相同的属性消息；真实变化、未知节点及其他消息照常发送。未知节点不会仅因收到一次属性消息就转为可信缓存。

两轮各42项业务/真实WXML/补丁重放、84个原始任务及恢复门槛通过：[过滤业务审计](inspector-child-list-audit-runs/2026-10-16T03-25-52-438Z-4a79c2ef/audit.json)、[对照业务审计](inspector-child-list-audit-runs/2026-10-16T03-28-26-871Z-77eb857f/audit.json)。额外保存完整CDP节点属性种子及所有尝试发送的属性消息，由独立auditor重建原消息/过滤消息两份属性表，逐条验证被跳过的消息不改变属性状态、逐步核对两份属性表相同及计数与真实消息出口一致：[过滤属性审计](inspector-attribute-audit-runs/2026-10-16T03-25-58-780Z-6d451787/audit.json)、[对照属性审计](inspector-attribute-audit-runs/2026-10-16T03-28-35-328Z-ddc61482/audit.json)。两轮各61069次种子载荷、164781次属性消息尝试；过滤跳过164715条，保留66条真实变化，未知0。每轮异常0，成功后恢复自有方法/原观察开关。

[42步跨轮比较](inspector-attribute-comparison-runs/2026-10-16T03-28-54-384Z-df6724ea/comparison.json)确认构建、产物、PID、目标、开关、runner/属性探针/子节点候选代码一致；每步属性名/变化分类数量及非属性消息数量一致。以下是5000行每步各一个callback，单位ms：

| 步骤 | 保留全部属性消息 | 过滤相同值消息 | 属性消息尝试 | 相同值 |
| --- | ---: | ---: | ---: | ---: |
| install | 4869 | 4916 | 5 | 2 |
| show | 4567 | 4464 | 4 | 2 |
| move | 11616 | 329 | 45005 | 45005 |
| remove | 11817 | 350 | 44996 | 44994 |
| append | 12209 | 340 | 44996 | 44994 |
| clear | 1273 | 1447 | 5 | 2 |

5000行move/remove/append同步调用由6433/6216/6342ms降到110/121/114ms，同步分发由6239/6050/6162ms降到不足1ms。过滤和恢复原分发时慢耗时随之消失/恢复，支持重复属性消息分发是本场景的主要贡献因素。顺序为先全消息诊断、再过滤、再恢复；每步单样本、保留执行历史、宿主负载未隔离，计数/计时/日志也增加开销，因此不发布为稳定百分比收益或正式框架排名。

**尚未部署SDK/公开运行时，不能关闭默认性能任务。** 过滤改变事件流；属性表等价不证明所有调试器消费者的通知语义等价。上面v1缓存累计61054个节点的缺口已由下节v2补充平铺场景的生命周期证据，组件/显式跨页见后续新节；全部消费者及稳定性能仍未验收。安装/显示仍慢，组件剩余成本仍需定位，再确定可落地修复并做完整稳定复测；默认引擎/回退、历史归因、旧path现场及真机仍开放。进度和教训只写PCR记录，AGENTS.md不变。

新增3项属性探针契约覆盖消息完整转发、已知/未知状态、显式过滤、特殊属性名、监听器抛错及所有权恢复；本轮[相关回归封签](tsx-compatibility-checks-runs/2026-10-16T03-29-02-473Z-6935aebb/checks.json)开发/默认各254/254通过，源码归档及前后哈希一致。范围是全部benchmark测试及TSX应用/列表契约，不是完整公开 `npm run check`。

### inspector 属性缓存生命周期与代际验证

2026-10-16：诊断缓存已拆为可单独核对的[缓存候选](../inspector-attribute-cache.mjs)与[计时/归档探针](../inspector-attribute-probe.mjs)。值按实际SDK节点对象存于WeakMap，数字ID只持有WeakRef；遇到ID换主或别名覆盖先撤销旧信任。删除使用此前捕获的子树关系，不依赖SDK仍保留getNodeById映射。文档读取、SDK重置、documentUpdated及模式变化均使缓存失效；并发或读取期间有修改时，过期结果仍原样返回给调用者，但不重新建立缓存。监听器部分分发后抛错时同样撤销信任，保留原异常，探针仍禁止把分发失败包装成正常恢复。

[首轮v2真实工具运行](wechat-inspector-child-list-runs/2026-10-16T03-43-14-406Z-c8d732b0/probe.json)及[42项业务审计](inspector-child-list-audit-runs/2026-10-16T03-44-19-806Z-e5b4ae61/audit.json)、[属性独立审计](inspector-attribute-audit-runs/2026-10-16T03-45-07-991Z-df2a808b/audit.json)通过。同一构建/目标/PID及原42步业务不变；164781次属性尝试中，164688条相同值被过滤，66条真实变化和27条未知状态均转发。未知27条来自更保守的删除失效，不沿用v1的旧节点信任。5000行install/show/move/remove/append为4863/4933/358/398/424ms；单步单样本，不能作为稳定收益或不同探针版本的净性能比较。

该轮100/1000/5000行安装后的缓存上界分别504/5004/25004，hide/clear后每次都回到空页面的4个固定节点；累计61063次失效删除，恢复自有方法后上界0、pendingDocuments为0。这个上界是缓存记录计数，不是实际存活对象、SDK索引或堆字节。另有独立 `--expose-gc` 子进程验证：缓存保持active且owned，SDK释放节点映射后节点WeakRef确实回收，再成功恢复；不把Node回收当作微信内存或SDK自身保留问题已解决。

随后在已审计空场景执行真实inspector `_reset`、resetDocument、composed/原模式切换及两次并发getDocument，再运行完整42步：[过滤生命周期轮](wechat-inspector-child-list-runs/2026-10-16T03-46-04-997Z-ae24ea65/probe.json)、[业务审计](inspector-child-list-audit-runs/2026-10-16T03-47-11-505Z-26000aa2/audit.json)、[属性审计](inspector-attribute-audit-runs/2026-10-16T03-47-46-462Z-8bb3688b/audit.json)通过；[恢复全消息轮](wechat-inspector-child-list-runs/2026-10-16T03-48-09-082Z-16a9fb14/probe.json)、[业务审计](inspector-child-list-audit-runs/2026-10-16T03-49-55-530Z-2429bfc3/audit.json)、[属性审计](inspector-attribute-audit-runs/2026-10-16T03-51-06-841Z-dccb94d7/audit.json)也通过。每轮5项实际生命周期检查、42项业务/WXML/补丁、84个原始任务、164781次属性尝试重放，异常0，所有权/原开关/PID恢复一致。实际SDK `_reset` 仅断开/重连观察器及清已发送集合，并不重置ID分配器；未把它当成实际数字ID复用试验，ID往返复用由专门反例覆盖。

模式变化会触发真实前端额外读取文档：过滤轮最终generation16、跳过2次过期种子，控制轮generation36、跳过15次；两轮未知状态分别148/71，真实变化12/45、相同值164621/164665。两轮各自重放均相等，但信任/属性分类轨迹不同，[严格比较按原门槛拒绝](inspector-attribute-comparison-runs/2026-10-16T03-52-33-988Z-51af2167/comparison.json)，只通过首对，第二步分类已不同；保持failed，不放宽门槛拼成性能结论。过滤轮5000行move/remove/append为391/384/401ms，控制轮12540/12536/11451ms，仅各自诊断观测；前一节v1严格对照保持自身范围。额外浅层文档还使最终空页上界为6/2，恢复后均0；不能宣称所有模式和读深度都固定为4，更不能把文档刷新当作全局队列已排空。

独立[重放器](../shared/inspector-attribute-replay.mjs)从归档种子、对象身份和失效事件重建信任，不使用探针previous字段推导预期；同时重放完整/过滤两份属性表，核对每次被省略事件不改变属性状态以及每步两表一致。新增反例覆盖伪造previous/过滤决定、ID与别名复用、失效后的错误信任、特殊属性名及旧v1归档。缓存、探针及独立重放共19项专项测试通过；[最终相关回归封签](tsx-compatibility-checks-runs/2026-10-16T03-52-33-987Z-dfe4ddda/checks.json)开发/默认各270/270，含全部benchmark及TSX应用/列表契约，源码/归档/日志哈希核对通过。这不是完整公开check。

补齐监听器异常失效和路径入口归一化后，最终代码版再次完成[真实42步](wechat-inspector-child-list-runs/2026-10-16T03-51-19-613Z-74bab293/probe.json)、[业务审计](inspector-child-list-audit-runs/2026-10-16T03-52-33-988Z-49be46ec/audit.json)、[属性审计](inspector-attribute-audit-runs/2026-10-16T03-52-35-359Z-f4cb4658/audit.json)。该轮未追加模式切换；84原始任务及164781属性尝试通过，164688条过滤、66改变和27未知均转发，异常0、PID不变，空页面上界4、恢复后0。5000行install/show/move/remove/append为4859/5458/374/407/381ms；保留单样本诊断范围，不与不同源码/文档轨迹的控制轮算收益。真实绝对业务审计回执已分别用于复用入口与属性审计，归一化后的路径均通过封签。

本节的平铺门槛已完成，组件/跨页证据见下节；真实调试器消费者语义、可落地的可选启用/安全回退、默认环境稳定复测及仍慢的安装/显示继续开放。SDK安装包、公开运行时和默认引擎未改；本节不关闭整体性能、历史退出/保留图、旧path或设备验收。

### inspector 候选的公开组件与跨页验证

当前结论：两候选已补公开组件、组件内部声明列表和原生同形组件的模拟器行为门槛；候选持续启用时的两次带组件离页/返页也通过。**这仍不是默认SDK修复、完整调试器消费者等价或稳定性能结论。** 安装/显示依然慢；后续三端CPU及伪元素回复合并的实测见[首装采样与回复合并](#首装采样与伪元素回复合并)。真实消费者兼容、可落地启用/回退及剩余首装成本继续开放。

诊断入口新增显式 `--arm public-component|public-list-component|native-value-component`，默认仍为flat-local。组件每步增加实际page-scope props读取，归档完整逻辑/视图节点映射；离线审计从这些原始见证重新核对ID唯一性、双端业务身份、逆向映射、DOM顺序/数据及32px行高，不信任摘要计数。11项专门反例覆盖重复ID、错误所有者/逆向映射/顺序、丢宿主、假摘要和非法尺寸。比较器要求相同arm及页面生命周期开关，不能跨场景拼收益。

| 场景 | 运行 | 业务/节点独立审计 | 属性独立审计 |
| --- | --- | --- | --- |
| 公开组件 | [42步](wechat-inspector-child-list-runs/2026-10-16T07-16-09-576Z-adc50af5/probe.json) | [最终审计版42项](inspector-child-list-audit-runs/2026-10-16T07-27-22-847Z-6ef1346c/audit.json) | [18519次尝试](inspector-attribute-audit-runs/2026-10-16T07-17-48-924Z-2451a7cd/audit.json) |
| 公开列表组件与跨页 | [42步及4项跨页检查](wechat-inspector-child-list-runs/2026-10-16T07-20-31-230Z-3c6d7c3e/probe.json) | [最终审计版42+4项](inspector-child-list-audit-runs/2026-10-16T07-27-22-847Z-32292273/audit.json) | [183175次尝试及跨页逐步重放](inspector-attribute-audit-runs/2026-10-16T07-22-14-646Z-0c6652ec/audit.json) |
| 原生同形组件 | [42步](wechat-inspector-child-list-runs/2026-10-16T07-22-34-529Z-355b914d/probe.json) | [42项](inspector-child-list-audit-runs/2026-10-16T07-24-03-091Z-a9a7bee2/audit.json) | [18519次尝试](inspector-attribute-audit-runs/2026-10-16T07-24-24-247Z-b3e8b836/audit.json) |

三轮均为100/1000/5000行×14步，每轮126个真实任务和61000个组件宿主的双端身份核对；公开列表轮另有10个跨页任务、200个宿主。三轮共126步、183200宿主见证、220213次属性尝试，其中219778条相同值被过滤，其余真实变化/未知均转发。每轮无SDK exception，测量页面PID前后一致，恢复原开关及方法后缓存上界0、pendingDocuments为0；空页恢复前上界分别2/4/4，不能称为堆字节或实际存活数。

`--exercise-page-lifecycle` 在候选和缓存保持active/owned时，安装100行公开列表组件→reLaunch到公开组件空页→安装100行公开组件→reLaunch返回原类型空页。实际同一个inspector tree、AppService/UI目标与PID保持；页面view按实际导航更换并逐页重新捕获，不要求销毁页PID保持。两次导航后实际读取完整文档；每项原始props、DOM及ID和全部属性事件均归档、独立重放，最终完整42步在返回后的页面运行。它覆盖显式reLaunch和两类组件，不覆盖导航栈、分包、所有组件/模式或物理输入。

5000行各步callback诊断值（ms；顺序单样本，保留历史和宿主负载，不能排名或计算净收益）：

| 组件 | install | show | move | remove | append |
| --- | ---: | ---: | ---: | ---: | ---: |
| 公开组件 | 9232 | 8540 | 152 | 149 | 140 |
| 公开列表组件 | 9213 | 9210 | 357 | 413 | 370 |
| 原生同形组件 | 9813 | 9122 | 130 | 108 | 129 |

公开组件install同步调用3270ms、真实page callback9232ms、全部组件确认9260ms；show同步2494ms、page callback8540ms、组件确认8560ms。原生同形组件也有约9秒安装/显示，现有证据不足以把剩余首装慢归为Solid响应式开销；仍须实际SDK/视图内部成本及稳定环境验证。结构步骤变快并不关闭安装/显示问题。

另在成功恢复的同构建空页执行公开列表组件[真实子节点消息核对轮](wechat-inspector-child-list-runs/2026-10-16T07-24-41-704Z-a3ce3652/probe.json)：42步、126个原始任务、61000宿主身份及24436条真实插入/删除/数量消息的[独立审计](inspector-child-list-audit-runs/2026-10-16T07-27-22-847Z-95e05c63/audit.json)通过。oracle独立枚举真实子节点，核对格式化器分配的实际ID、前驱ID和父ID，再离线逐条核对expected/actual、累计计数与实际消息分发数量；errors/pending为0，自有formatter/观察器恢复，PID不变。该轮不启用属性过滤，oracle会额外枚举子树，全部耗时排除性能结论；它验证本展开模式下的消息，不替代完整调试器前端/所有消费者验收。

[最终相关回归封签](tsx-compatibility-checks-runs/2026-10-16T07-27-22-847Z-3878e5c8/checks.json)开发/默认各281/281通过，新增11项归档身份反例，覆盖全部benchmark及TSX应用/列表契约；源码归档与两份日志封签、输入前后哈希核对通过。该范围不是完整公开check。当前工具仍停在本轮成功清空/恢复的公开列表场景；后续复用必须从上述运行和实际审计回执读取工程，再重新验证目标/PID/构建/空页，不能把本文的现场状态当作永久授权事实。AGENTS.md没有写入本轮进度。

### 首装采样与伪元素回复合并

当前结论：5000行组件install/show会各产生20000条伪元素类型回复；显式合并后各降至40次发送，回调ID、值和顺序独立重放通过，但callback仍约9–10秒。**不能把这个候选列为性能修复，不能仅凭热点函数名认定这些回复的IPC发送次数解释了剩余慢点。** 后续[查询与同步样式分段](#伪元素查询等待与原生样式分段)已完成，保留实际查询后仍观察到秒级异步等待；同步样式读取不足以解释本轮总耗时。消息分发、渲染确认及排队因果仍待隔离。

新增显式 `--profile-install`，只在5000行install/show期间采集AppService/view/UI三端CPU。每端先检查采样间隔是否可设置，已有采样拒绝时不停止或接管；只停止自己成功启动的采样。实际[42步运行](wechat-inspector-child-list-runs/2026-10-16T07-37-07-691Z-21d541c6/probe.json)、[126个原始业务任务和完整双端身份审计](inspector-child-list-audit-runs/2026-10-16T07-38-33-231Z-8435803a/audit.json)、[属性重放](inspector-attribute-audit-runs/2026-10-16T07-38-59-478Z-9ef8eb87/audit.json)及[6份原始CPU调用树独立分析](inspector-install-analysis-runs/2026-10-16T07-38-59-478Z-c6a93dba/analysis.json)通过。每份profile重新核对节点唯一性、单父/连通/无环、样本与delta对应及非负权重，再重建self/inclusive采样权重，不把inclusive父子时间相加。12项测试覆盖已知权重、异常树和时钟/权重。该运行install/show callback为9346/9345ms；profile窗口约11.1–14.0秒，含顺序启停、传输、任务观察及归档，不能当精确函数时长或稳定性能样本。

逻辑端热帧包括 `_getCDPNode → getPseudoElements → getPseudoTypes`；视图端有消息分发及伪元素样式读取，UI采样约73–75%为idle。这个比例只属于各自profile窗口，不代表CPU占用率，也不证明其他等待的来源。[当前运行方法捕获](inspector-pseudo-route-runs/2026-10-16T07-43-20-400Z-49e225dc/capture.json)保存实际格式化器、viewer、channel和view tunnel的方法文本及目标/PID/开关；[包内精确锚点与哈希](inspector-pseudo-sdk-runs/2026-10-16T07-55-08-476Z-b0aa0edf/analysis.json)显示逻辑端请求入 `_messageQueue`，view的opcode78查询回调产生opcode79回复、经 `sendSync([e])` 逐条发送。后者是普通本机静态包分析，并未证明完整SDK运行字节同一或整个调用链的耗时。

新增 `--profile-pseudo-replies`，记录实际view tunnel每次输入及实际发送关联；再加 `--batch-pseudo-replies` 才合并。仅一个参数、完整合法opcode79数组可排入microtask队列，每批最多512次原调用；不跳过/缓存任何样式查询和值。未知消息、附加参数及receiver变化先发完已排回复，再原样调用原方法。原方法签名与捕获文本不符时拒绝；成功仅恢复自己的精确属性descriptor，排队、未归档或发送错误时拒绝伪称已恢复。5项测试覆盖非空值/重复回调ID、顺序、额外参数和返回值、receiver、上限、恢复以及发送失败不重试。

在同一构建、AppService/view/UI目标与PID下，保留相同子节点候选、属性过滤、业务模板及补丁，先全部回复再合并回复，各运行完整42步/126原始任务/61000宿主身份：

| 5000行操作 | 全回复callback ms | 合并回复callback ms | 伪元素回复帧 | 全回复发送次数 | 合并发送次数 |
| --- | ---: | ---: | ---: | ---: | ---: |
| install | 9745 | 9974 | 20000 | 20000 | 40 |
| show | 10137 | 9304 | 20000 | 20000 | 40 |

完整来源：[全回复运行](wechat-inspector-child-list-runs/2026-10-16T07-47-03-030Z-5561a753/probe.json)、[全回复业务审计](inspector-child-list-audit-runs/2026-10-16T07-48-24-217Z-66fd4cc4/audit.json)、[全回复48845条伪元素回复重放](inspector-pseudo-reply-audit-runs/2026-10-16T07-48-53-465Z-ceec0680/audit.json)、[合并运行](wechat-inspector-child-list-runs/2026-10-16T07-49-10-897Z-6df90f53/probe.json)、[合并业务审计](inspector-child-list-audit-runs/2026-10-16T07-50-54-208Z-9cf1fc5f/audit.json)、[合并FIFO重放及42对可比性核对](inspector-pseudo-reply-audit-runs/2026-10-16T07-54-00-845Z-a06bb28e/audit.json)。每轮共有201534次原始tunnel调用、48845条伪元素回复；合并把伪元素实际发送从48845降至113，总发送从201534降至152802，其他调用保持逐次发送。独立重放逐条关联实际callback ID、值和先后顺序，其他消息只验证一对一屏障关联，未归档其完整值。两个fixture的伪元素结果均为空数组，真实非空/动态CSS及全部消费者仍未验收，不能用Node非空反例代替。

两轮[全回复属性审计](inspector-attribute-audit-runs/2026-10-16T07-48-53-465Z-811622bd/audit.json)和[合并属性审计](inspector-attribute-audit-runs/2026-10-16T07-54-00-845Z-852d6210/audit.json)均183165次尝试/183060条相同值过滤，原始业务及属性值核对通过。每轮最终清空、恢复逻辑开关/方法及view tunnel，pending/errors为0、PID前后一致。它们没有CPU profiler，但仍包含原始消息捕获和之前的运行历史，只是顺序单样本诊断，不计算稳定收益，也不修改SDK安装包、默认引擎或公开运行时。批量回复候选不晋级默认启用；真实消费者、自动失效/安全回退和默认稳定性能继续开放。

上述回复合并输入版的[完整相关回归封签](tsx-compatibility-checks-runs/2026-10-16T07-55-34-047Z-fe9c8832/checks.json)开发/默认各298/298通过，所有benchmark及TSX应用/列表测试、源码前后哈希和日志归档均通过；不是完整公开check，也不覆盖后续新增查询分段探针。

### 伪元素查询等待与原生样式分段

当前结论：保留每一次真实查询、原Promise、参数、receiver和返回值后，5000行安装/显示各有20000次并发查询，但同步样式API计时远低于9–11秒callback。**现有证据不能将秒级查询等待归为同步样式计算，下一步隔离消息分发、渲染确认和事件循环/宿主排队。** 这些计时包含观察器开销，不是已落地性能修复或稳定benchmark；也不排除异步布局等未被同步API计时覆盖的成本。

`--profile-pseudo-queries` 观察真实viewer的getPseudoTypes，不替换返回的Promise，不缓存或跳过查询。每次归档start/returnedAt/end、严格递增的调用/完成序号和伪类型结果；独立分析按逻辑序号重建并发，避免时钟精度导致同时间戳误判完成顺序。等待彼此重叠，不能相加当墙钟或CPU。调用完成后的微任务观察也属于探针开销，不声称所有异常传播/消费者语义完全等价；故障时保留原现场。

第一轮[42步原始运行](wechat-inspector-child-list-runs/2026-10-16T08-06-16-122Z-a0e3ca0d/probe.json)、[业务/完整双端身份](inspector-child-list-audit-runs/2026-10-16T08-08-00-551Z-3a1936a2/audit.json)、[回复FIFO](inspector-pseudo-reply-audit-runs/2026-10-16T08-08-22-572Z-6e85495a/audit.json)、[属性重放](inspector-attribute-audit-runs/2026-10-16T08-08-22-581Z-51979666/audit.json)与[独立查询分析](inspector-pseudo-query-analysis-runs/2026-10-16T08-08-53-206Z-e1752665/analysis.json)通过。48845次查询全部完成、errors/pending为0、峰值20000；5000行install/show callback10656/10378ms，单查询等待中位数7411.6/6638.9ms，同步调用累计725.5/692.6ms，真实结果全部为空数组。该输入版[相关回归](tsx-compatibility-checks-runs/2026-10-16T08-08-10-560Z-a15ea526/checks.json)开发/默认各302/302通过。该轮操作码包含后续快照和身份核对，不能直接当测量操作内的消息条数。

第二轮加 `--profile-native-styles`，仅在当前view包装原生getComputedStyle和已返回伪元素style的getPropertyValue，分别计时并保留原对象及调用；其他style读取原样转发。另在业务任务返回后、render fence/节点快照之前截取view回复序号边界，独立重放该边界之前的实际输入/发送。它是“观察到业务任务返回时”的边界，仍包括任务观察传输，不能当精确callback指令时刻。

| 5000行操作 | callback ms | 原查询数/峰值 | 单查询等待中位数 ms | 原方法同步调用累计 ms | getComputedStyle 次数/累计 ms | getPropertyValue 次数/累计 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| install | 9608 | 20000/20000 | 6793.7 | 696.0 | 40000/36.4 | 40000/311.0 |
| show | 10913 | 20000/20000 | 7989.3 | 633.2 | 40000/25.3 | 40000/73.2 |

每次查询实际读取::before/::after，本轮仅观察到content读取；结合精确包中的短路条件，可推断这轮落在content为none的分支，但未归档属性返回值，不将其表述为独立值重放。本轮没有display/visibility读取，不能据此证明非空/动态CSS。上述同步计时是观察方法包含的耗时，不能直接加成独占CPU；两轮的callback差异也不作为性能收益。每次安装/显示测量阶段只有opcode9×5002与opcode79×20000；opcode79已合为40次发送。整个含后续核对的步骤另有opcode72×10001，以及额外2条opcode9，**不能将这些节点核对消息归为安装慢点**。

操作码语义的静态依据是上节[精确SDK包与成员哈希](inspector-pseudo-sdk-runs/2026-10-16T07-55-08-476Z-b0aa0edf/analysis.json)：WAWebview.js成员SHA-256为`e804cf9f7e53df29a1ab88b133fc401434e8f52805b533a97add505db52b2721`，该成员字符偏移4136996处为`[9,p,t?t.message:null]`，位于case8的render回调；4140836处为`[72,Si,t.left,t.top,t.width,t.height]`，位于case71的getBoundingClientRect回调。这是普通本机静态包观察，不证明运行时整个SDK字节同一或opcode9发送次数已经构成因果。下一项可受控核查渲染确认回复的排队/分发，必须保留每个callback ID、结果及顺序；不得直接跳过确认来换取速度。

第二轮完整来源：[42步运行](wechat-inspector-child-list-runs/2026-10-16T08-13-00-466Z-42e3475c/probe.json)、[126个业务任务/61000宿主独立审计](inspector-child-list-audit-runs/2026-10-16T08-14-42-879Z-5e1c446c/audit.json)、[48845条回复FIFO](inspector-pseudo-reply-audit-runs/2026-10-16T08-15-43-646Z-00a46cae/audit.json)、[183165次属性重放](inspector-attribute-audit-runs/2026-10-16T08-15-43-644Z-5ba17d48/audit.json)、[42步查询/操作码边界/样式计数分析](inspector-pseudo-query-analysis-runs/2026-10-16T08-16-19-011Z-ac957dc1/analysis.json)。总48845次查询、97690次原生样式获取及97690次content读取，pending/errors为0，PID不变，逻辑/view方法及原开关精确恢复；SDK安装包、默认引擎和公开运行时未改。

最终输入版[完整相关回归](tsx-compatibility-checks-runs/2026-10-16T08-14-42-878Z-16ad3c7f/checks.json)开发/默认各305/305通过，含3项查询、1项操作码载荷边界和3项原生样式测试；源码与日志归档、前后哈希通过。这是所有benchmark测试及TSX应用/列表契约，不是完整公开check。真实消费者、非空/动态CSS、安全启用/回退、默认稳定性能和设备门槛继续开放。

### 渲染确认微任务合并的实际边界

当前结论：同构建、同三端PID、同探针源码的“原样发送 → 微任务合并 → 恢复原样发送”三轮各42步完成并独立审计。**显式确认合并开关没有减少实际确认发送次数，因此本轮没有形成确认发送次数更少的干预，不能排除确认发送成本，也不能称为性能修复。** 下一项先测确认产生/发送时刻与请求队列、分发边界，再决定是否做跨任务聚合；不得跳过确认或改变callback ID、错误值、顺序换取速度。

新增 `--profile-render-acks` 在原回复探针中识别并完整归档opcode9的callback ID与null/错误字符串，默认同步原样发送；`--batch-render-acks` 才允许与同微任务中相邻可合并的调用聚合。最多512个原始调用；未知消息、附加参数、receiver变化先flush，混合9/79只有两类开关均开启才可聚合。所有真实查询和确认保留，异步调度仍会改变消费者时序，不等于完整语义兼容。相关测试覆盖同步控制的参数/返回身份、重复ID及错误值、混合FIFO、独立开关/未知值屏障、receiver/批次上限、失败不重试和精确恢复。

三轮保持先前子树遍历/相同属性过滤及伪元素回复合并候选、查询和原生样式计时，**不是默认SDK正式性能或平衡多样本benchmark**。执行历史和宿主负载未受控，不把相邻轮差值称为收益或回归。

| 5000行操作 | A原样 callback ms | B确认合并 callback ms | A恢复 callback ms | 三轮各自操作阶段确认帧/发送 | 三轮各自伪元素帧/发送 |
| --- | ---: | ---: | ---: | ---: | ---: |
| install | 9571 | 10060 | 11291 | 5002/5002 | 20000/40 |
| show | 11041 | 12555 | 9378 | 5002/5002 | 20000/40 |

每轮整42步均为30647条确认/30647次确认发送、48845条伪元素回复/113次含伪元素的发送，总输入201534次、实际发送152802次。合并轮实际没有任何一次发送容纳多条确认；这证明当前微任务窗口没有聚到确认，不能只看flag=true就声称已测到“减少5002次发送”的效果。操作阶段的5002与整步含后续fence的5004分开；确认/伪元素计数独立重放，若同一发送含两类，类别发送次数会重叠，不能相加当总发送数。

三轮业务审计各126个原始任务、61000个双端宿主，累计378个任务/183000个宿主；每轮183165次属性尝试及48845次原查询独立重放。所有查询完成，pending/errors为0；原开关、逻辑/query、view tunnel/style方法恢复精确descriptor，三端PID均保持app39845/view31819/ui39820，构建ID为`2e1ab81c-0a03-438c-af53-7f3ff13da4d4`。确认错误值处理的测试不代表真实失败路径已在工具中复现。

| 轮次 | 原始记录 | 业务审计 | 实际消息审计 | 属性重放 | 分段分析 |
| --- | --- | --- | --- | --- | --- |
| A：原样发送 | [42步运行](wechat-inspector-child-list-runs/2026-10-16T08-25-28-580Z-bd6f102f/probe.json) | [业务/身份](inspector-child-list-audit-runs/2026-10-16T08-27-01-176Z-62529033/audit.json) | [确认与回复FIFO](inspector-pseudo-reply-audit-runs/2026-10-16T08-27-26-883Z-620167b8/audit.json) | [属性](inspector-attribute-audit-runs/2026-10-16T08-27-26-884Z-8ff2bba0/audit.json) | [查询/边界/样式](inspector-pseudo-query-analysis-runs/2026-10-16T08-31-34-355Z-0d0bac48/analysis.json) |
| B：微任务合并 | [42步运行](wechat-inspector-child-list-runs/2026-10-16T08-27-39-954Z-5ea00b22/probe.json) | [业务/身份](inspector-child-list-audit-runs/2026-10-16T08-29-12-931Z-04ddb474/audit.json) | [确认与回复FIFO](inspector-pseudo-reply-audit-runs/2026-10-16T08-29-45-271Z-2a535bea/audit.json) | [属性](inspector-attribute-audit-runs/2026-10-16T08-29-45-272Z-8d9e4d35/audit.json) | [查询/边界/样式](inspector-pseudo-query-analysis-runs/2026-10-16T08-31-34-355Z-eaa63da1/analysis.json) |
| A：恢复原样发送 | [42步运行](wechat-inspector-child-list-runs/2026-10-16T08-29-56-291Z-54cbf8a1/probe.json) | [业务/身份](inspector-child-list-audit-runs/2026-10-16T08-31-34-355Z-b46dc7a0/audit.json) | [确认与回复FIFO](inspector-pseudo-reply-audit-runs/2026-10-16T08-31-57-776Z-23b275ac/audit.json) | [属性](inspector-attribute-audit-runs/2026-10-16T08-31-57-779Z-1f491d8d/audit.json) | [查询/边界/样式](inspector-pseudo-query-analysis-runs/2026-10-16T08-32-30-479Z-2401cff6/analysis.json) |

回复审计器的B/A及恢复/B比较要求相同构建、产物、探针/缓存/查询/样式源码、开关及目标/PID，仅允许确认合并布尔量不同，逐步确认条数/错误数和伪类型结果一致。原始输入及实际发送全部FIFO核对；这些证据仍不覆盖非空动态CSS、真实调试器消费者、默认启用/安全回退、默认稳定收益或真机。

最终输入版[完整相关回归](tsx-compatibility-checks-runs/2026-10-16T08-31-34-355Z-cbccd6db/checks.json)开发/默认各310/310通过，新增5项确认契约；源码与两份日志归档、前后哈希匹配。它覆盖所有benchmark测试及TSX应用/列表，不是完整公开check；已完成的诊断不关闭默认稳定性能、消费者、历史根因或设备门槛。

### 渲染请求与确认发送计时

当前结论：原样执行全部渲染请求和回调的42步诊断及独立审计通过，但尚无性能修复。5000行安装/显示最后一个逻辑端请求发出后，仍分别等待约6.52/5.33秒才收到首个渲染回调；视图端原确认发送方法的同步调用累计约106/340毫秒。下一步测量逻辑端消息队列入队/实际发送和视图重渲染触发，不能从消息数量直接认定IPC根因。

| 5000行操作 | callback ms | 同步业务 ms | 请求数 | 最后请求至首回调 ms | 确认发送同步累计 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| install | 11236 | 4475 | 5002 | 6521.4 | 105.6 |
| show | 9120 | 3140 | 5002 | 5326.0 | 339.5 |

本轮保持子树/属性过滤及伪元素回复合并候选，确认原样发送；不是默认SDK稳定benchmark。整个42步30647次请求/回调全部完成，pending/duplicates/errors/forwarded均0；126个原始任务及61000个宿主独立核对，方法/开关恢复，三端PID不变。回调观测会替换callback身份，每步只采样前4个来源栈，不能把它们当全部请求来源。逻辑端/视图端单调时钟独立，未按跨端ID连接计时，不能相减估算单向IPC；重叠等待也不能相加当CPU或总耗时。

证据：[42步原始运行](wechat-inspector-child-list-runs/2026-10-16T08-40-46-637Z-015011b2/probe.json)、[业务/身份审计](inspector-child-list-audit-runs/2026-10-16T08-43-04-930Z-f3c8869f/audit.json)、[确认/回复FIFO](inspector-pseudo-reply-audit-runs/2026-10-16T08-43-23-165Z-b2d6453e/audit.json)、[属性重放](inspector-attribute-audit-runs/2026-10-16T08-43-23-164Z-521de67b/audit.json)、[请求/确认计时独立分析](inspector-render-analysis-runs/2026-10-16T08-43-47-925Z-8bc30ac1/analysis.json)、[查询/样式分析](inspector-pseudo-query-analysis-runs/2026-10-16T08-43-47-926Z-16dc31ab/analysis.json)。[实际请求方法](inspector-render-route-runs/2026-10-16T08-36-15-646Z-4cfd8fb2/capture.json)、[视图重渲染入口](inspector-view-dispatch-runs/2026-10-16T08-45-31-321Z-faa6f081/capture.json)、[逻辑队列入口](inspector-queue-route-runs/2026-10-16T08-49-11-512Z-ef8bc557/capture.json)均来自同构建/PID空场景只读采集；入口文本本身不证明耗时或因果。

[相关回归](tsx-compatibility-checks-runs/2026-10-16T08-43-05-971Z-b0f562d6/checks.json)开发/默认各315/315通过，覆盖全部benchmark测试与TSX应用/列表，不是完整公开check；随后新增的视图/队列只读采集脚本不在该回归输入内，各有实际成功回执。默认稳定性能、消费者兼容与启用回退、身份默认方案、历史归因及设备门槛继续开放。

### 逻辑消息队列与视图触发边界

当前结论：42步实际队列FIFO、原始调用/回调区间及回调ID生命周期重放通过。5000行安装/显示各只发送一个含292511/292506条消息的大批次；原发送方法返回后到首个确认接收仍有5303.1/6343.2ms等待，逻辑端尾部排队不能单独解释这段等待。视图完成操作批次并调用重渲染触发后，到首条确认产生另有1120.5/1273.3ms；重渲染触发方法本身同步计时为0（时钟精度下），不等于实际绘制免费。下一步测视图backend.render请求到达与确认产生，继续分开批次处理和requestAnimationFrame等待；尚无性能修复。

| 5000行操作 | callback ms | 操作发送批次/消息 | 请求排队中位数 ms | 发送同步 ms | 发送返回至首确认接收 ms | 视图批次触发至首确认产生 ms |
| --- | ---: | --- | ---: | ---: | ---: | ---: |
| install | 9361 | 1/292511 | 1573.7 | 421.5 | 5303.1 | 1120.5 |
| show | 11699 | 1/292506 | 4415.6 | 493.4 | 6343.2 | 1273.3 |

整42步1129475条入队消息、207次实际发送、30647次渲染请求/回调及207次视图重渲染触发独立重放；方法、开关恢复且PID不变。计时仅在各自同端时钟内做差；原方法同步累计包含嵌套下游，不能叫独占CPU。已把逻辑端入队/发送/接收和view回复按真实callback ID与FIFO连接，但ID完成后可复用，不能跨完整步骤当永久唯一。原分析器首轮误用整步唯一性，失败原样保留，修复和反例见gotchas。当前数据为带探针/既有候选的顺序诊断，不是默认稳定benchmark。

证据：[原始42步](wechat-inspector-child-list-runs/2026-10-16T08-51-56-193Z-3f971b37/probe.json)、[126任务/61000宿主业务审计](inspector-child-list-audit-runs/2026-10-16T08-54-20-599Z-143ae3ee/audit.json)、[确认/回复FIFO](inspector-pseudo-reply-audit-runs/2026-10-16T08-54-44-635Z-6e5b55c0/audit.json)、[属性重放](inspector-attribute-audit-runs/2026-10-16T08-54-44-635Z-3f6e8f33/audit.json)、[队列独立分析](inspector-queue-analysis-runs/2026-10-16T08-56-49-004Z-769dbf8d/analysis.json)、[视图环境只读入口](inspector-view-queue-runs/2026-10-16T08-55-03-653Z-cd00b1ff/capture.json)、[实际backend.render方法](inspector-view-backend-runs/2026-10-16T08-55-36-636Z-b0aaec3c/capture.json)。实际方法使用requestAnimationFrame，但源码本身不证明其等待贡献，后续测量另记。默认稳定性能/消费者与启用回退/身份默认方案/历史根因/设备继续开放。

### 视图渲染请求到达与帧回调边界

当前结论：实际视图backend.render仅把原callback放入requestAnimationFrame；本轮保留传入callback对象，只记录原方法进入/返回。42步业务/身份、消息FIFO、属性、查询、逻辑请求/回调以及队列/视图入口均独立审计通过。5000行5002个请求到达视图render入口的跨度约1.30/1.26秒，最后到达至首确认产生约1.13/1.28秒；它们仍不足以解释整个callback的10.74/12.34秒，不能宣称RAF或传输已被证明为全部根因。下一步保留这些边界，隔离批次到达之前、逻辑端处理回复及跨进程交付排队；目前没有默认稳定性能修复。

| 5000行操作 | callback ms | 发送返回至逻辑首确认 ms | 视图请求到达跨度 ms | 最后视图请求至首确认产生 ms |
| --- | ---: | ---: | ---: | ---: |
| install | 10736 | 5213.1 | 1303.5 | 1127.8 |
| show | 12337 | 7961.0 | 1260.5 | 1279.1 |

逻辑端仍单批发送292511/292506条消息，同步原方法406.9/486.6ms。安装/显示的首个opcode8分别在批次索引13/18，后续请求分布在批次尾部，不能把“5002次render调用跨度”称为纯render CPU成本；跨度内还执行其他消息。backend.render原方法同步累计仅1.9/1.7ms，但只覆盖注册帧回调，不包含样式、布局或绘制。首请求相对于测量前view标记的时间也含逻辑业务和命令传输，不能称为单向IPC。逻辑端接收和视图产生使用不同时间原点，所有报告差值仅在同一端内计算；这些区间不能拼成未经校准的端到端分解。

整轮1129475条入队消息、207批发送及207次重渲染触发、30647次渲染请求/回调均核对；原方法和开关恢复精确描述符，新增的继承render观测通过删除自己的shadow恢复原型查找，三端PID不变。原始callback全部执行，view观测未替换其身份；逻辑端既有请求探针仍有callback身份替换限制。每步只采样首个view入口栈，不外推全部来源。

证据：[42步原始运行](wechat-inspector-child-list-runs/2026-10-16T08-58-52-110Z-773dc8cb/probe.json)、[126任务/61000宿主业务审计](inspector-child-list-audit-runs/2026-10-16T09-01-02-049Z-89ea96b4/audit.json)、[消息FIFO](inspector-pseudo-reply-audit-runs/2026-10-16T09-01-37-200Z-04f6b3e6/audit.json)、[属性重放](inspector-attribute-audit-runs/2026-10-16T09-01-37-199Z-52921e75/audit.json)、[队列/视图独立分析](inspector-queue-analysis-runs/2026-10-16T09-02-12-718Z-e78c5ff7/analysis.json)、[逻辑请求/发送计时](inspector-render-analysis-runs/2026-10-16T09-02-12-719Z-39c5f7bb/analysis.json)、[查询/样式分段](inspector-pseudo-query-analysis-runs/2026-10-16T09-02-12-716Z-7af9c1d0/analysis.json)。

最终源码[相关回归](tsx-compatibility-checks-runs/2026-10-16T09-01-02-048Z-fce7023f/checks.json)开发/默认各321/321通过，包含新增6项队列/回调ID复用/继承方法恢复测试；全部benchmark及TSX应用/列表契约、源码/日志归档与前后封签通过，未与活跃测量重叠。这不是完整公开check，也不关闭默认稳定性能、消费者/启用回退、身份默认方案、历史根因或设备门槛。AGENTS.md未改；本轮新增判断与教训写在PCR记录中。

### 回复批次间隙与历史调试索引保留

当前结论：本轮复用的逻辑端调试树强索引保留了1,979,268个已脱离页面的节点；在已经清空并独立审计的场景中，显式释放这些历史调试句柄后，仍连接页面的4个ID及其反向条目对象身份不变。两次显式GC后的堆使用量从2,383,193,788降到442,973,684 B，差1,940,220,104 B（约1.81 GiB）。这证明该场景存在可释放的历史保留；不是设备RSS、每个索引的独占保留大小、所有新场景都会发生的数量，或默认SDK修复。

释放只调用实际SDK的deleteNode删除索引，不删除业务节点、不重置文档、不清allocator或sent sets、不切换观察开关。实际SDK的_reset/getDocument/resetDocument只清理已发送集合等状态，不释放上述索引。存活性沿实际parentNode和shadow-root host追溯到roots，不能用展示用getParent（可能隐藏组件边界）或ownerShadowRoot（删除后仍可保留）代替。[实际方法与强索引捕获](inspector-delivery-route-runs/2026-10-16T09-28-00-286Z-69d1e32a/capture.json)、[完整census及显式释放](inspector-detached-index-runs/2026-10-16T09-28-40-973Z-1f4f8725/probe.json)。

| 5000行操作 | 清理前callback ms | 清理后callback ms | 前/后回复批次间隙合计 ms | 前/后首确认交付界限 ms |
| --- | ---: | ---: | ---: | --- |
| install | 11793 | 9989 | 1547.3 / 1548.5 | 1545.9–1546.5 / 1553.0–1553.6 |
| show | 13131 | 10160 | 2698.2 / 1697.8 | 2701.3–2701.9 / 1708.5–1709.1 |

两轮各42步、126原始任务、61000宿主业务审计通过；清理后1129475帧FIFO、30647渲染请求/回调、183165次属性尝试及六份CPU profile独立核对通过。独立[清理对照审计](inspector-index-control-audit-runs/2026-10-16T09-35-42-056Z-9aabf596/audit.json)逐项重建索引数量关系、活ID、准备回执、业务数据和提交补丁相等，构建、路由、目标、PID与测量开关不变；对象身份的同步断言来自封存诊断，离线审计不能重新观察当时对象。探针源码并非完全相同：后轮新增测量前的准备回执/索引门槛，已审阅归档差异并固定前后SHA；测量主体及共同helper输入相同。初次审计误比较含不同归档根的整个project对象，第二次拒绝源码变化，原失败均保留；最终按真实工程相对哈希核对，并显式披露这项已审阅变化，而非放过任意漂移。

这是单次顺序诊断，清理和显式GC、执行历史、采样与插桩开销均存在，不能给稳定收益或独占因果比例。5000行安装/显示仍接近10秒，默认性能没有关闭。清理后逻辑发送返回至首确认仍5856.9/5947.4ms；原生伪元素查询没有跳过或缓存，每步20000次，实际同步style读取远小于整个等待。

交付界限使用30647对原始opcode8/9的活跃生命周期与两端因果顺序，条件是该轮时钟恒定偏移/等速；可兼容偏移区间宽0.6ms，不采用中点或对称延迟，也不能证明无时钟漂移。区间覆盖view真实sendSync进入至逻辑_recvMessage进入，包含运输、中间队列与先前JS，不能称纯IPC。opcode78的第二项是节点ID、第三项才是回调ID，不能用通用frame.id去连接它；旧封签原始数据不改。

回复40批之间39个间隙按原始wire顺序及每个callback ID连接。CPU profiler和逻辑performance.now之间用start/stop命令前后包围求兼容偏移；只有对全部兼容偏移都完整落在窗口内的采样权重参与排名，边界权重单列。清理前/后整个回复阶段GC self采样：install280.666/483.375ms，show1291.957/595.043ms；SDK下游Ys.emitCDPMessage inclusive分别566.498/486.458、439.877/372.875ms。inclusive调用树重叠，不相加为CPU或墙钟分解；采样标签不替代精确执行计时。

证据：[清理前运行](wechat-inspector-child-list-runs/2026-10-16T09-17-26-968Z-de301422/probe.json)、[清理后运行](wechat-inspector-child-list-runs/2026-10-16T09-30-01-292Z-9ab9dd8c/probe.json)、[业务审计](inspector-child-list-audit-runs/2026-10-16T09-33-03-615Z-e41ba5a7/audit.json)、[回复重放](inspector-pseudo-reply-audit-runs/2026-10-16T09-33-16-852Z-4e672c88/audit.json)、[属性重放](inspector-attribute-audit-runs/2026-10-16T09-33-16-853Z-0d781df9/audit.json)、[CPU分析](inspector-install-analysis-runs/2026-10-16T09-33-16-853Z-6a76c9ea/analysis.json)、[清理前批次/CPU](inspector-receive-gaps-runs/2026-10-16T09-21-49-587Z-a9294602/analysis.json)、[清理后批次/CPU](inspector-receive-gaps-runs/2026-10-16T09-34-03-331Z-328c7464/analysis.json)、[清理前交付界限](inspector-delivery-analysis-runs/2026-10-16T09-21-50-671Z-e8d930a5/analysis.json)、[清理后交付界限](inspector-delivery-analysis-runs/2026-10-16T09-34-03-330Z-ae689bc5/analysis.json)、[队列与视图](inspector-queue-analysis-runs/2026-10-16T09-33-34-135Z-a769995e/analysis.json)、[请求/回调](inspector-render-analysis-runs/2026-10-16T09-33-34-135Z-c884b801/analysis.json)、[查询/样式](inspector-pseudo-query-analysis-runs/2026-10-16T09-33-34-138Z-1134a332/analysis.json)。

下一门槛是视图端采样与真实渲染请求/帧回调时间对齐，区分批次到达之前、处理节点期间和最后请求后等待。默认SDK稳定性能、真实消费者/动态样式/启用回退仍开放；本轮约1.81 GiB保留不能和旧9517剩余约287 MiB或历史退出合并归因。

### 视图采样对齐与核对超时

最新[视图时钟包围采样运行](wechat-inspector-child-list-runs/2026-10-16T09-37-53-369Z-955918d5/probe.json)保持failed：完成36步后，在5000行show的后续snapshot阶段收到automator响应超时。原windowMeasure、windowSnapshot、windowComponentRows三个job均已完成并归档/释放，六份CPU profile也已正常停止；但该步最终raw尚未写入，原phase覆盖身份、状态和多项事件读取，不能确定是哪一项超时，也不能把36步当作42步通过。

[原场景只读捕获](inspector-failure-capture-runs/2026-10-16T11-09-45-246Z-563e9e72/capture.json)实际连接9546成功：目标33/43/32及PID39845/31819/39820前后均存在且URL匹配；逻辑与视图读取均返回，当前模型/实际DOM都是5000行，组件、伪元素查询、渲染回调pending为0。它证明捕获时可响应，不证明故障时未阻塞或没有瞬态异常。未重发业务、导航、GC、清理或恢复包装。此前9518连接失败单独保留；不能继承旧健康端口状态。[有界方法发现](inspector-failure-capture-runs/2026-10-16T11-13-46-161Z-29b0b3b7/capture.json)没有在视图公开对象图中找到_dispatchMessage，不能据函数名称猜测其实现。

[独立失败前缀分析](inspector-failed-prefix-runs/2026-10-16T11-12-08-303Z-d120f141/analysis.json)重建36步业务/补丁、双端身份及108个已完成job关联，按FIFO和活跃回调生命周期连接消息，再对5000行install的视图/逻辑CPU做保守窗口分析。原job/profile/source有既存封签；失败运行未写终态raw封签，raw在分析入口才计算哈希，不能倒推其历史完整性。分析完成不改变原运行失败状态，也不验收恢复或整轮兼容性。

| 5000行install分段 | 墙钟ms | 完整落入窗口的主要self采样ms |
| --- | ---: | --- |
| 逻辑端首入队至发送返回 | 3984.4 | 多个getPseudoTypes/_getCDPNode调用点；不能按名称合并成独占成本 |
| 逻辑端发送返回至首确认接收 | 5727.5 | idle 3881.830，GC 446.248 |
| 最晚兼容发送时刻至视图首渲染请求到达 | 1718.3 | _dispatchMessage下未命名帧889.038，_dispatchMessage自身224.586 |
| 视图首至尾渲染请求到达 | 1682.7 | GC 561.041，getPropertyValue 272.957，单个_$advancedCreate调用点135.958 |
| 视图尾请求至首确认产生 | 1142.1 | _dispatchMessage下未命名帧874.459，_dispatchMessage自身221.249 |
| 视图首至尾确认产生 | 300.5 | 不等于逻辑接收跨度125.2ms |

该install callback为9886ms。逻辑/视图CPU兼容偏移区间宽39.2/13.8ms，边界采样单列；跨端消息因果偏移区间宽0.6ms，只在恒定偏移/等速假设下使用最晚兼容发送时刻。不同端窗口重叠，表中墙钟和inclusive采样不能相加成总耗时。scriptId=0的未命名帧不能命名为JSON解析、纯IPC或某个原生函数；当前证据把后续检查范围缩到消息分发及节点创建/GC，而未证明具体内部算法或稳定修复。

诊断入口已补逐项phase、操作计时边界归档、双端身份分开归档，以及每次取出事件后先独立落盘再进行下一读取；新增两项反例验证视图失败仍保留逻辑读取、归档失败时不得开始下一端读取。中间归档安排在操作与CPU采样完成后，其I/O会改变后续诊断环境；不能与旧运行称为完全同源/同开销。[测量输入版相关回归](tsx-compatibility-checks-runs/2026-10-16T11-22-28-910Z-d2cb29da/checks.json)开发/默认各332/332，覆盖全部benchmark测试及TSX应用/列表，不是完整npm check。之后新增中间归档审计与只读脚本读取入口，终版检查另列。默认SDK稳定性能、实际消费者和启用/回退继续开放。

### 完整视图分段与中间归档验收

独立新工程9547的[完整42步运行](wechat-inspector-child-list-runs/2026-10-16T11-24-43-764Z-f47c911c/probe.json)成功，未复用或清理9546失败现场。新构建、新PID和执行历史不同，另有中间落盘开销，不能与旧场景计算净收益。三规模共126个真实job、61000个宿主身份见证、六份CPU profile及精确恢复均经[业务审计](inspector-child-list-audit-runs/2026-10-16T11-26-55-376Z-edbdc040/audit.json)和[CPU审计](inspector-install-analysis-runs/2026-10-16T11-27-25-145Z-3b111423/analysis.json)核对；本次没有SDK异常或恢复性业务重发。

[中间归档独立审计](inspector-checkpoint-audit-runs/2026-10-16T11-28-20-237Z-80d7c6c3/audit.json)逐项核对420份checkpoint的既存SHA-256、十项/步顺序、双端身份、事件及计时边界与最终raw的一致性。它验收本轮归档关联，不模拟历史超时或证明断电持久性。[属性审计](inspector-attribute-audit-runs/2026-10-16T11-27-25-149Z-33768859/audit.json)、[回复审计](inspector-pseudo-reply-audit-runs/2026-10-16T11-27-25-145Z-fb350510/audit.json)、[FIFO队列重放](inspector-queue-analysis-runs/2026-10-16T11-27-50-478Z-779b19c4/analysis.json)及[交付偏移分析](inspector-delivery-analysis-runs/2026-10-16T11-28-29-762Z-c2f41ce7/analysis.json)均完整42步通过。

[完整操作分段](inspector-operation-phases-runs/2026-10-16T11-29-02-866Z-90f4b3e1/analysis.json)首次在成功整轮上执行，分别使用install/show各自的视图与逻辑CPU时钟包围区间。跨端偏移兼容宽0.4ms，仍只在恒定偏移/等速假设下使用区间边界，不计算纯IPC。

| 5000行操作分段 | install ms | show ms |
| --- | ---: | ---: |
| 业务callback | 8608 | 8404 |
| 逻辑首入队至发送返回 | 3679.0 | 3655.8 |
| 逻辑发送返回至首确认接收 | 4784.9 | 4608.7 |
| 最晚兼容发送至视图首渲染请求 | 1608.7 | 1852.6 |
| 视图首至尾渲染请求 | 1140.2 | 950.8 |
| 视图尾请求至首确认产生 | 1129.7 | 1186.5 |
| 视图首至尾确认产生 | 288.5 | 235.9 |

尾请求至首确认窗口的完整落入CPU采样分别为1115.167/1171.708ms；其中分发下未命名帧895.794/963.668ms，分发自身194.166/189.123ms，GC22.124/14.459ms。边界权重另列，不能合并两端或重叠inclusive帧。视图CPU偏移宽13.5ms。这个窗口再次把问题缩到分发链路及未知帧，但默认稳定性能仍未修复；下一项是健康自有场景上的跨上下文回调/复制成本受控定位，以及实际消费者/动态样式/启用回退。

[终版相关检查](tsx-compatibility-checks-runs/2026-10-16T11-33-59-882Z-a4c9e5de/checks.json)在加入中间归档审计、运行时源码读取及临时Debugger所有权门槛后执行，开发/默认各332/332，源码和日志封签通过。范围仍是全部benchmark测试及TSX应用/列表，不是完整npm check；新增CLI另有上述真实42步归档审计与源码捕获回执。Markdown链接存在性、git diff --check和AGENTS.md无差异检查通过。进度、判断和教训均写入PCR/报告，未修改AGENTS.md。

### 消息分发的安装包对应与未知帧

[只读安装包分析](inspector-dispatch-artifact-runs/2026-10-16T11-22-18-655Z-9e48befe/analysis.json)从当前app.asar提取单个109444字节preload成员，前后核对完整安装包SHA-256，成员SHA-256为`08e33b6aa0d7b86aba3eff8059b7f94fb3cb1d2f7bb233167549775ce217af80`。原采样profile既存封签通过；同一脚本URL的五个调用位置，在固定一行偏移下逐一匹配方法/箭头函数起点及原列号。运行时脚本完整字节及包装未捕获，不能提升为运行时全文哈希一致。

实际链路是host监听回调、transfer回调、`_onTransfer`、`_onMessage`、`_dispatchMessage`。当前包的`_onTransfer`在调用`_onMessage`之前执行`JSON.parse(e.data)`；`_dispatchMessage`先调用两个代理的handleMessage，再依次调用全局/命令/环境监听器。所选分发实现没有shift队列，ready时的历史队列使用一次splice再遍历；不能继续把该处当成已证实的平方级队列。也不能把分发函数下的scriptId=0未命名帧直接命名为前面的JSON.parse。

[门面暴露切片](inspector-dispatch-artifact-runs/2026-10-16T11-22-18-655Z-9e48befe/exposure.json)表明内部service被闭包持有；`process.contextIsolated`为真时由contextBridge.exposeInMainWorld暴露门面，否则直接写globalThis。这解释公开对象遍历为什么不一定看得到内部字段，但实际运行时隔离值、未知帧是否为跨上下文回调/复制成本仍未验证，属于下一步假设，不能记作根因。

[REA静态分析摘要](inspector-dispatch-artifact-runs/2026-10-16T11-22-18-655Z-9e48befe/rea-summary.json)及[已封签Evidence视图](inspector-dispatch-artifact-runs/2026-10-16T11-22-18-655Z-9e48befe/rea-view.json)保留Evidence ID、完整输出哈希及限制；只解析这个成员，未执行目标。工具未绑定此自定义bundle的Electron别名，零条识别边界不是边界不存在的证据；上述具体判断来自封签字节的AST和切片。MCP连接关闭后复用已安装CLI，无重装或工具配置修改。

9547完成并审计后，[只读运行时源码请求](inspector-preload-source-runs/2026-10-16T11-30-10-010Z-dc8b981c/capture.json)被`Debugger agent is not enabled`拒绝，原拒绝保持归档。随后遵循既有Debugger域所有权教训，在同一健康空场景使用[显式临时开启捕获](inspector-preload-source-runs/2026-10-16T11-33-25-527Z-36f49ee5/capture.json)：本次请求再次证明域关闭后才enable，finally disable，恢复回执、读取前空视图及前后原PID核对通过。运行时全文109544字节、SHA-256 `a86494e7ef6657f0624424eaff0384b8b1ef93df87ef7e68e17d0b895996203b`；95字节CommonJS函数前缀后完整嵌入109444字节安装包成员，另有5字节后缀，因而固定一行偏移得到全文字节对应证据。该证据针对9547本次运行，不倒推9546旧脚本全文。运行时隔离值和未知帧具体成本仍未验证；没有修改安装包、业务或失败现场。

### 执行上下文与跨桥复制微基准

当前结论：preload确实运行于独立的isolated上下文，页面门面为不可写/不可配置的原生代理；合成嵌套数据跨这个边界有可重复的复制成本。后续[真实载荷与逐监听器分段](#真实载荷与逐监听器分段)已取得实际大消息及六回调计时，并以真实载荷空回调隔离跨桥代理成本；尚未将原scriptId=0未知帧完整归因，默认稳定性能仍未修复。

[执行上下文与三份运行时源码捕获](inspector-dispatch-context-runs/2026-10-16T11-48-03-817Z-c4a955f3/capture.json)在原9547已审计空场景完成，原构建/目标/三个PID核对一致，前后均0行。Debugger.scriptParsed明确报告preload在context 4、type=isolated、isDefault=false，全文哈希仍与已捕获preload一致。默认页面的setup/send/onMessage/setLogicReady都是不可写、不可配置的native函数；isolated全局没有页面门面。两个全局均未暴露process，故没有直接读到process.contextIsolated布尔值。每次当前请求证明Debugger关闭后才临时启用，finally关闭并释放订阅。另完整封签195229字节documentstart、214762字节jsdebug和4535168字节WAWebview运行时源码。此前按profile URL请求HTTP得到500的[失败尝试](inspector-delivered-source-runs/2026-10-16T11-46-19-679Z-0b696441/capture.json)仍保留，未把该响应当源码，也未反复请求。

[合成数据跨桥微基准](inspector-context-bridge-runs/2026-10-16T11-50-56-431Z-f875ec9f/probe.json)只注册全新UUID命令及只返回items.length的回调。自有条件断点在该注册方法入口取得内部service和实际callback句柄；观察器在独立UI，计时前已删除断点、关闭Debugger和释放订阅。数据由id/value/嵌套attr组成，不是SDK真实消息。五种大小各预热两次、三轮bridge/local/local/bridge交错，每组8次调用，总计500次结果核对（480次计时、20次预热）。不调用业务分发或已有SDK消费者，不改变其注册。以下是每种大小六组计时的每次调用中位数：

| 合成条目 | JSON字节数，仅作载荷大小参考 | 跨桥ms/次 | 本地ms/次 |
| --- | ---: | ---: | ---: |
| 0 | 12 | 低于分辨率 | 低于分辨率 |
| 1 | 72 | 低于分辨率 | 低于分辨率 |
| 100 | 6291 | 0.1375 | 低于分辨率 |
| 1000 | 64791 | 1.2250 | 低于分辨率 |
| 5000 | 332791 | 6.5063 | 低于分辨率 |

先前成功清理轮的5000条中位数6.4750ms，与本轮相近；两次诊断不构成稳定业务收益。零计时代表低于performance.now分辨率，不能写成零成本。JSON字节数也不是Electron实际传输字节数；本实验没有JSON序列化后传输，没有测真实shadowSync消息，也不能把六次乘法当作实际关键路径耗时。

本次还付过一次真实清理失败：[首轮失败](inspector-context-bridge-runs/2026-10-16T11-43-13-117Z-1bf887d0/probe.json)的计时虽完成，页面以同一个函数调用offMessage后内部测试监听器仍在，严格清理检查拒绝整轮成功。修改诊断清理为核对preload中的确切函数引用，只移除本轮唯一命令；[独立恢复回执](inspector-context-bridge-runs/2026-10-16T11-44-14-642Z-e89a8e51/probe.json)仅删除原先不存在、由失败轮新建的UUID测试命令，再清理新轮自身命令，恢复3个原命令。旧失败不改状态；这不是清理任何失败业务现场。终版再次出现offMessage保留测试回调，经实际引用清理后恢复原表大小3，页面0行、原PID不变、所有owned句柄释放；最终额外请求再次证明Debugger关闭。现象已复现，跨桥代理身份变化是待进一步核实的解释，不泛化成所有Electron版本或SDK API的结论。

实际内部命令51（PAGEFRAME_COMMAND）有6个native回调。[运行时jsdebug的AST绑定分析](inspector-sdk-listener-route-runs/2026-10-16T11-52-00-133Z-de3a7045/analysis.json)找到6处同命令注册及其回调源码：自动测试命令表、事件触发、AppService publish、IB选择/发布、reset、下拉刷新/背景设置。它们含命令判断，但静态数量相同并未将运行时六个代理逐一绑定到源码，更未证明真实消息都被忽略。实际载荷与回调分段见下节；下一步先取得运行时槽位与消费者源码的对应，再评估提前路由或其他保留语义的干预，暂不跳过消费者或改SDK安装包。

[独立离线审计](inspector-context-bridge-audit-runs/2026-10-16T11-51-19-820Z-da523a78/audit.json)核对上下文、源码封签、500次校验、60组顺序、汇总及清理通过；[失败输入反例](inspector-context-bridge-audit-runs/2026-10-16T11-51-19-820Z-ff497b31/audit.json)确实拒绝首轮failed，未升级旧失败。终版相关回归[开发/默认各332/332](tsx-compatibility-checks-runs/2026-10-16T11-51-19-820Z-72e55c8a/checks.json)，包含三个新增入口的源码归档；不是完整npm check。PCR和报告更新，AGENTS.md不写进度。

### 真实载荷与逐监听器分段

当前结论：真实5000行首装包含一条292511帧的PC13消息，JSON归档为7495700字节；它依次经过六个原始跨桥回调，同步调用约3.52秒。将这份原始载荷传给新注册的跨桥空回调，单次中位数337.725ms，本地空回调低于计时分辨率，已隔离出明显的跨桥代理调用成本。它不能替代原消费者成本、解释全部旧未知CPU帧，或证明默认性能已修复。

[同一9547健康空场景42步诊断](wechat-inspector-child-list-runs/2026-10-16T12-03-46-173Z-00087488/probe.json)保持构建、目标及三个原PID，未重建或清历史索引。注册唯一UUID空回调的自有条件断点取得内部service，并逐字核对当前preload全文；计时前删除断点、恢复Debugger关闭、释放事件订阅，按实际函数引用删除临时命令。随后仅包裹cmd51原有六个槽位，不跳过回调，保留参数、receiver、返回值和异常。全42步、126个跟踪job、61000宿主身份、0异常/0恢复以及最终空态和全部原方法/开关恢复通过[独立业务审计](inspector-child-list-audit-runs/2026-10-16T12-06-01-449Z-e1f396d2/audit.json)。原监听器数组及六个原引用恢复，命令表仍3项，owned句柄释放，最终请求再次证明Debugger关闭。

[逐监听器独立审计](inspector-view-listener-audit-runs/2026-10-16T12-06-50-314Z-2f67ab24/audit.json)重放148704次调用的六槽顺序、相同载荷对象关联、参数数目、计时和恢复；[462份checkpoint审计](inspector-checkpoint-audit-runs/2026-10-16T12-06-50-314Z-1309e2dd/audit.json)核对每步11份中间归档与最终原始数据。以下只计业务测量前后标记内的调用，不包含后续节点查询：

| 5000行步骤 | callback ms | PC13消息数 | 六槽原调用累计ms | 最大帧数组 |
| --- | ---: | ---: | ---: | ---: |
| install | 8844 | 5005 | 4511.5 | 292511 |
| show | 8888 | 5004 | 4375.7 | 292506 |

每步的大数组消息各只有一条，六槽同步分段如下。槽位编号不代表已证明的消费者身份：

| 消息 | 槽0 ms | 槽1 ms | 槽2 ms | 槽3 ms | 槽4 ms | 槽5 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| install大消息 | 511.0 | 376.3 | 1569.3 | 346.9 | 354.8 | 366.6 |
| show大消息 | 386.9 | 394.3 | 1409.3 | 407.2 | 388.0 | 458.4 |

这些是原native代理调用的同步inclusive时间，包含复制、代理及真实消费者工作。观察字段和一次JSON采集在调用计时外，首装采集约23.4ms，但仍改变整个诊断的开销；不能把本轮8844/8888与前轮8608/8404ms解释为性能回退或稳定差值。六份CPU采样已封签保留，本项的逐槽审计没有声称完成这些新CPU文件的独立调用树归因。队列说明中的“不替换接收监听器”仅描述原队列探针；本轮额外启用的监听器探针明确改变了回调身份。

[真实载荷空回调对照](inspector-real-payload-runs/2026-10-16T12-08-28-512Z-37c6d4fd/probe.json)另开运行，仅注册全新UUID空函数，在计时前已按确切引用从命令表删除；只由owned CDP句柄保留，不调用业务分发或任何原消费者。将上一轮实际载荷原样作为参数，bridge/local/local/bridge三轮交错、每组两次，另各预热两次，共28次返回值核对。跨桥每次中位数337.725ms，本地结果0代表低于分辨率。结束时临时命令不存在、原命令表3项、0行/原PID不变，句柄释放、Debugger仍关闭；[独立审计](inspector-real-payload-audit-runs/2026-10-16T12-09-28-652Z-98512da3/audit.json)核对真实载荷SHA-256 `582ac6860f8faaeb192719303959f4aa4e31025f12f44283a1dd9f519ed7f3bd`、字节数、28次顺序、汇总和清理通过。JSON大小是载荷参考，不是Electron实传字节数；没有实现JSON传输优化，也不能把空回调数值乘六直接当成可消除的收益。

后续[实际绑定与路由对照](#实际监听器绑定与pc13路由对照)已完成六槽直接绑定和三轮可恢复干预；动态消费者、默认环境稳定复测、动态样式、启用/回退方案仍待验收。SDK安装包和公开运行时未修改，旧失败9546保持失败现场。

本轮新增诊断封装有三项契约回归，覆盖原参数/strict receiver/返回与异常身份、一次有界大载荷采集及所有权丢失拒绝恢复。[相关回归开发/默认各335/335](tsx-compatibility-checks-runs/2026-10-16T12-09-28-652Z-28253054/checks.json)通过，封签全部相关源码；范围仍是benchmark套件及TSX应用/For契约，不是完整npm check。PCR地图、待办、坑记录与使用说明已同步，AGENTS.md不写进度。

### 实际监听器绑定与PC13路由对照

当前结论：同一条PC13大消息在跨上下文后才进入SDK的命令守卫，因此五个不处理它的回调仍产生跨桥成本。只在已核对的完整SDK源码与实际六槽绑定下，显式跳过这五个回调，5000行安装/显示在本轮顺序诊断中较关闭路由的两轮均值减少18.5%/25.0%。原业务和节点身份保持一致；候选尚未部署，默认稳定性能未关闭。

最初[12:21成功运行](wechat-inspector-child-list-runs/2026-10-16T12-21-09-989Z-df821625/probe.json)及[旧协议绑定审计](inspector-listener-binding-audit-runs/2026-10-16T12-28-02-088Z-288bb86d/audit.json)已把实际槽位对应到源码，但后续[12:30失败](wechat-inspector-child-list-runs/2026-10-16T12-30-02-298Z-80e13a8b/probe.json)暴露“暂停时间只能匹配一个调用区间”的错误假设。业务首步通过，断点期间出现重入；失败保留在9547，未重开/恢复/复用。新的协议直接从可见wrapper帧读取event ID、slot、owner，与确切事件及时间区间交叉核对，不以时间唯一性或静态注册顺序猜身份。载荷身份分组允许同对象重复/嵌套分发，所有checkpoint、drain、激活与恢复都要求无活动调用；[反例契约](../tests/inspector-listener-events.test.mjs)覆盖真实wrapper递归分发同一对象。

当前实际对应如下，三轮均重新观测；静态源码列举的注册次序不同：

| 实际槽 | SDK消费者 | PC13时的检查 |
| --- | --- | --- |
| 0 | PageframeLoader reset | RESET为PC14 |
| 1 | 事件触发 | TRIGGER_ON_EVENT为PC8 |
| 2 | AppService publish | APPSERVICE_PUBLISH为PC13，保留原调用 |
| 3 | 自动测试 | 五个autoTest命令表无PC13 |
| 4 | 下拉刷新/背景 | PC2/PC3/PC4/PC5均不匹配 |
| 5 | IB | PC10/PC11/PC12不匹配；先读取的_enabled确认为own-data布尔值 |

枚举引用本身不证明“没有副作用”：当前只接受完整SDK SHA-256 `a24f76aae046edfa52ada63ce7805ef2497d6f9ec88941456483a3c971da331b`，逐字回调及实际命令值均需匹配。仅原receiver、两个参数、普通对象且精确own-data外层command/data与dispatcher metadata匹配的PC13可跳过；未知外层形状或命令继续全部转发，观测错误/所有权变化立即停止跳过。这不保证任意嵌套Proxy、未来SDK扩展或完整动态消费者兼容。

[三轮独立对比审计](inspector-pc13-route-comparison-runs/2026-10-16T12-48-26-266Z-49c86c2f/comparison.json)核对105份共同源码输入、同构建`ea02dda2-1c31-494e-ba6f-eaf4f2393a75`、同view61与三个原PID不变，除路由开关外的诊断flags一致。独立9549工程在全部诊断源码冻结后准备；9548旧准备工程因helper封签不符在连接前拒绝，未弱化输入门槛。以下均为5000行callback毫秒，首个100行绑定步骤含Debugger暂停，排除性能比较：

| 步骤 | A1关闭 | B开启 | A2关闭恢复 | 关闭两轮均值 | 本轮诊断减少 |
| --- | ---: | ---: | ---: | ---: | ---: |
| install | 9071 | 7653 | 9698 | 9384.5 | 1731.5ms / 18.5% |
| show | 9225 | 6787 | 8883 | 9054.0 | 2267.0ms / 25.0% |

两次控制的install漂移+6.9%、show漂移-3.7%；这是带插桩、顺序及历史状态的诊断，未随机化，不是稳定/default SDK基准。每轮真实大消息的时间戳和JSON字节略有变化，不是逐字节同消息；模型、帧数、工程和代码由独立审计核对。首装大数组均292511项，大小约7.50MB。

三轮每轮均完成42步、126个跟踪job、61000宿主核对、462份checkpoint和148704次wrapper入口；累计126步、378个job、183000宿主、1386份checkpoint、446112次入口。B实际原回调25329次、跳过123375次，A1/A2各原调用148704次；不能把wrapper入口数算成原消费者调用数。B的5000行install/show原调用分别5005/5004次，跳过25025/25020次；原调用仍包含一次实际publisher的大载荷跨桥与处理。

| 轮次 | 业务审计 | 监听器审计 | 精确ID绑定审计 | checkpoint审计 |
| --- | --- | --- | --- | --- |
| A1 | [42步](inspector-child-list-audit-runs/2026-10-16T12-43-54-766Z-f5c96a9c/audit.json) | [148704原调用](inspector-view-listener-audit-runs/2026-10-16T12-43-57-751Z-ff78e704/audit.json) | [六槽](inspector-listener-binding-audit-runs/2026-10-16T12-44-00-442Z-bd70a967/audit.json) | [462份](inspector-checkpoint-audit-runs/2026-10-16T12-44-00-733Z-77a9ca82/audit.json) |
| B | [42步](inspector-child-list-audit-runs/2026-10-16T12-46-02-652Z-6b5cc8c7/audit.json) | [25329原调用](inspector-view-listener-audit-runs/2026-10-16T12-46-06-832Z-3375506a/audit.json) | [六槽](inspector-listener-binding-audit-runs/2026-10-16T12-46-09-984Z-6687139e/audit.json) | [462份](inspector-checkpoint-audit-runs/2026-10-16T12-46-10-301Z-c4e718f4/audit.json) |
| A2 | [42步](inspector-child-list-audit-runs/2026-10-16T12-48-15-629Z-b689a615/audit.json) | [148704原调用](inspector-view-listener-audit-runs/2026-10-16T12-48-18-487Z-0a16172c/audit.json) | [六槽](inspector-listener-binding-audit-runs/2026-10-16T12-48-21-199Z-1868f66d/audit.json) | [462份](inspector-checkpoint-audit-runs/2026-10-16T12-48-21-471Z-f1cf50a0/audit.json) |

每轮均精确恢复原监听器数组/六原引用、命令表3项、方法/开关，回到0行；owned句柄释放，当前请求证明Debugger关闭，SDK异常/恢复均0。[A1](inspector-install-analysis-runs/2026-10-16T12-49-12-022Z-6a6a6713/analysis.json)、[B](inspector-install-analysis-runs/2026-10-16T12-49-12-022Z-b6299c5a/analysis.json)、[A2](inspector-install-analysis-runs/2026-10-16T12-49-12-022Z-ca53d41a/analysis.json)的18份CPU文件已独立校验采样树/权重及业务边界，重叠inclusive时间不能相加为独占CPU；并未据此完成全部旧未知帧命名。

[最终相关回归封签](tsx-compatibility-checks-runs/2026-10-16T12-49-12-022Z-9e146fb8/checks.json)开发/默认各341/341通过，包含监听器路由和直接事件ID、真实wrapper递归分发契约。当前及归档源码前后哈希一致，日志封签；范围为全部benchmark测试及TSX应用/For契约，不是完整npm check。

下一项首先验证实际事件、自动测试、IB、下拉/背景及动态样式消费者；本轮真实业务消息均为PC13，其他命令/未知外层形状只在Node契约验证全量回退。随后再做默认启用/安全回退与稳定复测。默认引擎兼容性、历史身份/退出/内存/path缺口以及真实输入/设备仍开放。PCR记录本次重入、重复TS7导入和输入封签教训，AGENTS.md未写进度。

### 在线验收的当前阻塞

窗口满额阻塞已解除：用户2026-10-17明确回复“关闭并继续”，仅授权9550旧准备失败窗口例外。[最新只读封签](inspector-consumer-surface-runs/2026-10-17T00-50-36-835Z-ee32f0b2/capture.json)后，[精确释放回执](inspector-authorized-preparation-release-runs/2026-10-17T00-51-03-608Z-fedf9edd/release.json)归档127个输入、73个产物及完整失败/捕获记录，核对原构建和PID后只关闭9550，其他目标/URL/PID不变，项目窗口15→14。该例外不扩展为清理失败窗口；原IB失败及其他根因现场继续保留。

新9566夹具已完成下述glass IB/PC10三轮72项及独立审计。此前[只读满额捕获](inspector-consumer-surface-runs/2026-10-16T16-35-42-833Z-02763707/capture.json)与[15槽源码分析](wechat-window-capacity-runs/2026-10-16T16-35-58-409Z-874b54f7/analysis.json)保留为当时阻塞证据，不代表当前仍待授权。完整录制回放、公开运行时组合、默认启用/安全回退、稳定性能，以及历史缺失现场和设备仍独立待验收。

### 录制回放的完成见证与生命周期

当前结论：9570已按用户“仅关闭 9570 并继续”的精确授权归档释放，旧反例保持failed。新9571显式输入候选已在实际SDK实例/闭包上通过tap/input录制、回放、异步排空与精确恢复，独立审计通过；一次input只产生一条记录及一次回放业务，总计四个complete job。该自有成功夹具已在恢复/审计后释放，当前14个项目。只关闭这一原生WXML诊断门槛；完整IDE、默认触摸、跨页、PC13/公开运行时组合、默认启用/安全回退及稳定性能仍开放。

原生入口`probe-inspector-record-replay.mjs <独立端口> <route analysis.json>`使用实际WXML处理器、setData完成job和最终DOM。首次[9567准备失败](inspector-record-replay-runs/2026-10-17T01-02-22-651Z-6b3ce679/probe.json)漏校SDK的__webviewId__，0步骤、未安装钩子；已严格核对逻辑pageId并保留未知/缺字段及错误业务值拒绝。用户2026-10-17回复“仅关闭 9567 并继续”后，[归档释放](inspector-record-preparation-release-runs/2026-10-17T01-13-13-498Z-ee379b75/release.json)完成128输入/73产物核对，项目15→14、其他目标/URL/PID未变。

[9568失败运行](inspector-record-replay-runs/2026-10-17T01-13-25-250Z-4a2242b5/probe.json)保存129输入/73产物。首个tap业务完成，但126次轮询未见消息；未执行input、stop或replay。[只读捕获](inspector-record-failure-runs/2026-10-17T01-14-58-685Z-c4d12c64/capture.json)确认send描述符为自有包装，而get返回不稳定native函数。固定SDK模块7228的EnvMessagerService代理优先读取桥接send并bind，绕过本地赋值；空见证不证明SDK未发送。原preload见证改为包装实际service.send，精确转发receiver/参数/返回值，支持两种参数形状，上限不中断原发送，恢复检查所有权与原描述符；业务前要求实际start的callbackID。页面层只管理生命周期。此前9项保护和[开发/默认各357项](tsx-compatibility-checks-runs/2026-10-17T01-18-46-463Z-2353c92d/checks.json)是该版本回归，不代表完整npm check。

用户2026-10-17明确回复“仅关闭 9568 并继续”后，[释放回执](inspector-record-authorized-release-runs/2026-10-17T03-30-51-638Z-dc36314b/release.json)完整保留[准备复核](inspector-record-release-review-runs/2026-10-17T01-22-01-679Z-6e038764/review.json)及失败/捕获归档，核对129输入/73产物、原tap业务、录制钩子、构建及PID，再只关闭9568；实际目标消失，其他非devtools目标/URL/PID不变，项目15→14。没有先stop/恢复/补发业务，原失败保持failed，授权不涵盖其他窗口。

新[9569运行](inspector-record-replay-runs/2026-10-17T03-31-03-342Z-3ee2e901/probe.json)完整核对实际SDK/preload/录制器类及初始数据，start回执在首个业务前被实际send见证捕获。record-tap、record-input、replay-tap三步各两次轮询即完成，job0/1/2的原生setData回调及DOM一致，录制消息恰为tap和input。stop命令已由原SDK恢复原dispatch。replay-input产生job3写入字符串undefined、job4写入recorded-value，两个setData均完成；总job为5而非4，故失败，不能用最终值正确晋级。旧probe未补采pidsAfter；[只读捕获](inspector-input-replay-failure-runs/2026-10-17T03-32-22-616Z-f8b0822b/capture.json)另证捕获前后仍为原PID63512/63845/63489，不能倒推失败瞬间的全部状态。

[独立离线审计](inspector-record-replay-audit-runs/2026-10-17T03-34-08-289Z-30e9c439/audit.json)验证全部轮询的任务编号、已完成任务不可变、三项成功前缀、真实消息/回执、录制与回放参数、双调用反例及现场见证未恢复；只认可前缀和反例，不认可整轮成功。完整归档仍为129输入/73产物。原SDK formatInput在await DOM查询后读取event.target.value，实际Exparser dispatch会沿传播路径重写target；旧seed只给外层WX-INPUT写普通value属性，实际记录的detail.value正确但顶层value缺失。未捕获该次最终target，不能命名具体祖先。原SDK模块5299的input回放先设置内部INPUT值并派发原生input，再由eventData.detail产生Exparser事件；useExparserEvent仅控制tap，不能关闭input双派发。这与实际undefined/正确值两次job一致；不扩大为所有物理输入或完整IDE行为必然相同。

当前候选`shared/inspector-record-input.mjs`只从捕获确认的内部`host.__wxElement.$.input`设置字符串并派发一次原生input，不再给外层宿主增加value或额外派发Exparser。快照读内部INPUT；回放前要求原始记录顶层字符串value、detail.value、路由与目标严格一致，允许空字符串，不能从detail回填。每次归档后立即拒绝多余业务job，保留四任务契约，不因原SDK双派发放宽为5。7项新增保护受控执行封签SDK类及实际dispatch，覆盖传播改target、异步查询后读value、缺值/错路径/错目标拒绝、内部INPUT单派发、原回放双分支及完整业务patch检查；加既有见证/数据共16项。每步完成及最终恢复前都严格核对任务id/state/type/target/patch，拒绝空补丁、错误值、额外字段与多余调用，不能靠沿用旧inputValue误判回放成功。内部INPUT候选是否生成完整原记录、SDK双派发是否仍导致额外业务及完整恢复，仍需新夹具在线验证。[前版相关回归](tsx-compatibility-checks-runs/2026-10-17T03-35-01-913Z-e31f5de9/checks.json)开发/默认各362/362通过；独立复核随后发现仅检查最终DOM不能拒绝无效input patch，已补精确业务补丁门槛及两个反例，[最终相关回归](tsx-compatibility-checks-runs/2026-10-17T03-37-01-595Z-3d75b141/checks.json)开发/默认各364/364通过，输入源码副本与日志封签核对通过；覆盖全部benchmark测试及TSX应用/列表，非完整npm check。

用户2026-10-17明确回复“仅关闭 9569 并继续”后，[9569释放回执](inspector-input-authorized-release-runs/2026-10-17T04-15-13-778Z-442368f8/release.json)核对[准备复核](inspector-input-release-review-runs/2026-10-17T03-34-37-174Z-8ce4394f/review.json)及全部失败/捕获/审计归档，129输入/73产物和原五业务任务、构建/PID及见证状态一致后，仅按该工程路径执行close；未先stop/恢复/补发业务，原failed不改。实际三目标消失，其他非devtools目标/URL/PID不变，项目15→14。另有devtools165/PID63528同时消失，其归属未在关闭前核对，不能据此声称全部其他目标不变或反向断言越权关闭；这是释放证据范围缺口。

新[9570失败运行](inspector-record-replay-runs/2026-10-17T04-15-30-387Z-dc18d63a/probe.json)完整封签130输入/73产物，原SDK/preload身份及start消息见证通过。只从内部INPUT派发一次原生input，外层宿主没有自有value，原生业务恰为tap/input两个complete job、补丁和最终DOM正确；但实际录制为tap/input/input三条。两条input均有recorded-value及相同目标/路由，第一条childName=input、eventData为空，第二条detail含cursor14/value。record-input保存116次轮询后超时；未执行stop/replay/恢复。顶层value修正有效，但候选仍不满足一一录制，不能过滤原始消息后晋级。

[只读现场捕获](inspector-input-seed-failure-runs/2026-10-17T04-16-11-950Z-dc924c00/capture.json)确认原PID98806/98886/98781前后不变、录制dispatch仍patched且stopped=false，两个见证未恢复；[独立离线审计](inspector-input-seed-audit-runs/2026-10-17T04-17-06-334Z-5fe6c5c2/audit.json)逐轮检查消息前缀、任务编号与已完成任务不可变，认可首个tap前缀及一次业务/两条input原记录反例，未把failed提升为通过。新保护在每次快照保存后也核对record命令预算，超过预期立即拒绝，避免等到超时；真实双记录反例已加入测试，针对性保护共17项通过。该失败时15槽满额，9570按原规则保留，9569关闭授权不涵盖它；后续仅在用户单独授权9570后归档释放，详见下方新回执。默认SDK稳定性能/默认启用安全回退、PC13与公开运行时组合、默认触摸/跨页/完整IDE及真机仍开放。

离线[固定源码候选](inspector-input-candidate-runs/2026-10-17T04-24-05-733Z-2fa9564c/candidate.json)只生成原始/候选录制器和replayer类文本，**没有安装或绑定实际实例**。`experimental/inspector-record-input-sdk.mjs`要求原SDK全文SHA一致及每个替换锚点唯一，仅变更三个方法：recordEvent沿父链停在最近WX组件，只有它是WX-INPUT且$.input精确拥有该内部INPUT时才忽略内部层，语义事件全部保留；formatInput在await前快照组件内部value；replayCommand仅在WX-INPUT连通且可调用的native入口派发一次后返回targetUsed，并保留100ms blur。native缺失/断开/不可调用仅在派发前走Exparser fallback，派发抛错或返回false均不补发；fallback blur对该输入路径另检查可调用性，其他输入标签保持原SDK行为。完整消息未归一化、未回填。6项离线保护比较原类/候选并覆盖中间其他WX组件、错误所有权、同值连续语义事件、异步值变化、空字符串、blur所有定时器、错误路由/目标/child和派发异常；加既有共23项。测试替身不能证明真实组件转发、实际replayer闭包依赖、实例身份、属性描述符和恢复，以上仍是安装前门槛。最初离线草案未校验fallback定时器及最近WX边界，被独立复核拒绝后修正；早版04-23-02归档不作为最终候选。 [最终相关回归](tsx-compatibility-checks-runs/2026-10-17T04-24-05-907Z-faade671/checks.json)开发/默认各371/371通过，覆盖全部benchmark测试及TSX应用/列表，非完整npm check；371版源码/副本及日志哈希复核通过。此前仅预算保护的365/365版不含新离线候选。

[9570归档准备](inspector-input-seed-release-review-runs/2026-10-17T04-23-54-429Z-09584083/review.json)已保存130输入/73产物及失败、只读捕获、独立审计副本，实时核对原构建/PID、两个complete job与原始录制消息。准备时15槽满额，录制仍active、两个见证未恢复，closeRequested=false；该回执仅证明准备时未关闭现场，后续释放依赖用户单独授权9570。


用户2026-10-17明确回复“仅关闭 9570 并继续”后，[9570释放回执](inspector-input-seed-authorized-release-runs/2026-10-17T04-28-58-151Z-0250ba3d/release.json)完整核对130输入/73产物和准备归档、原两个complete job、构建/PID及两个活跃见证，再仅按其工程路径close；未先stop/恢复/回放，原failed不改，项目15→14。其他非devtools目标/URL/PID不变；完整列出消失的app170/view173/ui169及devtools171/PID98815，后者归属未证明，不声称所有其他目标都不变。

[9571原生输入候选成功](inspector-record-replay-runs/2026-10-17T04-30-58-363Z-eb550bad/probe.json)封签132输入/73产物，PID16314/16426/16260全程不变、exception=0。显式入口为`probe-inspector-record-replay.mjs <独立端口> <route analysis.json> --input-candidate`，默认入口不安装候选。`experimental/inspector-input-binding.mjs`只读CDP函数作用域，取得真实UIRecorder导入与initMessager闭包内的同一replayer实例，分别校验原构造类全文；不新建服务或重复注册处理器，不为绑定启用Debugger。仅在原实例覆盖三个方法，保留原函数、own descriptor与prototype，跟踪异步调用和候选100ms blur，拒绝在active/timers/errors非空或所有权变化时恢复。

实际原始消息恰为tap/input两条，input顶层value/detail.value/路径/目标一致且没有childName内部层记录；未过滤或回填消息。record-tap、record-input、replay-tap、replay-input均完成，任务id0..3及完整patch/DOM正确；等待第五步candidate-drain后，formatInput=1、replayCommand=2、延迟blur=1，active/timers=0、errors为空。三个方法的原引用/描述符/prototype、自有key、录制dispatch与状态、原preload send及两组句柄均精确恢复，Debugger回到disabled。

[独立审计及原PID只读复核](inspector-input-candidate-audit-runs/2026-10-17T04-33-08-939Z-ca0e6589/audit.json)重建完整四任务契约、逐轮已完成任务/原始消息前缀、命令预算、实际记录/回放参数及所有恢复标志，再读取原实例方法原文和无own覆盖、最终业务/内部INPUT/DOM及PID；没有补发业务、安装新钩子或开启Debugger。4项绑定保护覆盖不构造服务、在途异步/blur阻止恢复、所有权变化不覆盖及源码/依赖漂移；4项审计保护拒绝正确最终值下的额外job、重复记录、已完成补丁篡改、缺value、未排空、恢复失败及PID变化。加既有23项共31项针对性保护。

[本轮最终相关回归](tsx-compatibility-checks-runs/2026-10-17T04-34-32-891Z-4d772b06/checks.json)开发/默认各379/379通过，涵盖全部benchmark测试与TSX应用/For列表契约，含31项录制输入/绑定/审计保护。源码、归档副本与两份日志哈希均已复核；这不是完整npm check。相关代码冻结后运行，无运行中编辑。PCR同步当前范围与后续门槛，AGENTS.md无差异。

[9571成功夹具释放](inspector-input-candidate-release-runs/2026-10-17T04-34-00-646Z-5f1662a6/release.json)依据上述成功/恢复/审计证据核对精确工程、构建、业务、恢复状态及三目标/PID后close，15→14；其他非devtools目标/URL/PID不变。完整列出app175/view179/ui174及devtools177/PID16327消失，后者归属仍未独立证明。不消耗其他失败现场，也不把9570授权扩展到其他失败工程。

[当前归档](inspector-record-replay-analysis-runs/2026-10-16T16-33-58-256Z-aee8c33a/analysis.json)包含原类偏移/全文、输入源码副本及哈希，9项控制通过：DOM信息查询完成前业务事件已执行但录制数据未到；查询完成后实际recordEvent/formatRecorder生成tap及目标、路径、时间戳；停止后恢复原dispatch并停止产出记录；同实例再次startRecord保留isStop=true，业务事件仍执行但记录不增加；将记录src显式转换为回放path、选择useExparserEvent后，原replayer回放tap；通过原录制命令分发器发送confirm回放时，回执先到、实际回放等待sleep，释放等待后才出现confirm事件；错误路径和缺失节点均被拒绝且不执行事件。最终原dispatch引用已恢复，自有录制钩子为空。受控业务计数不代表实际原生业务，选择useExparserEvent也不代表默认触摸路径或物理输入。

这些证据改变下一轮在线探针的设计：不能仅看到AUTO_TEST_CALLBACK就宣布回放成功；必须同时等待录制数据、正确目标上的实际业务计数/原生更新回调及最终DOM。三腿不能无条件复用停止后的同一录制器；要先观察实际IDE是否重建实例，或在自有诊断夹具明确管理、归档并恢复自己拥有的录制状态。完整事件序列、实际输入组件、默认触摸回放、跨页和公开运行时组合仍待验收，当前9项不加入既有默认57项或glass诊断适配72项在线覆盖统计。

首次分析器仅用`t.UIRecorder=`定位，既命中导出占位也命中类声明，唯一性断言拒绝并[留下失败归档](inspector-record-replay-analysis-runs/2026-10-16T16-33-10-919Z-7fc25117/analysis.json)；现使用完整类声明锚点，核对唯一性与固定哈希，不改原归档。前一版受控检查用固定次数微任务排空，已改为等待明确的数据/事件见证；[该前版成功归档](inspector-record-replay-analysis-runs/2026-10-16T16-33-27-533Z-15156153/analysis.json)仅代表对应封签版本。9550单窗口例外现已获明确确认并完成归档释放，其余失败现场约束不变。

### 实际消费者验证与IB就绪缺口

当前结论：默认exparser十九项×三轮57项，以及glass-easel临时原生就绪适配加PC10的24项×三轮72项，分别通过公开业务通道、完整行投影与独立审计。[glass当前运行](inspector-consumers-runs/2026-10-17T00-54-10-620Z-4a7e4a67/probe.json)和[独立审计](inspector-consumers-audit-runs/2026-10-17T00-56-16-696Z-03c9632b/audit.json)验证IB选择/展开、启用中更新、BODY服务操作及精确恢复，异常0，PID19349/19412/19316不变，最终0行。三轮入口282/276/288、消息组46/45/47；开启轮跳过130次无关回调。原SDK就绪Promise仍pending，适配仅临时替换并恢复，不修改安装包或默认配置；默认稳定性能尚未修复。旧私有adapter叶更新反例及旧未适配glass失败继续保留。

[当前默认引擎57项](inspector-consumers-runs/2026-10-16T14-01-50-491Z-1c376299/probe.json)及[独立审计](inspector-consumers-audit-runs/2026-10-16T14-03-24-957Z-b3a60243/audit.json)核对同构建/原目标/PID，三轮所有消费者与完整DOM投影一致。业务通过公开`Page.callMethod`提交原生setData任务，逐项保留真实回调、全部行数、key、文本、颜色、高度及条件/样式。每轮330次wrapper入口、54个业务消息组；开启轮保留130次原回调、跳过200次不处理精确PC13的回调。累计990次入口、15个原生更新任务完成。每轮精确恢复六原引用和命令表3项，最终0行、原IB/断言状态、自有测试注册项清除、句柄释放、Debugger关闭；异常0。[成功释放回执](inspector-consumers-release-runs/2026-10-16T14-03-55-888Z-d0dcae5b/release.json)核对其他项目目标/PID未变。

| 实际覆盖 | 触发与核对 | 未代表的能力 |
| --- | --- | --- |
| 样式、叶更新、重排/条件 | 原生Page.setData回调；全部行数/key/文本/颜色/高度、条件与宽度背景 | 不是公开Solid运行时集成或双端宿主身份矩阵 |
| 事件与未知形状发布 | 隔离preload dispatcher注入PC8/额外外层字段PC13；原SDK确切UUID处理器收到值 | 不是物理tap或完整IDE操作 |
| 自动测试断言 | 实际autoTest.changeAssertMode、uiRecorder状态及恢复 | 不覆盖录制、回放和全部自动测试流程 |
| 下拉/背景 | 真实wx API产生PC2/PC3/PC4/PC5；DOM margin、背景色及加载图变化/恢复 | 不等于真实手势或设备效果 |
| 默认引擎IB | 实际PC11/PC12选中/展开及恢复；IB启用中真实样式更新 | 不覆盖PC10服务调用、完整IDE交互、reset或glass-easel兼容 |

注入命令验证的是安装SDK真实回调，不能称为完整工具UI验收。三份运行时代码按实际CDP sourceURL发现、全文SHA-256核对。当前WeixinJSBridge为WAWebview包装器，测试经核对过的原SDK bridge注册UUID事件/发布处理器，结束时核对注册表中的确切引用后只清自身条目。

当前[glass-easel完整失败](inspector-consumers-runs/2026-10-16T14-04-53-866Z-c8b6d83d/probe.json)同样使用公开Page.callMethod和完整行投影验证，路由关闭时前11项通过，第12项PC11六原回调均调用、无观察器异常，IB仍false。原操作先归档operation/expectedRows/DOM/checkpoint/events再断言。[随后只读捕获](inspector-consumer-surface-runs/2026-10-16T14-06-10-013Z-0d73778c/capture.json)核对原PID33355/33421/33334未变，实际两行为b/a、文本与颜色/高度正确，IB Promise仍pending。默认exparser的[只读控制](inspector-consumer-surface-runs/2026-10-16T13-23-34-757Z-23d61090/capture.json)为fulfilled。[当前独立就绪审计](inspector-consumer-readiness-runs/2026-10-16T14-06-29-451Z-062214e3/audit.json)核对失败前缀和完整SDK：唯一resolver调用受旧vdSync/SET_DATA_CALLBACK守卫，两个IB入口先await此Promise。这支持引擎协议兼容缺口；不将稍后状态倒推为失败瞬间，也不人为resolve、伪造确认或复发失败动作。


受限诊断适配`--native-ib-readiness`只接受实际glass-easel、IB关闭的自有夹具。临时替换就绪Promise，首个业务检查点后显式arm；只有之后真实pageReRender且原生后端为已挂载BODY才放行，事件必须落在首步检查区间。原resolver从不调用、原Promise不解除等待、不伪造vdSync。结束精确恢复完整原描述符、resolver和监听状态；保护测试由5增至7项，覆盖arm前事件不能放行、重复arm及恢复后arm被拒绝。

[首次在线执行](inspector-consumers-runs/2026-10-17T00-51-17-119Z-9c12c40a/probe.json)虽完成72项和恢复，但[严格时序审计](inspector-consumers-audit-runs/2026-10-17T00-51-43-920Z-186eabc7/audit.json)拒绝开启轮早于首个业务检查点的真实事件，来源不能仅凭时间推定。加入显式arm后，仅复用这份已执行完成且精确恢复的自有夹具，不导航、不重开、不重发失败业务；第二份独立封签72项通过。任务ID15..29接续前轮0..14，前轮结果归入输入副本；审计从该封签推导基数并核对全部轮询完成。最初复用审计误要求从0编号的[失败记录](inspector-consumers-audit-runs/2026-10-17T00-54-36-395Z-d1943e4f/audit.json)保留，不重写历史。

[固定SDK源码及受控执行](inspector-native-readiness-analysis-runs/2026-10-16T16-19-21-853Z-9070eb85/analysis.json)核对WAWebview全文SHA-256，直接提取原shadow接收器及原`triggerPageReRender`执行：整批两操作结束前无事件，结束后才发送；中途抛错则只报告错误、不发送完成事件。适配在成功控制放行、错误控制仍pending，两者均完整恢复。它证明所选源码的顺序与候选语义，不代表原生调度时序或完整IB兼容已验收。[最新失败场景只读捕获](inspector-consumer-surface-runs/2026-10-16T16-14-51-120Z-2e0f87d2/capture.json)确认原PID不变、BODY已挂载、旧Promise仍pending。

[9565真实适配测试启动失败](inspector-consumers-runs/2026-10-16T16-16-23-619Z-0fb1cad3/probe.json)：CLI code10，0腿/0业务检查，不作适配成功或失败的证据。[窗口容量独立分析](wechat-window-capacity-runs/2026-10-16T16-22-13-409Z-90fd478c/analysis.json)归档当前ASAR窗口服务/运行槽源码并核对哈希：槽位0..14共15个，当前捕获15个项目各占一个，继续只需释放1个。曾未核实就说成上限10个/应关闭6个，已向用户更正，未按错误数量关闭。现请求只在补齐归档后关闭本任务9550、尚未执行业务便因源码URL发现失败的旧测试窗口；[9550只读封签](inspector-consumer-surface-runs/2026-10-16T16-18-37-782Z-5e996c7c/capture.json)核对原PID87153/87212/87129与构建、原生根/IB状态。该请求已由用户“关闭并继续”明确授权，并按本节释放回执完成；仅此9550例外，最新IB失败及其他现场保留。

[PC10改动前相关回归](tsx-compatibility-checks-runs/2026-10-16T16-19-59-742Z-4deac173/checks.json)开发/默认各346/346通过，含新增5项保护测试；不是完整npm check。该检查封签后新增的容量分析器另已实际成功执行。补强后的消费者审计[再次复核既有默认57项](inspector-consumers-audit-runs/2026-10-16T16-20-51-739Z-532b35b2/audit.json)通过，不冒充新的在线消费者运行。该较早回归不覆盖当前arm/复用改动；当前glass IB及PC10三轮验收已补齐，默认稳定性能仍未修复。

本轮补齐PC10服务验证代码，显式开关为`--ib-service`：IB关闭时忽略服务消息，开启后对SDK自带BODY身份依次悬停、选择、取消选择、取消悬停，检查对象、选中列表、根属性和overlay，并在结束时精确核对初始状态。独立auditor同步核对命令组与完整行投影。每腿新增5项，共24项、三腿72项，已在上述9566新封签中在线执行并通过独立审计；与既有默认57项分开计数。

[固定源码与PC10受控执行](inspector-native-readiness-analysis-runs/2026-10-16T16-27-30-196Z-9d707da4/analysis.json)直接执行原SDK注册守卫及服务分发：IB关闭、四种有效命令、未知事件共6项控制通过；同时保留两项原生渲染成功/异常控制。DOM查找及操作方法为受控观察桩，因此不证明原SDK实际高亮几何、任意业务节点身份、完整IDE交互或录制回放正确。该较早保护测试5/5通过，新增arm后当前为7/7；当时auditor[重验既有57项](inspector-consumers-audit-runs/2026-10-16T16-27-53-048Z-5db2eda2/audit.json)通过，并[拒绝旧叶更新反例](inspector-consumers-audit-runs/2026-10-16T16-27-53-049Z-c3939578/audit.json)，后者保持failed。上述346/346是本次PC10改动前封签，不宣称完整新版本回归已跑。

[本轮相关回归](tsx-compatibility-checks-runs/2026-10-17T01-04-02-346Z-61741b7e/checks.json)开发/默认各353/353通过，含7项原生就绪保护、3项录制见证和2项实际数据契约；不代表完整npm check。该353项为前一版封签；9567释放辅助随后实际按授权完成关闭，最新录制候选与输入保护回归见上方。最新独立审计再次通过[glass72项](inspector-consumers-audit-runs/2026-10-17T01-04-02-163Z-e6993b70/audit.json)与[默认57项](inspector-consumers-audit-runs/2026-10-17T01-06-38-253Z-3ccc802c/audit.json)，并继续[拒绝旧叶更新反例](inspector-consumers-audit-runs/2026-10-17T01-06-38-253Z-c8f27ad4/audit.json)。未拼接运行或改写旧状态。

完整录制回放仍独立待验收。固定SDK的命令回执不等待异步replayer完成，仅收到AUTO_TEST_CALLBACK不能证明业务回放结束；后续需记录实际事件序列、原生业务变化与最终DOM，并核对录制/回放钩子的所有权及恢复。源码观察不作为完整流程失败或修复的结论。

此前glass-easel[非IB十四项三轮](inspector-consumers-runs/2026-10-16T13-50-00-961Z-3687bdeb/probe.json)在[补强后的独立审计](inspector-consumers-audit-runs/2026-10-16T14-05-43-102Z-03b6313c/audit.json)下仍通过全部42项完整行投影，每轮216次入口、开启轮跳过125次。该轮经私有adapter驱动，与当前公开业务通道分别封签，不能合称同版99项，更不能以它关闭当前完整IB失败。

本轮更正一项重要漏检：最初默认引擎[私有adapter运行](inspector-consumers-runs/2026-10-16T13-45-34-169Z-92c791ba/probe.json)的早期审计只核对叶更新文本/高度和三轮一致，未检查所有行。随后[跨引擎比较反例](inspector-consumers-comparison-runs/2026-10-16T13-55-59-912Z-c6d4d24a/comparison.json)发现leaf-style只剩一行、key为空、颜色黑，不能视为完整正确；[补强审计](inspector-consumers-audit-runs/2026-10-16T14-00-49-744Z-d9430e2b/audit.json)明确拒绝旧输入。当前runner与独立auditor均逐步核对完整行投影并保留其快照。不得因控制轮也错就把三轮一致称为业务正确。

[公开原生三项控制](inspector-consumer-callback-runs/2026-10-16T13-57-48-473Z-1605e6c3/probe.json)及[审计](inspector-consumer-callback-audit-runs/2026-10-16T14-00-20-456Z-b48cd8bc/audit.json)确认无wrapper/断点的正常公开通道可保留叶更新的整行元数据及其他行；仅读取引擎后也正常回调。当前57项用相同公开业务通道，反例消失。私有adapter门面不能当作稳定业务API，具体代理/数据同步机制未完全归因，不能扩大为默认SDK日常业务故障或框架修复。

另一个诊断陷阱是暂停真实渲染回调：[9554超时](inspector-consumers-runs/2026-10-16T13-17-11-560Z-228de0e4/probe.json)与[9555独立job仍pending](inspector-consumers-runs/2026-10-16T13-24-46-142Z-5c15058b/probe.json)时，实际DOM已更新、六槽均命中、无observer异常；[原PID只读检查](inspector-binding-failure-runs/2026-10-16T13-30-07-482Z-1b219bbf/capture.json)保留job状态。[9559提前disable](inspector-consumers-runs/2026-10-16T13-41-00-807Z-df007a2f/probe.json)仍pending，否定只要先disable即可的解释。最终先确认独立UUID topic无处理器，用真实dispatcher发布无业务处理的PC13消息采集六槽直接event ID，精确撤掉自有断点/Debugger后才启动原生更新。当前57项证明该验证协议可用，不证明SDK内部哪个暂停机制导致旧回调丢失。

前期失败均保留：9550混淆profile URL与CDP sourceURL；9551误把全局包装器当原SDK bridge，均无业务检查。9552再次用HTMLElement.dataset读glass-easel key，误判正确DOM；当前独立原生夹具用明确row class核对顺序，不能升级为双端宿主身份验证。旧失败又因校验后才归档丢失已drain事件，不回填；当前全部先归档再验证。早期就绪auditor还误要求每个slot事件携带shape，现按真实首事件分组协议检查，原审计失败保留。

9557原生控制在启动前遇code10窗口上限，0业务操作。只释放已完成、精确恢复、独立审计的自有成功工程；核对精确build/项目URL/目标/PID、等待真实退出并验证其他项目未变：[消费者成功释放](inspector-consumers-release-runs/2026-10-16T13-34-19-598Z-8176be5c/release.json)、[原生控制释放](inspector-consumers-release-runs/2026-10-16T13-39-39-698Z-b0118d6e/release.json)、[前轮9549释放](inspector-consumers-release-runs/2026-10-16T13-44-32-081Z-f10a83dd/release.json)。原生控制没有历史PID记录，回执明确只按当前精确身份及即时PID核对，不杜撰历史对比。失败工程未关闭、重开或复用。

[此前相关回归封签](tsx-compatibility-checks-runs/2026-10-16T14-08-58-893Z-dc951035/checks.json)开发/默认各341/341通过；当前源码、归档副本和两份日志哈希均重新核对，当前默认成功与glass失败的源码/产物/逐步证据封签均有效。范围为benchmark套件与TSX应用/For契约，不是完整npm check。本次记录与说明的本地链接检查通过，git diff --check通过，AGENTS.md无差异。

最高优先仍是默认SDK稳定性能与安全启用方案；glass诊断IB就绪及PC10的72项门槛已通过。原生WXML输入候选的实际绑定、单次录制/回放及恢复门槛已通过；下一步做PC13与公开运行时消费者组合，再补默认启用/安全回退及无诊断稳定复测。历史ID/退出/内存/path缺口、真实输入和暂无手机的真机门槛继续开放；AGENTS.md不写进度。

## 性能问题：分段定位与未采用的候选

[99 次分段诊断](upstream-stages-runs/2026-10-14T15-07-54-324Z-06c30a45/probe.json) 在原封签构建上记录页面原生调用返回、10ms AppService 心跳及官方更新阶段。一个 Native add-4000 慢样本：总 callback 2198ms，原生调用 94ms 返回，更新前等待 853ms，更新运算阶段 1230ms，期间心跳 213 次。数据证明该样本的主要等待发生在原生视图更新链路，不能归为 Solid 同步计算阻塞；具体底层慢函数、GC 或宿主调度尚未区分。阶段字段含义依据 [微信官方 API typings](https://github.com/wechat-miniprogram/api-typings/blob/master/types/wx/lib.wx.component.d.ts) 中 setUpdatePerformanceListener。

[同构建页面 groupSetData 开关对照](upstream-page-group-runs/2026-10-14T14-59-23-726Z-626d4bb6/probe.json) 保留 198 样本与 198 核对。三臂、两种状态都有慢样本，改善方向不稳定，不采用为新的性能修复。该诊断早段还与一次组件 Node 测试重叠；宿主负载未隔离，不用局部均值估算净收益。

[glass-easel 请求配置实验](upstream-standard-runs/2026-10-14T15-13-10-447Z-5c88887f/results.json) 完成完整三轮 423 样本、432 动态核对、9 次静态检查，exception/recovery 均为 0；[独立协议审计](upstream-standard-audit-runs/2026-10-14T15-26-27-767Z-1cdbe127/audit.json) 通过。以下均为 add-5000 这一步的全部样本及三次算术平均，单位 ms；背景创建与前序操作仍保留原协议。

| 实现 | 场景 | 原默认配置三样本 | 平均 | glass-easel 配置三样本 | 平均 |
| --- | --- | --- | ---: | --- | ---: |
| Native | 追加至 5000 | 508, 464, 473 | 481.7 | 577, 512, 468 | 519.0 |
| Native | 隐藏背景 5000 + 追加至 5000 | 549, 533, 577 | 553.0 | 1962, 523, 523 | 1002.7 |
| Vue Mini | 追加至 5000 | 1932, 3381, 624 | 1979.0 | 595, 582, 610 | 595.7 |
| Vue Mini | 隐藏背景 5000 + 追加至 5000 | 809, 2055, 676 | 1180.0 | 663, 647, 886 | 732.0 |
| Solid Mini | 追加至 5000 | 553, 548, 3134 | 1411.7 | 1934, 2986, 1974 | 2298.0 |
| Solid Mini | 隐藏背景 5000 + 追加至 5000 | 3190, 634, 2089 | 1971.0 | 699, 2264, 2353 | 1772.0 |

此实验仍有显著波动，不能作为稳定修复，也不据此建立跨运行速度排名。封签确认 app.json 已写入请求配置，没有采样视图内部的实际引擎函数；不将配置实验当成内部算法证明。Hello World 五文件体积沿用原默认最小工程，不代表 glass-easel 包体积。宿主其他进程负载未隔离，模拟器不代替真机。保留全部原始值，不删慢样本、不放宽正确性、不改变原生整表更新或模板。

## 验证、来源与后续

- `npm run check` 通过：公开测试开发/默认各 85 项，类型与所有示例构建通过。
- `npm run benchmark:projection:verify` 通过：开发/默认各 163 项；上游五项契约的 TAP 日志另经协议审计归档。
- [本轮总审计](high-priority-audit-runs/2026-10-14T15-26-27-769Z-9e03ee75/audit.json) 通过：六组新证据的输入、原生见证与产物核对，126 项独立重放，完整检查日志封签，原失败和原标准产物保持不变。
- 原标准结果的当前输入漂移仅为 build-upstream-standard.mjs、run-upstream-standard.mjs 的可选引擎支持；旧输入哈希不回填，旧测量不重新标记为当前源码复测。
- 结束时端口 9515 恢复原 component-scale-v2 构建 73237326-51ba-4252-b948-f3a2ef01a6be；无操作无关 9573。

2026-10-15 后续诊断仍保留原构建的 native-value-component 查询超时现场，没有恢复 startup 路由。标准 CDP HTTP 入口与窗口控制曾不可用，现已从实际工具 IPC 调试服务取得独立视图 CPU/分配 profile；不能把进程时间关联或空闲 OS sample 冒充旧慢样本的内部证据。

仍需完成的高优先级：首先验收默认SDK环境下的稳定性能与glass-easel兼容/默认启用方案；显式引擎的身份矩阵及显式观察OFF的完整组件/Vue矩阵均已独立审计通过，但SDK旧随机分配器未改。剩余AppService保留图、退出归因、旧普通自动化通道与工具初次启动undefined触发点也未关闭。双表 10000 行已有上述组件拆分方案及实际验证，原单根产物失败保留。旧慢样本、旧 OOM 与历史错查的精确归因不能超出现存证据。旧 path undefined 仍缺故障时 main/raw 输入及旧 NW 安装包，不能证明历史根因；暂无手机，真机与真实输入门槛保持开放。Hello World 缩体积、TSX 同协议对照仍为后续中优先级，本轮不自动扩范围。
