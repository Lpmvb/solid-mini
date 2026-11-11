# Solid Mini / Vue Mini benchmark

## 结果体积与历史明细清理

2026-10-20 用户进一步要求“历史数据删掉吧”，删除已被当前轮次替代的原始数据，包括旧成功/失败/中断快照、旧视图核对、历史源码/构建副本及临时目录备份，不再为这些数据打包备份。历史目录只保留简短 Markdown 报告和根级 `run.json`；原运行状态不改写，报告中的原始文件链接可能已经失效，不能再声称完整重放旧轮次。

清理删除 79,574 个文件/链接，普通文件内容约 7.64 GiB；`du -sh benchmarks` 从 8.2G 降至约 372M（包括目录占用），结果目录约 368M。当前正式基准的完整数据占约 318 MiB，是保留内容的主要部分。

完整保留最新四组正式 TSX/WXML/Vue/Native 对比、两轮安卓实测，以及这两份当前报告直接引用的审计/准备/检查运行，共 16 个运行目录。保留集与清理范围见 [cleanup.json](results/benchmark-history-cleanup-runs/2026-10-20T08-36-00Z/cleanup.json)，删除清单记录路径、大小、SHA-256（符号链接记录目标），不保存被删除的内容。[当前保留数据核对](results/benchmark-history-cleanup-runs/2026-10-20T08-36-00Z/verification.json)只验证当前数据完整性与正式基准模型，不表示重跑了微信模拟器、真机或旧诊断。

本次授权覆盖历史失败材料；保留旧报告不等于问题已解决。输入丢字/预览闪退仍暂停，TSX 性能差距及 Inspector 等遗留问题仍按[工作计划](../.agents/docs/work-plan.md#当前剩余工作的优先级)处理。需要旧诊断数据时须新建运行重新采集，不修改旧运行状态来补造缺失记录。

部分 `benchmarks/tests/inspector-*.test.mjs` 直接依赖旧录制/SDK源码，因此全量 `benchmark:projection:verify` 目前需要重新采集匹配材料；没有将这些测试跳过后宣称全量通过。长期回归应改用专用、版本化的最小夹具，避免与可清理的测量目录耦合。独立 `benchmark:evidence` 不依赖这些历史录制。

此前 2026-10-19 从约 23 GiB 精简至 8.2 GiB，记录见 [prune.json](results/benchmark-prune-runs/2026-10-19T14-53-06-02671553/prune.json)。当时的 1,041 份报告哈希/6 个去重链接核对描述当时状态；后续历史数据删除后不可再直接重跑那份历史验证脚本。

## 临时产物清理与恢复

2026-10-19 已移除 `.generated/`、`wechat-test/`、`wechat/miniprogram/` 和 6 份成功运行的重复 `progress.json`，原清理清单见 [cleanup.json](results/benchmark-cleanup-runs/2026-10-19T12-33-17-86016839/cleanup.json)。当时保存的 `temporary-workspaces.tar.gz` 已在 2026-10-20 的历史数据清理中删除，不能再从它恢复临时 SDK 捕获或旧脚本。

新测量继续使用仓库中的原入口重新构建；旧运行中的工程绝对路径属于历史记录，不保证可直接重连。`.generated/` 也可能包含唯一材料，日常清理仍不能仅凭忽略目录名就将其视作可重建缓存；本轮删除由用户明确的历史数据清理授权覆盖。

## 基准现状与入口

以下历史工作记录及其他文档中的原始数据链接受上述清理范围约束；只有保留清单中的运行仍保存完整数据。原测量结论和问题状态保持历史含义，不代表相关录制文件仍在。

安卓设备列表与工作台的独立入口：`node benchmarks/prepare-device-lab.mjs`（加`--keyed`按id保留行），封签后CLI preview并扫码；确认设备buildId，再用`device-lab-server.mjs`与`run-device-lab.mjs`采样。`analyze-device-lab.mjs <结果目录>`核对原始回执/源码/产物/原生列表验证与进程内存归属；`compare-device-lab.mjs <默认身份目录> <按id目录>`核对运行时与原生夹具哈希一致。[设备报告与限制](results/tsx-workbench-android-performance.md)。独立debug预览夹具，不拼入上游模拟器协议，输入测试按用户要求暂停。

2026-10-18当前：[标量文字编译优化与TSX/WXML调查](results/tsx-optimization-investigation.md)。当前相邻动态组修正与标量文字编译优化已完成四组三轮正式复测：564条记录、576动态与12静态核对，异常/恢复0；创建1000行、整表更新、大列表追加的TSX/WXML分别为1.22/1.47/1.31倍，尚未全面同速。两次独立同载荷A/B中，整表更新减少7.6%和5.9%，创建和最大追加无一致收益。[当前四组正式报告](results/upstream-tsx.md)及独立审计通过；46项原生值域、13执行产物等价、公开检查各101项、兼容各440项通过。相邻动态组双引擎各18步已验收，WXS/block阴性诊断各保留；不把诊断收益推广至所有场景。PC13的288正式样本仅覆盖原观察开关false。[剩余任务按优先级](../.agents/docs/work-plan.md#当前剩余工作的优先级)。

当前公开运行时/PC13组合的入口与边界见[组合记录](results/high-priority-followup.md#公开运行时与pc13组合)：`probe-inspector-consumers.mjs`追加`--public-runtime --native-ib-readiness --ib-service`，业务使用公开data/createList与JSON字符串RPC，独立审计重放原生补丁并逐步关联提交。9572原失败保持failed，修正在9573在线72项及完整审计通过；此诊断不代表默认SDK性能修复、TSX或真实输入。

轻量候选独立验收追加`--bounded-route`：每轮先核对完整SDK/preload/WAWebview与六个原生回调引用，移除绑定诊断后安装固定统计候选。三轮各25项，未知形状放到末尾主动验证停用、六引用恢复及后续正常publish；常规消费者期间不保留逐消息事件/载荷，完整auditor仍验证所有业务补丁、callback和行投影。当前9575轻量75项及独立审计通过，9574原失败已按明确授权归档释放。离线入口`node benchmarks/replay-inspector-pc13-route.mjs <analysis.json>`仅重放真实回调源码，当前114次，不是实际SDK实例或性能证据。

原生录制回放轻量组合入口：`node benchmarks/probe-inspector-record-replay.mjs <port> <analysis.json> --input-candidate --bounded-route`；`audit-inspector-input-candidate.mjs <probe.json>`独立核对原记录、业务任务前缀、原生callback/DOM、三份源码、新六槽绑定和全程路由状态。9576已通过；仍非物理输入、完整IDE、公开运行时输入或性能结果。

双页生命周期入口：`probe-inspector-route-lifecycle.mjs <port> <analysis.json>`，离线封签追加`--prepare-only`，读取回执project后可用`WECHAT_SKIP_BUILD=1 WECHAT_PROJECT_PATH=<project>`启动新工程。协议要求调用方在导航前显式恢复，新文档重新获取三份源码与六槽绑定。9577所有权测试夹具首轮失败，未执行跨页；已归档并按单窗口明确授权释放。新9578完成真实双页、每页六槽新绑定及所有权丢失检查，并经独立审计；成功夹具已释放。`audit-inspector-route-lifecycle.mjs <probe.json>`只接受完整两页成功与只读原PID复核。成功后可用`release-audited-inspector-route-lifecycle.mjs <audit.json>`复核并释放该自有成功夹具，必须等两个视图实际退出且其他非devtools目标/URL/PID不变。


复用 Vue Mini 官方链接 benchmark 的优惠券字段、双列表结构和操作，使用固定数据及相同 WXML/WXSS 对比 **Native 全列表基线、Vue Mini 1.2.16、Solid Mini 0.1.0 + Solid 2 core RC.14**。来源与原始计时边界见 [upstream.md](upstream.md)，第三方材料许可见 [NOTICE.md](NOTICE.md)。

## 上游同协议基准

用户指定的 mp-framework-benchmark/native-benchmark 协议另有独立入口 `npm run benchmark:upstream -- --previous-project <当前工程绝对路径> --previous-build <构建身份> --port 9515`。保留原操作历史、三轮算术平均和 Native 整表提交；包括后台列表、组件局部选中、静态文章与 Hello World，不混入旧实验的中位数或稀疏补丁策略。

[完整对比报告](results/upstream-standard.md) 已取得 423 个样本、432 次动态和 9 次静态核对，并通过独立审计；实验回归开发/默认各 161/161。5000 条慢样本全部保留，Solid Hello World 的体积差另行列出。当前是模拟器公开 WXML API 结果，不代表 TSX 或原文 iPhone XR 真机排名。[协议、来源固定版本及差异](upstream-standard/README.md) 和报告给出复现方法。原十三臂组件查询失败与旧编译根因继续保留。

TSX 第四组已完成正式运行器`--tsx`与独立审计：[四组对比报告](results/upstream-tsx.md)包含564条记录、576动态及12静态核对。列表创建、整表更新和切换仍有明显TSX成本；未将null无提交当作0或混入旧423个WXML样本。[协议与差异](upstream-standard/README.md#separate-tsx-comparison)。离线入口仍为`node benchmarks/prepare-upstream-tsx.mjs`。


后续高优先级处理见 [身份与耗时报告](results/high-priority-followup.md)：新增身份保护通过 126 次模拟器检查，实验回归开发/默认各 163 项。`benchmark:upstream` 可显式追加 `--component-framework glass-easel` 建立独立的全三臂引擎配置实验；默认配置保持不变。该实验完整 423 样本及独立审计通过，但仍有慢样本，不能作为稳定性能修复。198 项页面分组和 99 项耗时分段诊断也单独归档；原身份失败的历史归因及 SDK 视图慢阶段仍未闭环。

原封签 Native 5000 行身份复现入口 `probe-component-native-identity.mjs` 只能复用已打开的原 9515 构建并读取其运行记录；该窗口已关闭、记录已于 2026-10-20 清理，入口于 2026-11-11 删除。保留的独立复核：`node benchmarks/audit-native-identity.mjs <运行目录> ...`，区别同批冲突与已卸载节点的跨批 ID 复用；审计通过不改变来源运行的失败状态。此入口是身份诊断，不计为正式性能样本。

查询挂起时，当前版本会独立取消临时包装并归档已完成部分；清理 RPC 失败另记，不重发原操作。旧 2026-10-15 扩大轮在补此机制前已超时，其 job/临时包装仍保留；不要直接在该现场继续运行新探针。`capture-component-query-stall.mjs <probe.json>` 在 Query.in 提前终止，捕获真实宿主而不发视图查询，其数据不能替代缺失的查询返回。审计该旧失败需显式 `--stall-capture=<捕获目录>`；当前输入已变化时，另用 `--archived-inputs=<保存旧 inputs 的审计目录>`，只验证旧封存来源并列明当前漂移，不把历史样本改成新版本验证。完整路径见 [本轮报告](results/high-priority-followup.md)。

## inspector 子节点诊断候选

`node benchmarks/probe-wechat-inspector-child-list.mjs <空闲端口> --candidate --enable-inspector` 新建显式glass-easel的平铺列表诊断工程，执行100/1000/5000行各14步，记录真实开关、通知/枚举工作量和原始任务。`--candidate` 仅在自有内存中替换子节点回调；省略它运行原实现。`--enable-inspector` 明确允许开启原先关闭的DOM观察，Exparser原开关保持不变；不能预设新工程默认开或关。成功恢复自有方法、观察器及原开关，失败保留现场，不重发业务或重开工程。它不修改SDK安装包、公开运行时或默认引擎。

复用只接受已完成且已独立审计、最终清空并恢复的自有工程：追加 `--reuse <成功probe.json> --audit <该运行audit.json>`，端口仍为原端口。工程路径直接从成功记录派生，不再手写 `.generated` 路径；实际构建、目标、PID、空视图及产物必须一致，不执行CLI开窗、导航或重建。复用保留之前的执行历史。

追加 `--verify-messages` 使用独立全子节点遍历核对真实SDK插入/删除消息，逐条保存实际及预期节点/前驱ID；该oracle重新引入全遍历成本，其耗时不得参与性能比较。业务归档审计为 `node benchmarks/audit-inspector-child-list.mjs <probe.json>`；三轮比较和消息审计为 `node benchmarks/audit-inspector-child-list-comparison.mjs <候选probe> <候选audit> <原实现probe> <原实现audit> <消息probe> <消息audit>`。完整来源与范围见 [三轮报告](results/high-priority-followup.md#inspector-子节点遍历候选与真实消息核对)：每轮42项、24436条消息核对通过，结构步骤仍慢，不代表默认环境稳定性能已修复。

离线算法工作量入口 `node benchmarks/probe-inspector-child-work.mjs <已捕获capture.json>` 先核对外部SDK源码大小和SHA-256，提取真实方法后执行18组确定性重放。完整SDK留仓库外，仓库保存必要方法及来源哈希；合成通知不代替实际频率、完整CDP格式化或模拟器耗时。

追加 `--profile-attributes` 保留全部通知并统计属性回调与同步消息分发，保存实际CDP种子/属性载荷；不可与 `--verify-messages` 混跑。再显式追加 `--filter-attributes` 才跳过与已知CDP属性状态相同的消息，真实变化和未知节点仍转发。它改变调试事件流，仅供自有场景诊断，不修改SDK安装包或业务，也不代表长期缓存/全部调试器语义已验证。成功后恢复自有方法。

属性缓存v2按实际节点对象保存值，并用弱引用索引防止数字ID复用及SDK提前删除映射；子树移除、文档读取/重置和模式变化会撤销信任，过期或读期间发生修改的文档不会重新填入缓存。`--exercise-cache-lifecycle`（需要 `--profile-attributes`）仅在已核对的空场景追加真实inspector重置、文档刷新、composed/原模式切换及并发文档读取，随后按原业务协议执行42步；不重启应用或用重置代替异步栅栏。完整种子/失效/身份事件由同一属性审计入口独立重放；[实际结果与边界](results/high-priority-followup.md#inspector-属性缓存生命周期与代际验证)。

`--arm` 默认 `flat-local`，另支持 `public-component`、`public-list-component`、`native-value-component`。组件每步归档props原始任务和完整双端原生身份，业务审计另行重建核对。`--exercise-page-lifecycle` 需要组件arm和属性归档，在候选保持启用时追加两类公开组件各100行安装及两次reLaunch，逐项归档和独立属性重放，再运行完整42步；不覆盖导航栈、分包或所有消费者。成功场景换页前仍需原运行及独立审计的精确封签、目标/PID与空页校验；实际导航后允许view更换，但AppService/UI身份必须保持。[组件与跨页证据](results/high-priority-followup.md#inspector-候选的公开组件与跨页验证)。

属性独立重放：`node benchmarks/audit-inspector-attributes.mjs <probe.json> <该轮业务audit.json>`；跨轮比较：`node benchmarks/compare-inspector-attributes.mjs <全消息属性audit.json> <过滤属性audit.json>`。详见[属性通知对照](results/high-priority-followup.md#inspector-重复属性通知的因果对照)：各42项与164781次属性尝试独立核对，5000行结构操作过滤约0.33–0.35秒、恢复分发后约11–12秒；安装/显示仍慢，顺序单样本不是正式稳定性能结论。

`--profile-install` 在5000行install/show期间保存AppService/view/UI六份原始CPU profile；不可与消息oracle混用，采样轮不能参与性能比较。只停止自有成功启动的profiler，已有采样拒绝时不接管。独立调用树分析：`node benchmarks/analyze-inspector-install.mjs <probe.json> <业务audit.json>`。

`--profile-pseudo-replies` 归档当前view的伪元素回复和其他消息的顺序屏障；再显式加 `--batch-pseudo-replies` 才合并opcode79回复。它不缓存/跳过原生查询，保留callback ID、值和顺序，其他消息/附加参数/receiver变化先flush再原样转发。暂不支持带候选跨view导航，成功恢复精确descriptor。审计：`node benchmarks/audit-inspector-pseudo-replies.mjs <probe.json> <业务audit.json> [全回复audit.json]`。实际2万帧→40次发送后首装仍约10秒，[结果与未完成门槛](results/high-priority-followup.md#首装采样与伪元素回复合并)；不是默认性能修复。

`--profile-pseudo-queries` 还需要回复归档，仅观察原始查询的调用、返回和异步完成，保留原Promise/参数/receiver；额外归档view消息的数值操作码，不保存其他消息的完整载荷。查询延迟彼此重叠，不能相加为墙钟或CPU时间。独立分析：`node benchmarks/analyze-inspector-pseudo-queries.mjs <probe.json> <业务audit.json> <回复audit.json> <实际路由capture.json>`。

`--profile-native-styles` 需要查询分段，仅在当前view包装原生 `getComputedStyle` 与已返回伪元素style的 `getPropertyValue`，保留实际对象、参数、receiver和返回值，分别记录同步调用时间；不缓存或跳过样式。每步另在业务任务返回后、render fence与节点快照前读取回复计数边界，操作阶段和整步核对阶段的操作码分别汇总。观察器开销、事件循环等待及inclusive同步计时不能等同独占CPU或稳定收益。成功按精确descriptor恢复，异常保留现场。

`--profile-message-queue` 需要请求/确认计时，保留原消息对象和callback，观察逻辑端push/block/unblock/flush、实际发送/接收与视图重渲染触发。`--profile-view-backend` 再观察实际backend.render到达，不替换传入callback。`analyze-inspector-queue-timing.mjs` 接收运行、业务审计、回复审计、queue入口采集；启用backend观测时还需第五项backend入口采集。独立重放完整入队/发送FIFO，并按未完成生命周期处理回调ID复用；计时为诊断，不能相加重叠区间或跨端时钟求差。

诊断现在逐项标记读取phase，操作边界、逻辑/视图身份以及每次取出的事件先独立归档和封签，再读取下一项；中间I/O发生在该步操作和CPU采样之后，仍会改变后续诊断环境。`capture-inspector-failure.mjs <失败probe.json> <同工程UI中继端口>`仅只读捕获原PID/URL、当前逻辑/视图和pending状态，不能用当前可响应倒推故障时状态。`analyze-inspector-failed-prefix.mjs <失败probe.json>`只独立核对已完成前缀，不把failed提升为42步成功。[当前失败边界与各332项相关回归](results/high-priority-followup.md#视图采样对齐与核对超时)。

`analyze-inspector-dispatch-artifact.mjs <失败probe.json> [app.asar]`只提取指定preload到新的自有目录，前后核对包哈希，用AST核对采样位置并保留必要方法；不执行或修改安装包。[五个位置对应与未命名帧边界](results/high-priority-followup.md#消息分发的安装包对应与未知帧)不能代替真实调度/复制成本的运行时验证。

完整42步[视图分段与420份中间归档](results/high-priority-followup.md#完整视图分段与中间归档验收)已实际通过。中间归档独立核对入口：`audit-inspector-checkpoints.mjs <probe.json> <业务audit.json>`；完整CPU分段入口：`analyze-inspector-operation-phases.mjs <probe.json> <业务audit.json> <队列analysis.json> <CPU analysis.json> <交付analysis.json>`。`capture-inspector-preload-source.mjs <成功probe.json> <业务audit.json> <安装包analysis.json>`仅在已审计空场景请求脚本，默认拒绝后保留unknown；显式`--owned-debugger`只在当次请求证明原域关闭时临时启用，并在finally恢复关闭，不接管已启用或未知状态的调试器。9547实际全文完整包含封签成员，未知帧归因仍开放。当前5000行安装/显示仍8.6/8.4秒，诊断完成不表示稳定性能修复。

`capture-inspector-dispatch-context.mjs <成功probe.json> <业务audit.json> <成功preload capture.json> [--view-sources]`只对已审计空场景临时开启原先已证明关闭的Debugger，取得preload执行上下文、页面/isolated门面形状；可选读取封签CPU中实际documentstart/jsdebug/WAWebview脚本，finally关闭并释放订阅。`probe-inspector-context-bridge.mjs <context capture.json> [本脚本先前清理失败的probe.json]`注册唯一UUID空回调，通过自有条件断点取得内部实际引用，计时前关闭Debugger；仅测合成数据跨桥与本地调用，成功必须精确清理、空页/原PID不变、最终证明Debugger关闭。可选第二参仅回收同构建/PID、原先不存在且由该失败诊断创建的唯一命令，不接受业务失败现场。`audit-inspector-context-bridge.mjs <context capture.json> <bridge probe.json>`离线核对500次校验、交错顺序、汇总与清理，拒绝failed输入。[当前约6.51ms/5000合成条目及边界](results/high-priority-followup.md#执行上下文与跨桥复制微基准)不能替代实际消息成本或稳定业务性能；页面offMessage曾保留测试监听器，必须核对preload实际引用后再精确清理。

`--profile-render-requests` 需要 `--profile-render-acks`，记录原 channel.render 的请求/回调和视图发送同步计时；替换callback身份，仅采样每步前4个来源栈。两端时钟独立，不能相减推断单向IPC。`analyze-inspector-render-requests.mjs` 接收运行、业务审计、回复审计及实际render入口采集，独立重建顺序/并发与测量边界。只读入口脚本 `capture-inspector-render-route.mjs`、`capture-inspector-view-dispatch.mjs`、`capture-inspector-queue-route.mjs` 均接收已完成运行及其业务审计，核对真实空场景、构建和PID；方法文本不证明性能根因。

`probe-wechat-inspector-child-list.mjs`的`--view-listener-source <context capture.json>`须配合`--reuse/--audit`，只接受同构建/目标/PID的已审计空场景，不能跨页。当前请求证明Debugger关闭后，独立UI观察自有条件断点取得service，逐字核对preload，删除临时注册、关闭Debugger再包裹原六个cmd51监听器。保留每个原调用并分别计时，观察有限字段，最多采集一份不超过16MiB JSON的大载荷。成功精确恢复原数组/六原引用并释放句柄；失败保留现场。该选项额外改变监听器身份，队列探针自身不改监听器的范围说明不能覆盖它。`audit-inspector-view-listeners.mjs <probe.json> <业务audit.json>`独立核对顺序、载荷、计时和恢复，导出封签载荷。`probe-inspector-real-payload.mjs <context capture.json> <probe.json> <业务audit.json> <监听器audit.json>`仅以该真实载荷调用唯一新注册空回调与本地空函数，计时前删除临时命令、不调用原消费者；`audit-inspector-real-payload.mjs <real-payload probe.json>`离线审计。[当前结果与限制](results/high-priority-followup.md#真实载荷与逐监听器分段)：7.50MB载荷跨桥空回调337.725ms/次，业务仍约8.8秒，未部署性能修复。

`--bind-view-listeners <静态route analysis.json>`还需监听器采集；只接受已核对完整SHA-256的SDK源码，在首个100行安装中临时观察六个原回调，从可见wrapper帧直接读取event ID/slot/owner，按精确事件绑定。全部自有断点/订阅/全局key移除并关闭Debugger后才继续；首步含暂停，不参与性能对比。`audit-inspector-listener-bindings.mjs <probe.json> <业务audit.json> <监听器audit.json>`的新版协议要求直接事件ID，不接受历史时间区间回退；监听器审计要求所有marker/安装/激活/恢复状态activeCalls为0，按payload分发栈支持对象复用与重入，拒绝缺槽。旧协议的归档审计不因此变成新版验收。

`--route-pc13 <绑定audit.json>`为额外显式候选：必须在本轮重新绑定六个槽位、核对命令值/自动测试表以及IB标志的普通布尔字段，再开启。仅普通对象、精确own-data外层command/data、原dispatcher两项metadata、原receiver/参数数量匹配的PC13跳过五个不处理它的回调；未知外层形状和命令均转发。观测错误及所有权变化立即停止跳过。该边界不保证任意嵌套Proxy、运行中SDK扩展或完整消费者兼容。`rebind-inspector-listener-route.mjs <新context capture.json> <旧静态route analysis.json>`只在完整源码字节一致时复用静态位置，不复用运行时槽位。三轮对照应在冻结全部源码之后，用同构建/PID依次关闭、开启、关闭；`compare-inspector-pc13-route.mjs`依次接收每轮的probe/业务audit/监听器audit/绑定audit，共12个路径，独立拒绝代码、工程、PID、flags或恢复漂移。[实际三轮结果](results/high-priority-followup.md#实际监听器绑定与pc13路由对照)中5000行安装/显示较关闭两轮均值减少18.5%/25.0%；顺序诊断仍不代表稳定默认性能或已部署修复。

`--profile-render-acks` 需要查询/回复分段，另归档opcode9渲染确认的完整callback ID和null/错误字符串；默认同步原样发送。显式添加 `--batch-render-acks` 才在同一微任务中合并确认，最多512个原始调用，未知消息、附加参数和receiver变化仍是顺序屏障；混合opcode79/9只有两类合并均开启才可合并。确认值、条数和顺序均保留，调度时机改变，不能据此声称完整消费者兼容。回复审计器支持同构建/PID/探针源码的确认开关对照及恢复轮，并独立重放每条确认；不同类型发送计数可能重叠，不能相加当总发送次数。

## TSX 首个切片验证

显式glass-easel列表兼容验收使用 `node benchmarks/verify-wechat-tsx-tasks-glass.mjs --port <空闲端口>`：只新建独立工程，不切换/关闭旧工程；十四步实际业务及双端节点身份核对，成功移除自有WeakMap，失败保留现场，不重发动作或重启。最新完整运行〔已清理〕与独立审计〔已清理〕通过；离线入口 `node benchmarks/audit-tsx-tasks-glass.mjs <verification.json>`。这不是性能或真实输入验收。

任务列表用同一入口加 `--example tasks`，例如 `node benchmarks/verify-wechat-tsx.mjs --example tasks --previous-project <当前工程绝对路径> --previous-build <当前构建身份>`。默认仍验证计数器。任务清单 最终运行〔已清理〕 通过 14 次原生节点/统计/补丁核对；显式 tap/input 派发不算真实鼠标/键盘或手机输入。`--resume-run` 只允许 verifier 及其任务 helper 变动，原哈希与新哈希各自留存；应用输入与原产物必须不变。

[verify-wechat-tsx.mjs](verify-wechat-tsx.mjs) 是语义验证入口，不是性能基准。它要求先提供当前已打开工程及其构建身份，然后在同一端口有意切换到封签 TSX 工程；成功后恢复原工程并核对 ID。失败保留现场，不自动换端口、重建或重开。

```sh
node benchmarks/verify-wechat-tsx.mjs --port 9573 \
  --previous-project /absolute/path/to/current/project \
  --previous-build CURRENT_BUILD_ID
```

`--resume-run <run-id>` 仅供验证脚本修正后连接原工程，先断言应用输入与产物未变；不会重新编译。当前 7 次原生节点成功核对〔已清理〕 使用此模式，首轮尺寸字段断言错误保留为失败。事件经真实节点 dataset 显式调用入口，不算物理输入验收；细节与能力边界见 [TSX 文档](../docs/tsx.md)。

## TSX 应用、性能与体积

新建独立glass-easel应用验收：`node benchmarks/verify-wechat-tsx-app.mjs --fresh --glass-easel --port <空闲端口>`。当前十步业务/十次双端节点成功〔已清理〕覆盖插槽、属性/事件、隔离样式、挂卸与返航；独立离线审计〔已清理〕也核对引擎诊断真实SDK句柄传输修复。实际引擎须双端确认，不能只看app.json。默认引擎、稳定性能及设备结论仍开放。

相关回归：`node benchmarks/check-tsx-compatibility.mjs` 串行运行全部实验测试及TSX应用/列表契约，分别development/default；逐次归档完整源码和日志、核对前后封签。此命令不是完整 `npm run check`，也不启动微信工具。

快速诊断入口（不建运行目录、不封签，结果不能当正式证据）：`node benchmarks/run-upstream-logic.mjs <已构建工程>` 用mock宿主比较各臂上游协议的逻辑线程耗时，`node benchmarks/run-component-lifecycle.mjs <已构建工程>` 比较单个原生组件的挂载/属性更新/卸载，`node benchmarks/probe-upstream-arms.mjs --project <已构建工程> --port <空闲端口>` 在模拟器里按上游历史比较选定的臂。模拟器计时期间不要同机跑测试。[2026-11-10对照](results/upstream-arms-probe-runs/2026-11-10/README.md)。 模拟器探针中途失败时把已测样本写到 `<out>.failed.json`，只供排查。

`npm run benchmark:tsx` 构建当前 minified native/公开绑定/TSX 工作负载，100/1000 行各独立进程、4 轮预热、16 个新 VM、每 VM 30 次更新，记录首次 callback、单行更新、实际 JSON/路径重放以及应用产物逐文件/gzip。只测 Node VM；map 单独计数，gzip 非上传包。应用独立构建两次，字节必须相同。报告写入新的 `results/tsx-runs/<run>/tsx.json`，审计器已识别该文件名。当前结果见 [Node/体积报告](results/tsx-runs/2026-10-14T10-34-46-063Z-0f6f15e1/README.md)。

模拟器测量使用对应已封签 Node 产物，必须提供当前开放工程和构建身份：

```sh
node benchmarks/run-wechat-tsx-performance.mjs \
  --source-run <tsx-run-id> \
  --previous-project <当前工程绝对路径> \
  --previous-build <当前构建ID> --port 9573
```

它先核对来源输入与归档字节，只打开一次新封签工程，同一工具/基础库三组交错采样；一轮预热、三轮正式，24 次挂载与 72 次更新逐次核对全部真实 WXML 行节点/尺寸/值、callback、在途峰值与独立补丁重放。安装从暖页面 onLoad 开始，不是完整应用冷加载；WXML 见证耗时含 RPC 查询等待，不是纯绘制。成功才恢复原工程并核对 ID；失败留同一窗口，禁止重编译/换端口兜底。当前 [模拟器报告](results/wechat-tsx-performance-runs/2026-10-14T10-38-24-342Z-976e5ef4/README.md) 含原始 patch、节点、时钟和哈希。

组件/应用功能入口为 `node benchmarks/verify-wechat-tsx-app.mjs --previous-project <path> --previous-build <id> --port 9573`，覆盖属性、真实 triggerEvent 父子通道、slots、隔离样式、两实例、挂卸与返航，事件仍显式派发。verifier 等待 handler 返回的原生导航 Promise，不能只等目标路由出现；当前 完整十项成功〔已清理〕。旧九项失败和独立只读 recover-wechat-tsx-app.mjs 恢复均保留；恢复不导航/重建，也不把原失败改成功。

初始化公平对照用 `node benchmarks/probe-tsx-cost.mjs <before-tsx-run-id> <after-tsx-run-id>`：校验封存产物、相同 WXML/业务夹具/依赖，当前同一 worker，六对进程交替顺序，每侧 96 个正式新 VM；改后另断言叶补丁。[当前对照](results/tsx-cost-runs/2026-10-14T10-41-18-521Z-6e35c9d3/README.md) 与 [四项处理汇总](results/tsx-fixes.md) 保留成本与根因未闭环的边界。离线安装包探针 `node benchmarks/probe-wechat-compiler-artifact.mjs` 执行当前安装包独立模块的 20 项受控案例，不修改工具、不启动项目，不能替代旧故障现场。

`node benchmarks/probe-inspector-consumers.mjs <独立端口> <静态route analysis.json> [--legacy] [--non-ib]`创建原生两行消费者夹具。默认请求显式glass-easel，`--legacy`使用默认exparser；默认十九项，`--non-ib`显式排除五项IB，不代表完整消费者验收。每轮先以确认无处理器的UUID发布消息采集六槽绑定，撤掉自有断点/Debugger后才通过公开`Page.callMethod`驱动原生业务；依次关闭/开启/关闭路由，先归档再断言完整行投影、真实回调和各消费者状态。`audit-inspector-consumers.mjs <probe.json>`独立核对全部投影、转发、三轮结果、所有权及精确恢复，拒绝原私有adapter轮次的叶更新反例。[默认57项与glass诊断适配72项](results/high-priority-followup.md#实际消费者验证与ib就绪缺口)不代表默认启用或稳定性能修复。

`probe-inspector-consumer-callback.mjs <独立端口>`使用公开通道完成无wrapper/断点的原生叶更新控制，再仅读取实际引擎并复核回调；`audit-inspector-consumer-callback.mjs <probe.json>`核对独立控制。`capture-inspector-consumer-surface.mjs <failed probe.json> --dom`仅在精确原PID与工程封签匹配后读取失败DOM、IB Promise状态，`capture-inspector-binding-failure.mjs <failed probe.json> [--logical]`仅读取现有UI观察器闭包及可选逻辑job/源码，不resume、改domain或恢复现场。`audit-inspector-consumer-readiness.mjs <glass只读capture.json> <默认引擎只读capture.json>`离线核对两份控制和实际SDK就绪守卫；不把稍后捕获倒推为失败瞬间。

`release-audited-inspector-consumers.mjs <成功probe.json> <独立audit或最终route comparison.json> <其他健康relay端口>`只释放相应自有成功工程，核对封签、实际build/项目URL/目标/PID，等待确切目标消失，并验证其他项目目标/PID未变。原生callback控制若未保存历史PID，回执明确仅按当前精确身份及即时PID核对。失败工程不关闭或重开。窗口上限必须保留启动失败回执，不能改端口掩盖错误。

`probe-inspector-consumers.mjs ... --native-ib-readiness`仅在完整glass-easel夹具临时接入真实`pageReRender`与已挂载原生BODY，保留原Promise/resolver，结束精确恢复；不能与`--legacy`或`--non-ib`混用。`analyze-inspector-native-readiness.mjs <dispatch context capture.json>`封签源码、提取并受控执行原接收器/事件的成功与异常分支，不代表在线SDK兼容验收。真实诊断适配及PC10/IB已通过原生9566及公开9573各72项和独立审计；不代表默认SDK修复。

`probe-inspector-consumers.mjs ... --ib-service`在完整覆盖中增加五项PC10检查：IB关闭时忽略服务命令，以及开启后的BODY悬停、选择、取消选择、取消悬停。BODY身份由原SDK创建，逐项归档选中/悬停对象、列表和overlay状态，结束恢复初始状态；不能与`--non-ib`混用，可与glass就绪适配组合。每轮24项、三轮72项已在线执行并通过独立审计，临时适配及原状态精确恢复。源码分析器另受控执行原PC10注册守卫和服务分发的6项控制；它们不能代替原SDK DOM高亮、完整IDE交互或录制回放验收。

`--native-ib-readiness`在首个业务检查点显式arm，arm前事件不解除等待；首个真实pageReRender必须落在该步区间，原Promise/resolver结束精确恢复。仅支持首次复用已执行完成且精确恢复的自有夹具（不接受已复用运行作为前驱）：设置`WECHAT_CONNECT=1 WECHAT_SKIP_BUILD=1 WECHAT_COMPLETED_CONSUMERS=<已完成probe.json> WECHAT_PROJECT_PATH=<同一project>`；核对构建、归档、PID和当前页面，不导航或重开，任务ID连续递增，审计从封签前轮推导基数。失败业务现场不复用。

`probe-inspector-record-replay.mjs <独立端口> <route analysis.json>`创建独立默认引擎tap/input录制夹具，默认保留原SDK。显式追加`--input-candidate`才绑定固定SDK的三方法诊断候选：读取原方法作用域和真实replayer单例，分别校验类全文，在原实例覆盖方法并保存精确descriptor，不新建服务/重复注册。每次保存后拒绝多余业务job/录制命令，严格核对四任务完整patch及真实消息value/detail/路径/目标；恢复需所有异步/blur排空、无错误且所有权不变。9571已完成tap/input各一次录制和回放、第五步排空及全部恢复，132输入/73产物、PID不变、exception=0；`audit-inspector-input-candidate.mjs <success probe.json>`独立核对所有前缀，并只读复核原PID上的原方法、业务和DOM。`release-audited-inspector-input-candidate.mjs <audit.json>`只在成功/恢复/审计及实时身份核对后释放自有夹具；9571已释放，当前14项目。新增绑定/审计8项加既有23项共31项针对性保护；最终相关回归〔已清理〕开发/默认各379/379通过，非完整npm check。[证据与完整边界](results/high-priority-followup.md#录制回放的完成见证与生命周期)。

旧9568/9569/9570失败及反例保持failed，均已分别按用户精确单窗口例外归档释放。`audit-inspector-record-replay.mjs <failed probe.json> <capture.json>`仅审计9569三项前缀/双回放反例；`capture-inspector-input-replay-failure.mjs`只读捕获该类现场。`capture-inspector-input-seed-failure.mjs <failed probe.json>`与`audit-inspector-input-seed.mjs <failed probe.json> <capture.json>`保留并核对9570一次业务/两条input记录，130输入/73产物。归档准备与一次性窗口释放脚本（`prepare-inspector-*-release`、`release-authorized-inspector-*`）在对应窗口关闭后于 2026-11-11 删除。`prepare-inspector-input-candidate.mjs <route analysis.json>`仅生成原始/候选类文本，仍不安装；实际绑定由上面的显式探针完成。其他失败现场保留。完整IDE、物理输入、默认触摸、跨页、PC13/公开运行时组合、稳定性能及默认启用/安全回退仍待验收。


`analyze-wechat-window-capacity.mjs <启动失败probe.json> <含targets的只读capture.json>`仅读取ASAR实际索引及两个固定哈希模块，封签15槽定义、空槽异常守卫和当前已捕获的15项目，不关闭或预留槽位。与人工核准的单窗口释放例外分开；旧成功释放入口不扩大为失败窗口清理器。

`node benchmarks/analyze-inspector-record-replay.mjs <dispatch context capture.json>`从固定哈希SDK提取完整原录制器/回放器类，归档并执行9项受控检查：异步录制数据、停止/同实例重启、录制tap回放、早于回放事件的命令回执及错误路径/节点拒绝。使用明确的数据/事件完成见证，不靠等待固定时间推断完成。DOM、事件后端及bridge为测试替身，因此该结果不计入在线消费者覆盖；同实例重启仍保留isStop的结论只适用于本次受控类生命周期，完整IDE是否重建实例尚待验证。

## 运行

```sh
npm ci
npm run benchmark:verify
npm run benchmark:node
npm run benchmark:compare -- <before node.json> <after node.json>
npm run benchmark:profile
npm run benchmark:scaling
npm run benchmark:projection:verify
npm run benchmark:projection
npm run benchmark:list
npm run benchmark:density
npm run benchmark:batch
npm run benchmark:columns
npm run benchmark:columns:render
npm run benchmark:columns:ui
npm run benchmark:columns:cost
npm run benchmark:columns:component -- --public-components
npm run benchmark:resources
npm run benchmark:density:render
npm run benchmark:startup:render
npm run benchmark:size
npm run benchmark:render
npm run benchmark:evidence
npm run benchmark:audit
```

当前实际渲染入口是 `benchmark:render`：构建独立的九组生产页面到本次运行自己的 `.generated/<kind>/<run>/`，默认 macOS 开发者工具 CLI / 端口 9441，可设置 `WECHAT_RENDER_PORT`。需先登录；AppID 从 `wechat/project.config.json` 复用，本地已通过工具“导入项目 → 测试号”获得测试号，无需 AppSecret。shared/private config 都固定基础库 3.16.2。详细结果见 [渲染报告](results/wechat-render/README.md) 和 [模拟器记录](results/wechat-status.md)。

SDK 0.12.1 的 Page.* RPC 在本机工具版本超时，旧 `benchmark:wechat` 入口保留作历史尝试。新 runner 使用公开 MiniProgram.evaluate/App.callFunction 和实际原生 SelectorQuery；没有用 Node mock 代替微信视图。已有编译完成的自动化窗口可只读重连：

```sh
WECHAT_CONNECT=1 WECHAT_SKIP_BUILD=1 WECHAT_PROJECT_PATH=/path/to/compiled/project \
  WECHAT_RENDER_PORT=9461 npm run benchmark:render
```

`WECHAT_SKIP_BUILD=1` 必须同时给出 `WECHAT_PROJECT_PATH`；跳过构建时 runner 不写该工程，只校验它的 `benchmark-build.json` 清单、把产物快照进本次运行目录，并用工程内的 `__benchmarkBuild` 标识确认连上的 AppService 就是这份产物。修改源码后先 `npm run benchmark:render:build`，等工具完整编译后再连接；不要在采样过程中重写 bundle。启动后第一轮导航可能与工具启动/编译重叠，实际控制台需另行审计，SDK exception 为空并不能排除渲染层错误。每次复跑写入新的 `results/wechat-render-runs/<run>/`，不改动 `results/wechat-render/` 与 `results/wechat-render-first/` 这两份历史归档。

真实点击单独验证：每条命令都设置 `WECHAT_RENDER_RUN=<测量运行 id>` 和相同的 `WECHAT_RENDER_PORT`。先执行 `node benchmarks/wechat-ui-events.mjs prepare solid`，实际点模拟器第一张券，再用 `WECHAT_UI_RUN=<prepare 输出 id>` 执行 `verify true`；再次点击后用 `WECHAT_UI_RUN=<上一条 verify 输出 id>` 执行 `verify false`。切换框架时也传入上一步 id，让事件链继续累积；失效券使用 `prepare solid background` 和 `verify false`。这个辅助脚本不会调用 toggleSelect 或合成事件。完成约定的 10 个点击检查后执行 `WECHAT_RENDER_RUN=<测量 id> WECHAT_UI_RUN=<最后一个 verify id> npm run benchmark:render:summary`，核对保存的产物、截图与输入哈希并生成新摘要。省略 `WECHAT_UI_RUN` 时摘要明确记录未提供独立点击证据。报告不混合 Node 与微信数据，也不代表真机。

旧三组入口重连也必须设置 `WECHAT_CONNECT=1 WECHAT_SKIP_BUILD=1 WECHAT_PROJECT_PATH=<工程路径>`；`WECHAT_PORT` 可指定其他端口（默认 9421）。脚本只运行本地模拟器。

微信入口的启动顺序：先连 `--auto-port` 上已打开的自动化窗口，断言它跑的 `__benchmarkBuild` 就是本次封签的标识；端口空闲或跑的是别的工程时才调用 CLI `auto` 开窗，随后轮询到 AppService 真正响应。SDK `launch` 只对已观察的 `undefined.split` 版本比较错误回退到这条路径，其他失败原样抛出。复用能避免“Port is in use”，但也意味着**换了端口才会打开新工程**；改了被记入构建输入的文件后，旧工程会因输入哈希漂移被拒，必须换端口重建，而不是放宽校验。

`WECHAT_LIB_VERSION` 可指定构建时的基础库版本（默认 3.16.2）；如工具生成 `project.private.config.json`，其版本可能覆盖公共配置。`WECHAT_PROJECT` 只控制 `benchmark:build` 的旧三组工程输出；测量默认使用各自运行的工程，重连通过 `WECHAT_PROJECT_PATH` 选择。实际微信测量会保存基础库环境；连接成功还必须通过页面数据及状态方法的预检。

`npm run benchmark:probe` 可运行没有框架及计时代理的最小原生控制项目，以区分自动化环境与 benchmark 代码的问题，结果写入新的 `results/wechat-probe-runs/<run>/`。已启动该控制项目时，`WECHAT_CONNECT=1 WECHAT_SKIP_BUILD=1 WECHAT_PROJECT_PATH=<工程路径> npm run benchmark:probe` 只重连 9440。

`npm run benchmark:startup:render` 比较 native / data / createList / bindList 四个独立工程。默认每组三次关闭后重新打开的应用会话，首个页面为 1000 行；每个会话再用 reLaunch 挂载 100/1000/5000 行的新页面。每次在 onReady 和首个原生 callback 都完成后查询所有真实 WXML 行，核对七字段、布局、模型与 JSON 补丁独立重放。安装同步返回、首次 callback、onReady、WXML 验证和 app.js 起点分别计时；开窗与编译耗时单列，不用于框架排名。应用计时不覆盖 app.js 之前的代码加载、原生进程启动或设备内存。

该入口拒绝 `WECHAT_CONNECT=1` / `WECHAT_SKIP_BUILD=1`。`WECHAT_STARTUP_PORT` 为端口范围起点（默认 9500），每个冷样本使用独立端口，默认三轮保留 12 个端口；`WECHAT_STARTUP_ROUNDS` 为 1-20（默认 3）。每个冷样本只启动一次，失败立即终止并保留窗口现场、原因和端口；成功样本保留有效实例身份，正常结束时只关闭本次工程；CLI 关闭返回成功不表示旧端口立即释放。使用持续运行的终端会话，避免会话退出时中断测量（一次性 shell 里后台启动的运行会随会话被杀，只留下 `running` 的半截目录）。结果写入 `results/wechat-startup-runs/<run>/`，成功后去掉重复的 progress.json，失败或中断则保留。已完成的正式运行里 12 个冷样本用了 16 次尝试：9 个样本由 SDK `launch` 打开、3 个走 CLI `auto` + `automator.connect` 回退，说明缺失 `SDKVersion` 的版本比较失败并非每次必然出现。四张冷启动截图取自同一 1000 行夹具与同一模板，因此互为字节相同文件，不能当作四次不同渲染的证据。

## 运行目录与归档保护

列布局局部化入口 `npm run benchmark:columns:layout` 在 `.generated/wechat-column-layout/<run>/project` 构建七组原生页面，结果保存到 `results/wechat-column-layout-runs/<run>/`，默认端口 9510（`WECHAT_COLUMN_LAYOUT_PORT` 可改）。平铺组比较行内热字段、动态下标与命名模板；标量分列组比较动态下标与命名模板；对象分列组比较遍历元数据/遍历热字段对象（两者都保持 `wx:key=id`）。每个数据形状组内 JSON 补丁逐字节一致，范围/隐藏补丁全组一致。100/1000/5000 行、九步、一轮预热与三轮正式样本；各组另在 100 行验证移动、移动后写入、删除、追加、清空，不混入性能汇总。每步检查独立模型、业务视图、真实 WXML 行与 HIGH/LOW 节点、精确补丁 key、独立重放、callback 与计时分段。原生 `__webviewId__` 从业务重放/保留字节中排除，完整宿主 JSON 字节单独报告。全部显式使用 `Date.now`（毫秒分辨率），避开已观察到相邻读取回退的 SDK performance 时钟；不钳制负值。失败保留原始 pendingSample；命名模板不是自定义组件，不推导组件隔离、设备、自动阈值或公开 API。

[七组正式运行](results/wechat-column-layout-runs/2026-10-13T21-34-27-530Z-1d5c3430/README.md) 通过 567 个正式步骤、791 次核对，76 项输入/27 个产物/7 张截图校验，SDK exception 0。5000 行平铺同一数据和 25 B 补丁，行内字段/动态下标为 79/1934 ms；标量分列同一 24 B 补丁，动态下标/命名模板为 1963/728 ms。表达式组织是本轮隔离出的成本贡献因素，不证明内部算法；命名模板仍慢于平铺，自定义组件与框架集成是下一项实验。四次失败均保留，详见 [工作清单](../.agents/docs/work-plan.md#6-通用模式与后续优化进行中)。

自定义组件入口 `npm run benchmark:columns:component` 在 `.generated/wechat-column-component/<run>/project` 构建封签工程，结果写入 `results/wechat-column-component-runs/<run>/`，默认端口 9515（`WECHAT_COLUMN_COMPONENT_PORT` 可改）。两组页面级基线与十一组逐行组件比较整行对象、热字段对象、标量属性、Solid effect + 内部 bridge、30 行窗口、同 payload 原生同步/微任务首写、Vue Mini、Solid 同步首写实验，以及公开 `defineComponent` 的 data / 单行 bindList 两种用法；100/1000/5000 行、九步、一轮预热与三轮正式样本，预热在每个规模另验五个结构步骤。组件用自身选择器查询真实行及 HIGH/LOW 节点，实例数必须等于实际渲染行数，页面与组件 callback 均收敛后才接受快照。非窗口页面隐藏后保留属性数组而卸载实例，窗口页面同时清空属性。组件页面额外发布 componentRows，仅移除此通道后的同形状补丁与页面基线逐字节比较，完整页面补丁不是同字节控制。加 `--public-components` 只跑同 payload 原生、Vue Mini、公开 data、公开单行 bindList 四组，仍覆盖全部三个规模与相同验收。加 `--public-runtime` 仅测原生、公开 data、公开单行 bindList 三组；它用于独立验收公开运行时，不覆盖被排除的旧实验或 Vue 对照，不能据此关闭它们的失败。公开首帧只在当前组件提交，没有全局 flush；行组件内的单行列表不等于内部多行结构验收。历史公开三组 100/1000 行的 [162 步汇总恢复](results/wechat-component-recovery-runs/2026-10-14T04-17-59-731Z-ef8f7183/README.md) 保持原口径与来源，不升级为新矩阵成功。事件分发、物理输入与设备另行验收。

组件 runner 可显式追加 `--release-debug-records`：每个空页面在挂载前暂停 DOM inspector 观察，每次见证通过后在计时外丢弃 Chromium 控制台记录，并仅清除与全部 inspector 根断开的调试索引。查询仍可能登记当前节点，故同时验证连接映射保持完整；离页前恢复原观察状态。默认不启用，无强制 GC，不改业务行、SDK 分配器或验收门槛；它是改变模拟器调试环境的控制选项，比较双方必须使用相同设置，不能冒充 SDK/生产修复。实际运行、先前失败与验证边界见 [当前报告](results/high-priority-followup.md#控制台保留与显式基准环境控制)。

新的 `--glass-easel` 通过独立新构建同时声明工程和页面配置，并逐页核对逻辑端、视图端的实际引擎；它不保证逻辑观察处于开启状态。追加 `--disable-logical-observation` 才会显式关闭逻辑端 DOM/Exparser 共享树观察，保留 adapter 开关、控制台和调试索引，原业务九步、结构校验、预热和三轮均不变。此选项与 `--release-debug-records` 互斥，只支持新的显式 glass-easel 构建，不接受 resume/engine-probe。控制在空视图记录原状态，绑定进程、上下文和页面/树对象；每个规模前及离页前校验，全部任务返回后才恢复。失败只归档待恢复状态，保留现场，不自动恢复或重启。这是模拟器测量环境控制，不能当作默认 SDK、生产框架或真机修复。完整十三组的标准预算复现命令如下（服务端口须已开启，端口应可用）：

```sh
env -u WECHAT_SKIP_BUILD -u WECHAT_CONNECT \
  WECHAT_COLUMN_COMPONENT_PORT=9539 \
  WECHAT_COLUMN_COMPONENT_SETTLE_MS=45000 \
  WECHAT_COLUMN_COMPONENT_STEP_MS=300000 \
  WECHAT_COLUMN_COMPONENT_ATTEMPTS=1 \
  node benchmarks/run-wechat-column-component.mjs --glass-easel --disable-logical-observation
```

本控制下测量、快照和组件模型任务均先归档原始结果再释放目标结果；归档位于页内测量时钟之外，宿主总运行时间不可当作 callback 时间。完整验收先执行 `node benchmarks/audit-component-engine-matrix.mjs <results.json> <运行日志>`，再用其 `audit.json` 执行 `node benchmarks/audit-logical-observation-matrix.mjs <results.json> <矩阵 audit.json>`，独立重放全部原始业务结果并核对控制恢复。实际运行状态和限制见 [当前报告](results/high-priority-followup.md#平铺顺序对照与窗口上限)。

组件内部多行列表另用 `node benchmarks/verify-wechat-component-lists.mjs --previous-project=<已打开工程绝对路径> --previous-build=<该工程构建标识>`；默认复用 9515，先核对旧身份，成功后恢复旧工程并再核对。每次生成独立封签工程。公开 createList 与 bindList 同时绑定一个 bridge，在 100/1000/5000 行核对合并提交、叶更新、条件、重排/删增清空、卸载及旧引用停止提交。[48 项成功报告](results/wechat-component-lists-runs/2026-10-14T12-05-08-612Z-c6788efd/README.md) 覆盖两套完整列表交替显示各自 5000 行；双表同时显示共 10000 行的 [失败与原生控制](results/wechat-component-boundary-runs/2026-10-14T12-11-31-904Z-ebe4843e/README.md) 单独保留，不能称该边界已修复。

组件等待有两道独立预算：`WECHAT_COLUMN_COMPONENT_STEP_MS` 控制宿主 RPC（默认 300000 ms，至少 60000 ms），`WECHAT_COLUMN_COMPONENT_SETTLE_MS` 控制页面内组件确认栅栏（默认 45000 ms，至少该默认值）。后者写入封签后的页面产物，正式结果与探针都报告两个值；延长 RPC 不会延长页面内栅栏，也不会放宽节点、模型或 callback 核对。测量/快照通过只运行一次的 AppService job 与短轮询返回；工具自身单次 RPC 超时只恢复同一个 job 的读取，原页内时钟与总预算不变，transportRecoveries 单列。`--resume-run=<失败运行 id>` 只接受明确列出的宿主 verifier 改动，其他应用输入和封签产物须逐项匹配，不开窗、不重建、不改旧报告。组件入口只启动一次（`WECHAT_COLUMN_COMPONENT_ATTEMPTS` 仅接受 1），失败保留窗口与原始证据，不自动换端口重试。共享启动层遇到 SDK 版本字段缺失，只等待原端口连接和构建身份，不再次执行 `auto`；构建不符立即失败。启动等待不算测量样本。

[本轮大规模验收](results/component-followup.md) 已完成公开 data/lists 与原生三臂的 243 个正式步骤、369 次核对，以及内部多行 lists 的 48 项验收。完整旧矩阵与含 Vue 四组仍分别在 5000 行 install/move 超时；三臂成功不关闭这些失败。

当前公开组件已采用原生同页提交分组，[修复报告](results/component-install-fix.md) 统一列出原生调用定位、同构建开关因果对照及最新无插桩正式复测；上方 2050 ms 属于旧工具历史，不代表当前源码。1000 行 install 是同页从 100 行替换并扩容，同时更新旧行元数据，不是纯追加或冷启动。

组件诊断均另存运行，不覆盖正式数据：`node benchmarks/probe-component-mixed-updates.mjs` 比较仅更新/仅追加/混合/分阶段，默认三轮；`node benchmarks/build-wechat-component-timing.mjs` 接受 `WECHAT_TIMING_BASE=<已封签工程>`，只在另建工程的 app.js 安装 native 方法计时；`node benchmarks/probe-component-grouping.mjs` 在该计时工程交替开关 100 个旧宿主的能力，再还原。两个测量探针要求 `WECHAT_CONNECT=1 WECHAT_SKIP_BUILD=1 WECHAT_PROJECT_PATH=<匹配封签工程> WECHAT_COLUMN_COMPONENT_PORT=<已有端口>`；它们校验构建身份、完整数据/真实节点/分支/重放/callback 与最终输入、在线和归档哈希。不能在编译失败后借诊断工程或端口重试。SDK 方法可能有 accessor 副作用，group 探针用 descriptor 遮蔽并校验 setData 身份；失败细节见 [gotchas](../.agents/docs/gotchas.md)。

编译只读包探针 `node benchmarks/probe-wechat-compiler-artifact.mjs [app.asar]` 运行实际过滤器、formatter、backend raw 方法、facade 与 main 配置合并，依赖服务用桩，安装包哈希前后核对。它复现给定非法输入，不能证明原启动为何收到该输入；最新 16 项边界与剩余调查见 [PCR 当前定位](../.agents/docs/evidence-status.md#组件首写与编译错误的当前定位)。

节点身份诊断入口 `node benchmarks/probe-wechat-column-component-witness.mjs` 写入独立的 `results/wechat-column-component-probe-runs/<run>/witness-probe.json`。它重放完整更新/结构序列，记录实例、节点、缺失与重复身份及隐藏状态，输入和产物封签；只作排障，不作性能结果。此前缺失节点在完整步骤探针中未复现，不能把修复顶层 `wx:key` 当作已证明的根因。

列模板成本排障入口 `npm run benchmark:columns:cost` 在 `.generated/wechat-column-cost/<run>/project` 构建六组封签页面，结果写入 `results/wechat-column-cost-runs/<run>/`，默认端口 9508（`WECHAT_COLUMN_COST_PORT` 可改）。公开逐行与列 sparse 各有原生 `setData` 的同模板、同补丁控制；原生两种布局另有仅删除 HIGH/LOW 条件节点的 plain 组。100/1000/5000 行 × 安装/可见单项/范围/隐藏/隐藏单项/隐藏范围/恢复显示七步，一轮预热、三轮正式样本，组顺序轮转。隐藏时全量数组仍保留但行节点撤下；逐步核对独立业务模型、page.data、每行真实 WXML dataset/32px 高度、分支、callback 栅栏、补丁 key 和 JSON 独立重放；汇总前逐值验证同布局的补丁完全相同，范围补丁在全组完全相同。另报 action 到 setData、setData 同步返回、setData 到 callback，原生分段包含共享见证 wrapper。它用于隔离框架调度与原生模板路径，未分别插桩微信内部 diff 和跨线程传输；不作为设备排名或自动阈值。失败运行保留，成功运行删除重复进度快照，旧测量不改写。

列模型对照入口 `npm run benchmark:columns` 在 `results/column-list-runs/<run>/` 保存五组 × 30 场景 × 15 样本的 Node 更新与安装、实际 bundle 和前后哈希；每样本验证业务视图与实际 JSON 补丁独立重放。`npm run benchmark:resources` 现另加 column-list 模式，在三进程显式 GC 下观察安装、heapUsed 和 30 次挂卸，所有列模型句柄也用 WeakRef 校验回收。列表示改变数据契约，原型没有公开响应式行 store/accessor；不作为等功能冷启动、微信渲染或设备内存排名。连续结构操作与卸载回归在 `tests/column-comparison.test.mjs`，补丁校验器回归在 `tests/column-view.test.mjs`；通过 `benchmark:projection:verify` 两种条件运行。旧运行保持各自输入，源码变化后另建结果。

列模型微信入口 `npm run benchmark:columns:render` 在 `.generated/wechat-columns/<run>/project` 构建独立工程，保存到 `results/wechat-columns-runs/<run>/`，默认自动化端口 9444（`WECHAT_COLUMNS_PORT` 可改）。公开逐行/列 sparse/columns/whole 四组、100/1000 行、20 场景、一轮预热和三轮正式样本；逐样本校验初始/最终业务模型、每行 WXML dataset/布局、callback、补丁形状与独立重放，保留封签产物及截图。页面 reset 安装和更新计时都排除 SDK 参数的跨 realm JSON 还原，安装指已加载页面内重置，不是完整应用冷启动。模板用 `listDataAmount[rowIndex]` 读列；本入口的模板没有条件或点击绑定，条件与事件另由 `benchmark:columns:ui` 验收。首次成功运行 [2026-10-13T18-58-17-753Z-7335225f](results/wechat-columns-runs/2026-10-13T18-58-17-753Z-7335225f/README.md) 的 1000 行整列更新比公开逐行少发字节，却有更高 callback 中位数，不能按 Node 排名宣称渲染收益；该慢耗时的来源已由 `benchmark:columns:cost` 定位到模板侧，见下条。报告末段“条件”一词已在生成器更正，历史报告不改。重连须给 `WECHAT_CONNECT=1 WECHAT_SKIP_BUILD=1 WECHAT_PROJECT_PATH=<封签工程>`；输入漂移必须新建工程，成功清理进度快照，失败保留。

窗口 Node 入口 `npm run benchmark:window` 保存到 `results/window-list-runs/<run>/`：四组（公开逐行/公开整表/列 sparse/30 行窗口）× 100/1000/5000 行 × 15 步 × 15 样本，每组三个独立进程，三轮预热。包含安装、窗口内外更新、相邻/跳末尾/十次同步切窗、隐藏/恢复、结构变化与按 key 写入；计时包含重建订阅，另报同步与 callback 时长，不提交时 callback 为 `null`。逐步核对独立模型、mock host 与实际 JSON 补丁重放，并测首屏 JSON 行数/常驻字节、显式 GC 后堆、30 次挂卸和宿主/控制句柄 WeakRef。[首轮成功运行](results/window-list-runs/2026-10-13T19-45-51-776Z-3408fa72/README.md) 的 2700 个正式步骤通过：5000 行窗口首屏 30 行/3267 B、安装 2.799 ms、挂载 heapUsed +1892648 B。窗口组仍保存全部业务数据；JSON 行数不是 WXML 节点，事件 key 写入不是点击，Node 堆不是设备内存。微信窗口化另项验收，入口见下段。

窗口微信入口 `npm run benchmark:window:render` 在 `.generated/wechat-window/<run>/project` 构建封签工程，结果写入 `results/wechat-window-runs/<run>/`，默认起始端口 9496（`WECHAT_WINDOW_PORT` 可改）。启动只尝试一次（`WECHAT_WINDOW_ATTEMPTS` 仅接受 1），失败保留本次窗口和尝试记录，不自动换端口；重连同样不关闭窗口。启动等待不进入性能计时。四组 × 100/1000/5000 行 × 17 步 × 3 正式样本，加一轮预热共 816 次业务模型、范围、真实 WXML dataset/32px 高度、HIGH/LOW 分支、占位高度、订阅数、callback 栅栏和实际补丁重放核对。包含安装、窗口内外更新、显式相邻/跳末尾/十次同步切窗、隐藏/恢复、结构与 key 更新，以及 `wx.pageScrollTo` 驱动并捕获真实 `onPageScroll` 的两个原生滚动场景。程序驱动滚动不是物理触控，key 更新不是点击；固定高度与 30 行窗口是显式业务策略，安装在已加载页面，不是完整应用冷启动。常驻字节取整个原生 page.data，含工具注入的 __webviewId__，报告中位数/min-max并保留原样本；模型、补丁字节和节点数仍严格断言。

[9507 正式成功运行](results/wechat-window-runs/2026-10-13T20-33-16-471Z-d8d6854b/README.md) 完成 612 个正式步骤与 816 次行为核对，SDK exception 0，输入与在线/归档产物前后哈希一致，保留 18 个产物与 16 张截图。5000 行窗口安装 callback 中位数 18 ms / 3273 B，真实节点与绑定均为 30 行；窗口外和隐藏更新 0 提交。此前 9504 完整采样〔已清理〕 在汇总字节断言失败，未执行最终哈希校验；[9505](results/wechat-window-runs/2026-10-13T20-23-47-479Z-6e639c48/run.json) 与 [9506](results/wechat-window-runs/2026-10-13T20-25-48-082Z-428b1caa/run.json) 启动超时，均原样保留失败。一次成功不能证明稳定启动。重连须用 `WECHAT_CONNECT=1 WECHAT_SKIP_BUILD=1 WECHAT_PROJECT_PATH=<封签工程>`，输入变动必须重建。启动诊断命令 `node benchmarks/run-wechat-window-startup-probe.mjs` 只查原生首页与选定页面，`WINDOW_PROBE_ARMS=native-only` 或逗号分隔组名、`WINDOW_PROBE_MINIMAL=1`、`WINDOW_PROBE_SETTINGS_ONLY=1`、`WECHAT_WINDOW_PROBE_PORT` 可配置；结果另写 `wechat-window-startup-probe-runs`，不算性能证据。少量配置缩减后通过不能证明唯一启动根因，详见 [已发生的坑](../.agents/docs/gotchas.md)。

通用绑定编码对照曾由 `npm run benchmark:encoding` 提供（2026-11-11 删除：入口要求除 `src/runtime.ts` 外的被测源码与来源提交哈希一致，源码演进后按其自身守卫不可再运行；语义契约仍由 `tests/encoding.test.mjs` 固定）。它在 `results/encoding-runs/<run>/` 比较相同 harness 下的 eager 与 deferred 运行时：eager 来自 `601ac8b` 父提交的封存源码，夹具哈希和其余被测输入须匹配来源；两组均使用当前固定依赖构建，实际执行并保存归档 bundle。覆盖标量、1000/5000 行、嵌套长字段、背压与 steady，每组每场景三个独立进程各五次正式采样、三轮预热；计时内计数指纹编码，逐样本核对所有写入仍被追踪、单请求在途、最终视图与实际补丁独立重放，跨组读取/提交/字节相同。[正式运行](results/encoding-runs/2026-10-13T20-41-05-247Z-639d492d/README.md) 的 180 个样本通过；5000 行背压 20 次写入编码 20 → 2 次，总耗时 246.58 → 212.24 ms。严格快照仍存在，计数器与 V8/调度噪声未隔离；本测量不覆盖 WXML、设备或列表专用路径。

列模板条件与点击入口 `npm run benchmark:columns:ui` 在 `.generated/wechat-columns-ui/<run>/project` 构建带 `bindtap` 与 `amount >= 20` 分支的独立工程，保存到 `results/wechat-column-ui-runs/<run>/`，默认自动化端口 9495（`WECHAT_COLUMN_UI_PORT` 可改）。四组（公开逐行 / 列 sparse / columns / whole）× 100/1000 行 × 8 场景，逐次校验业务模型、每一行的真实 WXML dataset 与布局、两种条件节点的数量/dataset/尺寸、callback 与在途峰值、补丁 key 形状，并把实际补丁独立重放到独立初始视图。`--conditions-only` 不做任何鼠标输入，非交互环境可跑，报告明确写 `scope: conditions-only` 与 clicks 为 0——条件通过不等于点击通过。完整模式要求**交互终端**：出现 `REAL_CLICK {...}` 后由人在模拟器点击目标行，再输入该 key 确认，四组共 12 次（move / remove / append）；非 TTY 会在入口直接拒绝，把命令交给会吞掉 TTY 的包装器时必须用 `rtk proxy`。[条件矩阵运行 2026-10-13T19-25-33-018Z-fad0c3d7](results/wechat-column-ui-runs/2026-10-13T19-25-33-018Z-fad0c3d7/README.md) 完成 64 次核对；[真实点击中断运行 2026-10-13T19-23-02-405Z-244607c0](results/wechat-column-ui-runs/2026-10-13T19-23-02-405Z-244607c0/run.json) 与被入口拒绝的[非 TTY 运行](results/wechat-column-ui-runs/2026-10-13T19-22-54-446Z-d34430c5/run.json) 原样保留。真实点击依赖 macOS 图形通道，登录会话锁定时所有窗口查询都返回 `cgWindowNotFound`，须等解锁后重跑，不接受 SDK `tap()` 或合成事件替代。

复跑型入口一律写入 `benchmarks/results/<kind>-runs/<run>/`，不再覆盖 `results/` 下的历史报告。已转换的入口：`run-node.mjs`、`run-stress.mjs`、`profile-node.mjs`、`compare-node.mjs`、`compare-scaling.mjs`、`run-projection.mjs`、`run-density.mjs`、`run-list.mjs`、`run-batch-list.mjs`、`run-resources.mjs`、`run-size.mjs`、`run-wechat.mjs`、`run-wechat-render.mjs`、`run-wechat-list.mjs`、`run-wechat-density.mjs`、`run-wechat-column-ui.mjs`、`run-wechat-startup.mjs`、`probe-wechat.mjs`、`wechat-ui-events.mjs`、`summarize-wechat-render.mjs`。

- **运行 id 不复用。** `benchmarks/shared/evidence.mjs` 的 `runPaths()` 生成 `<ISO 时间戳>-<8 位随机>`；`reserveRun()` 用不带 `recursive` 的 `mkdir` 建立运行目录，目录已存在就直接抛错。半截的运行目录也是证据，绝不复用。
- **`run.json` 生命周期。** `reserveRun()` 先写 `{runId, startedAt, state:'running'}`；未捕获异常与正常提前退出会把状态改成 `failed`，附可获取的堆栈与退出码；`SIGINT` / `SIGTERM` / `SIGHUP` 中断时记录 `failed`、信号、原因和结束时间，并保留原信号终止行为；`completeRun()` 写 `complete`，`failRun()` 写 `failed`，收尾时释放信号监听。同一个运行不能结束两次。结果与报告文件用 `{flag:'wx'}` 写入，截图只写本次运行目录。`SIGKILL` 或断电无法执行收尾代码，仍可能留下 `running`，这种半截目录不复用，也不视为有效测量；旧半截运行不回填状态。
- **输入与产物前后验证。** 每个入口在测量前后各算一次 `hashFiles()` / `verifyHashes()`，覆盖被测源码、adapter、构建脚本、锁文件与实际 bundle。测量期间任何一项变化都会抛错。
- **严格的对照门槛。** `benchmarks/shared/comparison.mjs` 的 `validateComparison()` 要求两份报告环境、版本、测量方法、哈希覆盖面与场景集合一致，`src/runtime.ts` 必须真的不同，其余文件必须完全相同；`compare-node.mjs` 用它比较两份显式给出的报告，并在报告里写明这是已记录的测量，不是当前工作树的验证。
- **旧报告不改写。** 新运行只写自己的目录；旧数值与旧哈希保持原样。归档对照的原始 JSON 已于 2026-10-20 清理，逐键漂移记账（`baselines` / `archivedBaselines()`）随之在 2026-11-11 删除，`hashDrift()` 仍用于有记录输入的核对。
- **微信工程封签。** `benchmarks/shared/wechat-evidence.mjs` 先校验构建输入哈希，再往 `miniprogram/app.js` 写一个随机的 `__benchmarkBuild` 标识，并把输入与产物哈希记进工程根目录的 `benchmark-build.json`。连接后 `verifyWeChatBuild()` 断言在跑的 AppService 携带同一个标识；产物快照复制进本次运行目录，构建目录被清掉也不影响后续校验。
- **后续步骤另开运行。** `openRun()` 只按运行 id 或显式路径读取已有运行，从不创建或修改；真实点击与汇总各自新开 `wechat-ui` / `wechat-render-summary` 运行，并记录它们引用的测量运行 id。
- **入口回归。** `npm run benchmark:evidence` 跑 `benchmarks/tests/evidence.test.mjs`：运行 id 不可复用、崩溃/半截/完成三种元数据、三个真实进程信号的失败记录（同进程两个未完成运行均收尾，已完成运行保持字节不变）、严格比较的拒绝面、产物快照独立性与错误构建拒绝、五个微信入口失败时不碰归档、重复成功运行彼此隔离（包含密度矩阵）、成功的密度运行只留 `results.json` 不留中途快照、汇总记录源码漂移并拒绝被改动的快照、UI prepare/verify 链。微信控制流测试用 `benchmarks/tests/fixtures/automator.mjs` 这个协议夹具驱动，夹具数据永不归档。
- **现状核对。** `npm run benchmark:audit` 只读历史报告与各次复跑，保存 `results/evidence-audit-runs/<run>/`：列出输入覆盖、逐键漂移、产物/截图可用性、比较引用及未完成运行。没有哈希的旧文件保留“未知”，不把哈希核对当性能复测。结论与覆盖面见 [性能证据现状](../.agents/docs/evidence-status.md)。

## 结果与范围

- [微信首屏与应用 JS 启动](results/wechat-startup-runs/2026-10-13T17-42-33-080Z-6f0df034/README.md)：native / data / createList / bindList 四组各三次关闭后重开的应用会话，首个页面 1000 行，再在同一应用内 reLaunch 挂载 100/1000/5000 行；12 个应用实例、48 次页面挂载、85 200 个真实 WXML 节点断言、0 个 SDK exception。冷启动 1000 行的 WXML 验证中位数 246/244/259/253 ms，范围 207–294 ms 大幅重叠，本次不构成组间排名；`app.js` 到 onReady 中位数 97/147/167/163 ms。控制器开窗到取回结果 8406–9731 ms 中位数，含编译、连接与 RPC，不用于框架排名。应用计时不覆盖 `app.js` 之前的代码加载、原生进程启动、完整设备冷启动或设备内存。[四组冒烟运行](results/wechat-startup-runs/2026-10-13T17-29-52-320Z-af0d939f/README.md) 与各次失败、被中断的运行保留原样。`npm run benchmark:startup:render` 写新的 `results/wechat-startup-runs/<run>/`。
- [当前 API 生产包体积](results/size-runs/2026-10-17T08-55-59-690Z-13037441/README.md)：基础 Solid/Vue Mini gzip 20551/9856 B，Solid 列表入口 22063 B，全量入口 22317/11265 B。此前[2026-10-13结果](results/size-runs/2026-10-13T16-14-53-465Z-89104213/README.md)保留其输入范围，期间其他源码变化使其不能作为本次依赖拆分的净收益。五组使用相同构建选项，保留入口、CJS、gzip、metafile 和源码/实际依赖哈希；二次构建一致、解压一致，VM 验证更新与卸载。全量功能集合不同，保留导出的体积也不是业务 tree shaking、上传包、首屏或 TSX 产物。`npm run benchmark:size` 写新的 `results/size-runs/<run>/`。
- [独立批量入口 Node 对照](results/batch-list-runs/2026-10-13T15-32-23-872Z-6233b301/README.md)：在行投影与路径构造之前，通过显式写入元数据选择 sparse / whole；仅接收标量展示字段，不导出为公开 API。4 组 × 12 场景 × 15 样本，每次独立重放实际 JSON 补丁。原型 sparse 在本次所有测试点的中位数低于原型 whole，自动切换阈值尚未校准。`npm run benchmark:batch` 写新的 `results/batch-list-runs/<run>/`，保留实际 bundle、测试与源码哈希；21 项行为回归纳入 `benchmark:projection:verify`。
- [初始化与资源释放的 Node 证据](results/resources-runs/2026-10-13T15-47-51-486Z-20343f3e/README.md)：`data`、`createList`、`bindList` 三种绑定在 100/1000/5000 行下的安装耗时、callback 完成时间、初始补丁字节、挂载后与释放后的 V8 堆增量，以及连续 30 次挂卸后的堆与 WeakRef 回收。每格 15 样本、3 个进程、显式 GC。结论：挂卸后堆增量不再随轮次增长，30 次 cleanup 各一次、宿主全部可回收；`createList` 的挂载堆增量明显高于通用 `data`，因为它持有行 store 副本。`npm run benchmark:resources` 写新的 `results/resources-runs/<run>/`。行为侧由 `tests/resources.test.mjs` 固定，两种构建条件各 2 项。
- [微信密度与字段大小样本](results/wechat-density-runs/2026-10-13T16-52-30-231Z-a36a8998/README.md)（第 4 项；[首轮 16-23-53](results/wechat-density-runs/2026-10-13T16-23-53-295Z-59937d20/README.md) 保留）：四个页面共用七字段平铺 WXML，无子组件与窗口化。表长 100/1000 × 变化行 1/10%/50%/100% × city 追加 0/128 汉字，每轮 192 个正式样本、256 次模型/全部 WXML 行/callback/实际补丁重放校验、8 张截图。1000 行短字段改全部，公开逐行/整表中位数本轮 45/41 ms；静态字段每行加 384 B 后 118/118 ms。两轮的公开入口排序不一致，不能设通用密度阈值；原型 sparse 在 1000 行场景两轮都低于 whole。`npm run benchmark:density:render` 写新运行；端口由 `WECHAT_DENSITY_PORT` 指定，默认 9443，被占用时需显式换端口重建封签工程。工程有原生首页，SDK 版本比较的 `undefined.split` 错误只触发原端口 connect 等待，不再次开窗，其他错误保持失败；启动方式与端口记进结果的 `launch` 字段，初始化/导航不在更新计时内。旧失败运行全部保留。
- [Node 实测表](results/node.md)：每项 15 个样本，3 个独立进程，各预热 3 轮、测量 5 轮；进程及场景顺序轮转，中位数及 p10/p90 全部保留。最终数据严格校验在计时之外。复跑 `npm run benchmark:node` 写入新的 `results/node-runs/<run>/` 与 `results/backpressure-runs/<run>/`，不改写本表。
- Node 原始结果〔已清理〕：记录环境、精确版本、源码/锁文件哈希、各次时间、setData 次数及 UTF-8 字节。
- [优化前后对比](results/optimization.md)：优化前的基线原始数据与运行时源码已随 2026-10-20 清理删除，入口不再有默认输入。比较两份报告时显式运行 `node benchmarks/compare-node.mjs <before.json> <after.json>`，写入新的 `results/optimization-runs/<run>/`；环境、依赖、工作负载、adapter、构建与计时规则及调用数/字节都必须可比，不能为通过门槛而放宽检查。`BENCH_RESULTS_DIR` 可指定 Node 报告父目录（相对 `benchmarks/`），其下仍新建运行 id；其他机器需要先建立该机器的基线。
- 背压验证〔已清理〕：100 条券上连续 20 次单项修改，分别排空响应式队列但扣住原生回调，最后释放并验证最终状态。只比较调用数、数据量及在途数，人为回调延迟不作速度排名。
- [成本分段诊断](results/costs.md)：独立的控制组/插桩组，定位 `deep`、严格快照、相等性 JSON 与模拟传输成本。每模式 3 个进程 × 5 次采样，源码未修改；不替代排名。下一轮实施建议见 [性能模型](../docs/performance-model.md)。复跑 `npm run benchmark:profile` 写入新的 `results/costs-runs/<run>/`。
- [扩展三方对比](results/scaling.md)：单项修改扩展到 100/1000/5000 条，同一 Node 计时口径比较 Native、Vue Mini、Solid Mini，并单列预先知道位置的 Native 路径补丁。每项 15 个样本，420 个采样通过最终状态和独立 view 补丁重放校验；原始样本、分位数和哈希见 scaling.json〔已清理〕。该脚本只构建独立的 Node 产物，不写微信项目配置或覆盖原有排名。复跑 `npm run benchmark:scaling` 写入新的 `results/scaling-runs/<run>/`：它只断言“本次测量期间输入与产物未变”；归档对照 `results/node.json` 已清理，2026-11-11 起不再记录对它的漂移。
- [行投影与数值列实验](results/projection.md)：九组对比，885 个 Node 采样；固定列表的行投影使用相同的七字段校验，比较整页 store 与独立行 store，并增加 Solid/Native 数值列和 Native 路径合并基线。构建前后源码与产物哈希核验；每样本校验最终 host 和实际补丁独立重放。数值列改变视图数据契约，后续已补齐微信模板；实验不支持结构更新、不导出为公开运行时。`benchmark:projection:verify` 同时跑投影、生命周期与归档保护测试，两种条件各一遍。本轮两个 adapter 生命周期源码哈希不同于旧 Node 归档，保留旧数据，不覆盖为新哈希结果。复跑不再改写本报告：`npm run benchmark:projection` 只断言“本次测量期间输入与产物未变”（归档对照已清理，2026-11-11 起不再记录 `baselines` 漂移），结果写入新的 `results/projection-runs/<run>/`。职责边界见 [性能边界与框架设计](../docs/performance-frontier.md)。
- [列表密集更新交叉点](results/density.md)：公开列表 API 三种提交策略（逐行 `createList.update()`、`createList.replace()`、`bindList` 整表回退）在 100/1000/5000 条 × 1/10%/50%/100% 密度下的中位数、字节与 `setData` 次数，每格 15 样本、3 个独立进程，逐样本重放实际补丁校验独立视图。结论：交叉点落在约 10% 与 50% 之间；`replace()` 在稳定 key 下与逐行更新发出同一稀疏补丁、只多付成本；只有 `bindList` 行身份变化会发整表补丁，字节代价随表长线性增长。该报告结论段曾手写数值，已附勘误；复跑 `npm run benchmark:density` 写入新的 `results/density-runs/<run>/`，不覆盖归档。未测微信渲染与真机。
- [公开列表 API 对比](results/public-list.md)：与三方对比相同的场景、采样和哈希口径，单独测量公开的 `createList` / `bindList`（声明 key 与展示字段，框架维护行订阅与字段路径补丁），并保留 Native 路径合并参照。100/1000/5000 条改单项的中位数为 0.049/0.095/0.149 ms、每次 24–25 B；1000 条改全部、追加、删除、清空仍整表回退，初始化订阅成本单列。全部为 Node 逻辑层与模拟 callback，未覆盖微信渲染、真机和内存。复跑 `npm run benchmark:list` 写入新的 `results/public-list-runs/<run>/`，不改写本报告（含下面的哈希漂移说明）。
- [声明列表微信模拟器验证](results/wechat-list/README.md)：独立工程 `.generated/wechat-list`，只含 `native` 全量对照与 `solid-list` 两页，不改动归档的九组渲染证据。逐步对照业务模型并查询真实 WXML 节点（七字段、金额、选中、数量、分支、正宽高），另在 AppService 内逐字记录每次页面级 `setData` 的 key。1000 行改单项 17 (17–18) ms / 24 B 对 native 80 (67–132) ms / 106772 B；1000 行改全部 99 (85–108) ms / 25639 B 对 native 84 (67–88) ms。每格 3 个样本、单一模拟器，未测真机。`npm run benchmark:list:render` 复跑。
- [微信实际渲染](results/wechat-render/README.md)：九组、264 次模型/真实节点检查、75 次更新（每场景预热 1 次、采样 3 次，顺序轮转）、37 张自动截图和 10 次真实点击。金额、七字段、选中、数量、分支、布局正尺寸和原生 callback 分别校验；首轮与稳定工程复跑原始数据分别保留，控制台另行审计。数值列使用对应 amount property 模板，固定列表实验不当作完整框架排名。
- 微信入口的失败与半截运行留在自己的运行目录（`run.json` 为 `failed`，附堆栈），不再写 `results/wechat-attempt.json`。失败运行不能作为性能结果；`results/wechat-probe.json`、`results/wechat-attempt.json` 只是旧入口的历史文件。

Node 包含响应式调度、快照、真实 JSON stringify/parse 和模拟 setData 回调，不包含跨线程通信及 WXML 渲染。`tab` 仅测逻辑标记更新，组件局部选中只创建一个组件；无变化行包含通用 setImmediate 栅栏开销。Native 按上游发整个变化列表；路径补丁是另一基线，不混用。新增操作的固定数据生成和 concat 在计时内，初始 fixture、reset、校验在计时外。

旧三组模拟器入口使用同一页面和组件模板，记录全局 Page/Component 的 setData 完成，原计划 1 轮预热、5 轮采样，Page.* 预检未能通过，没有有效样本。新九组入口使用相同原始模板衍生节点校验 dataset，数值列另外适配 amount property。`callbackMilliseconds` 是业务 mutation 到最后被跟踪原生回调的时间；`barrierMilliseconds` 另包含两轮 timer/nextTick 静默检查。夹具安装和实际节点查询都在计时外，1 次预热、3 次采样、框架顺序轮转。结果不推导真机排名。

历史三方报告没有测静态文章启动、TSX 编译产物、初始化内存或真机；新增 Node 初始化/内存与当前 API 体积证据见本节的独立运行。旧代表性 API 包大小仅覆盖 Page、Component、signal/ref、memo/computed、store/reactive、ready 和 cleanup，不是框架全量 API。生产构建均使用相同 esbuild/minify/neutral/ES2020 配置。

## 当前实现的含义

定向诊断：构建后运行 `node benchmarks/probe-component-observers.mjs`，对照全局/属性子树监听的读取次数、提交、同引用更新和卸载，归档到 `results/component-observers-runs/`，不测原生耗时。`node benchmarks/probe-wechat-compiler-artifact.mjs [app.asar绝对路径]` 只读实际安装包，在隔离 VM 对照四种根路径输入并封签包哈希，归档到 `results/wechat-compiler-artifact-runs/`；不修改工具、不证明真实启动时缺根对象的来源。服务恢复及当前验收见 [PCR](../.agents/docs/evidence-status.md#组件首写与编译错误的当前定位)。

安装历史诊断：`WECHAT_CONNECT=1 WECHAT_SKIP_BUILD=1 WECHAT_PROJECT_PATH=已封签工程绝对路径 WECHAT_COLUMN_COMPONENT_PORT=已有端口 node benchmarks/probe-component-install-history.mjs`，只连接既有工具，不启动或重建。默认三组、三轮，比较新页面、先清空、已有 100 行再替换扩到 1000、完整 100 行操作后扩容；每一步均核对模型、真实 WXML/分支、补丁重放及 callback 栅栏，结束核对输入与在线/归档产物。可用逗号列表 `WECHAT_HISTORY_ARMS` / `WECHAT_HISTORY_CASES` 选择受控组；另有 `append-unchanged` 保留前 100 行数据的纯追加对照。结果写入 `results/component-install-history-runs/`，是诊断而非运行时优化前后对比。正式 runner 的 1000 行 install 会替换前 100 行元数据（fixture 种子含 count），不能写作冷启动或纯追加；全局 flush 组仅作实验，不可移入公开运行时。

Solid Mini 已改成每 binding 独立 effect，store 使用公开的 `deep()` 收集记录级依赖，统一桥接队列在 `onSettled` 合并提交；只改 `show2` 不再重读两份列表。JSON 数据检查、顶层 diff、单个在途请求和最终状态约定保留。归档 Node 对照中的 12 个列表操作中位数都低于同轮 Vue Mini，标记切换仍略慢；该结论属于那份历史测量，不能将本机逻辑层结果推广为所有应用或微信渲染排名。完整解释见 [docs/benchmark.md](../docs/benchmark.md)。
