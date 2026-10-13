# 后续工作与验收

AI 整理；用户在 2026-10-13 要求按优先级逐项推进，直到完成。状态以本文件及链接证据为准；没有人工 vouch。

| 顺序 | 工作 | 验收 | 状态 |
| --- | --- | --- | --- |
| 1 | 基准入口与归档保护 | 所有结果与截图按运行隔离；失败留下记录；源码与产物前后验证；严格比较保留可比性门槛 | 已完成，见下方证据 |
| 2 | 记录与报告现状 | 历史测量、当前复测和漂移分开；路由正确；不重写历史数值 | 已完成，见下方证据 |
| 3 | 密集更新批量入口 | 独立原型在逐行 effect 前选择策略；稀疏不退化；背压、反向更新、重试、结构与卸载测试 | 已完成独立原型，见下方证据；公开 API 与自动阈值未验收 |
| 4 | 微信密度验证 | 表长、密度与字段大小变化；真实 WXML、callback、字节和耗时验证；策略由证据决定 | 已取得模拟器样本与独立重放验证；自动阈值及真机另项验收 |
| 5 | 初始化、内存、资源释放 | 首屏与安装分别测量；重复挂卸与 GC 后内存；资源释放有行为证据 | Node 部分与微信首屏已完成，见下方证据；设备内存与真机未做 |
| 6 | 通用模式与后续优化 | 减少重复编码并验证语义；列投影、窗口化、包体积和 TSX 分项验证 | 重复编码与当前 API 包体积已验证；列投影已有行为、Node 性能与堆、WXML/callback、条件矩阵及成本原生对照及七组表达式/命名模板局部对照（表达式组织已隔离为贡献因素，内部算法未知），真实点击因会话锁定未验收；窗口化行为、Node 性能/堆/回收及微信 612 个正式步骤、816 次行为核对已通过；TSX、物理触控与真机待做 |

每项完成时补充提交及可复现命令。模拟器数据不推导真机结论；没有硬件或外部环境时明确记录阻塞，继续可独立完成的工作。第 5 项包含首次安装、真实 WXML 首屏、GC 后内存与挂卸行为（安装、首屏与 Node 内存已在模拟器/Node 取得证据，设备内存与真机仍需硬件）；第 6 项包含通用模式编码、列投影、窗口化、当前包体积与 TSX，各自验收，不能以一个实验通过代替全部完成。会话锁定之类的外部状态不冻结整条清单：条件矩阵已完成，真实点击作为独立门槛保留，同时推进窗口化性能与记录沉淀。

## 当前剩余工作的优先级

2026-10-14 核对；以下是 AI 建议的剩余执行顺序，不是人工已认可的新设计裁决。

| 优先级 | 待做 | 排序依据与验收 |
| --- | --- | --- |
| 高，条件已完成、点击受阻 | 列模板条件与真实点击的集成收尾 | 条件分支已取得 64 次模拟器核对（`--conditions-only`），事件 key 的断言已写进驱动与 VM 回归；剩余门槛是真实鼠标点击，[该运行](../../benchmarks/results/wechat-column-ui-runs/2026-10-13T19-23-02-405Z-244607c0/run.json) 因图形通道不可用被中断。**2026-10-14 定位根因：屏幕会话锁定（`CGSSessionScreenIsLocked`），所有应用查询都返回 `cgWindowNotFound`，与本项目代码无关；解锁前无法完成，也不允许用 SDK `tap()` 冒充真实输入。** |
| 已完成模拟器门槛 | 可见窗口与隐藏时延迟绑定的微信收尾 | [正式成功运行](../../benchmarks/results/wechat-window-runs/2026-10-13T20-33-16-471Z-d8d6854b/README.md) 在 9507 一次启动通过：612 个正式步骤、816 次行为核对，最终输入与在线/归档产物哈希校验通过，SDK exception 0。5000 行窗口安装 callback 18 ms / 3273 B，真实渲染与绑定均为 30 行；窗口外与隐藏更新 0 提交。此前完整采样后汇总失败与启动超时运行原样保留；一次成功不证明工具稳定启动。物理触控、动态行高与设备验收仍缺，完整业务模型随总行数增长。 |
| 高，需设备 | 真机首屏、内存与更新成本 | 现有 Node/V8 和开发者工具样本不覆盖设备 RSS、渲染内存或完整设备冷启动。取得设备后验证前两项与基线；在此之前继续独立实验，保留硬件验收缺口。 |
| 高，表达式对照已完成，继续组件实验 | 自定义组件边界与框架模板集成 | [七组局部对照](../../benchmarks/results/wechat-column-layout-runs/2026-10-13T21-34-27-530Z-1d5c3430/README.md) 567 个正式步骤、791 次核对通过。5000 行同一平铺数据与 25 B 补丁，仅将热字段改为动态下标表达式，callback 中位数从 79 ms 升到 1934 ms；标量分列用命名模板从 1963 ms 降到 728 ms，仍高于平铺。表达式组织已是独立贡献因素，微信内部算法仍未知。下一步验证自定义组件的安装/更新成本与框架集成，覆盖条件、结构、事件 key、共享 bridge 和卸载；命名模板不代替组件、物理输入或设备验收，不据此公开列表示或设自动阈值。 |
| 中，兼容性评估已落盘，集成未验收 | 批量入口的公开化评估 | [兼容性评估](batch-entry-assessment.md) 已逐项核对响应式读取、嵌套 JSON、首次提交、共享 bridge、生命周期、未知 key、类型与品牌；可复现检查已通过。当前原型不能直接替代或进入公开声明。候选实现路径尚无人工 API 裁决；选定后仍需类型、行为、同能力测量、文档与包体积验收。 |
| 中，证据稳定后 | 自动策略阈值 | 两轮微信样本已出现排序变化；先扩大实际 schema、字段大小、设备与样本覆盖。当前继续显式策略/成本注入，不凭任意密度百分比定阈值。 |
| 已完成 Node 测量 | 通用大对象长链路编码收益 | [同输入双臂运行](../../benchmarks/results/encoding-runs/2026-10-13T20-41-05-247Z-639d492d/README.md) 六场景 × 两臂 × 15 个样本 = 180 个正式样本通过。5000 行背压 20 次写入编码 20 → 2 次，总耗时中位数 246.58 → 212.24 ms；steady 仍为 20 次编码，本轮总耗时未见退化。读取、提交及字节一致；快照未消除、也未独立计时，Node 结果不代替设备验证。 |
| 低，运行时契约之后 | TSX 生成相同声明与模板 | 复用已验证的 WXML/绑定能力；验收生成语义、事件、生命周期、回退和业务产物体积，避免编译器建立在尚未确认的列/窗口契约上。 |

## 1. 基准入口与归档保护

所有复跑入口已隔离运行目录，完成/失败/正常提前退出留下 `run.json`；历史比较保留环境、方法、输入覆盖面、调用数与字节门槛。微信工程有构建身份与产物封签，产物快照保存在结果目录，汇总不依赖可清理的 `.generated/`。真实点击与摘要引用测量运行，各自另建运行。

- 行为证据：`npm run benchmark:evidence`，开发与默认条件各 8 项通过；包括清理构建目录后仍能验证摘要、旧运行不可复用、终态不可二次结束与错误在线构建拒绝。协议夹具只验证入口控制流，不作为微信测量。
- 已完成的入口复跑：[Node](../../benchmarks/results/node-runs/2026-10-13T14-46-31-232Z-8fbd7f04/README.md)、[背压](../../benchmarks/results/backpressure-runs/2026-10-13T14-46-57-435Z-9235c134/backpressure.json)、[历史比较](../../benchmarks/results/optimization-runs/2026-10-13T14-47-14-354Z-fef179e4/README.md)、[扩展对比](../../benchmarks/results/scaling-runs/2026-10-13T14-47-14-367Z-0dbed7a9/README.md)、[成本诊断](../../benchmarks/results/costs-runs/2026-10-13T14-50-14-226Z-c9a85a25/README.md)。这些复跑绑定各自的输入哈希；其后入口收尾变动不重新标记历史测量。
- 成本诊断先前失败的运行也保留：[失败记录](../../benchmarks/results/costs-runs/2026-10-13T14-47-14-354Z-d6134b33/run.json)。原因是诊断插桩匹配了过期的运行时代码，修复后另建成功运行。
- 当前入口与操作约定：[基准说明](../../benchmarks/README.md#运行目录与归档保护)。实现提交：`a9d63f332b32d92d51b6381ca53307a09d86fe6f`。
- 2026-10-14 中断收尾补齐：`SIGINT` / `SIGTERM` / `SIGHUP` 记录失败、信号、原因与结束时间，完成运行释放监听；真实子进程测试覆盖三个信号、同进程两个未完成运行和已完成运行不被改写。完整实验回归 `npm run benchmark:projection:verify` 两种条件各 74/74，通过新增的中断测试（归档入口套件现为各 9 项）。`SIGKILL` / 断电仍可能留下半截状态，既有三份中断归档保持原状。这项修复不构成新性能测量。

## 2. 记录与报告现状

[性能证据现状](evidence-status.md) 统一说明旧报告、各次复跑、源码漂移与未知覆盖面。README、性能模型、框架边界和归档报告增加来源边界，修正“已发布”“所有稀疏场景比 Native 路径更快”“旧体积就是当前体积”等与证据冲突的表述；原始测量 JSON、数值表和截图未改写。

- 可复现命令：`npm run benchmark:audit`，只读核对，结果另开运行。完整快照：[2026-10-13 来源核对](../../benchmarks/results/evidence-audit-runs/2026-10-13T15-09-10-032Z-c012b5d3/README.md)；此前快照保留，不把后续修改回填进去。
- 核对器开发与默认条件各 4 项回归通过，覆盖无哈希的未知来源、缺失产物、读取期间变化和只有元数据的失败运行。实验与归档入口的完整套件入口为 `npm run benchmark:projection:verify`。
- 元数据、文件哈希与当前文件可用性不能证明一次新测量或真机验收；这些区别已进入记录地图与报告说明。实现提交：`8591845`。

## 3. 密集更新批量入口

独立原型 [batch-list.mjs](../../benchmarks/experimental/batch-list.mjs) 通过显式批量写入获取变化行/字段元数据，在行投影和路径构造前决定 sparse / whole。稀疏只访问变化键；整表不先构造子路径。成本系数只接受显式注入，未注入时保持 sparse；没有采用任意密度百分比。

- 原型实现：`f9b5f38`；测试扩充、适配器与基准收尾：`dd10624`。
- 验证：`node --conditions=development --test benchmarks/tests/batch-list.test.mjs` 与默认条件各 21/21；`npm run check` 两种条件各 49/49，类型与示例验证通过；`npm run benchmark:projection:verify` 两种条件各 48/48。
- 基准：`npm run benchmark:batch`；[当前源码与测试哈希对应的运行](../../benchmarks/results/batch-list-runs/2026-10-13T15-55-42-562Z-84940274/README.md)，4 组 × 12 场景 × 15 样本 = 720 次 host 和 JSON 补丁独立重放验证；保留实际 bundle、原始样本、p10/p90 和输入哈希。更早三次运行各自保留输入：第一轮早于确认编码免复制优化，第二轮尚未把测试文件纳入 runner 哈希，第三轮早于通用绑定的编码改动。
- 5000 行改单项（[运行 2026-10-13T15-55-42-562Z-84940274](../../benchmarks/results/batch-list-runs/2026-10-13T15-55-42-562Z-84940274/README.md)）：原型 sparse 0.073 ms / 25 B；5000 行改全部：公开逐行 48.366 ms / 132641 B、公开整表 18.104 ms / 538047 B、原型 sparse 10.350 ms / 132641 B、原型 whole 13.725 ms / 538047 B。本次 Node 的 12 个场景中，原型 sparse 中位数全部低于原型 whole；不能用公开逐行与公开整表的交叉点校准另一种入口。
- 限制：原型只接收标量展示字段和显式写入口，不具备公开行 store/accessor 与任意嵌套 JSON 的全部能力。初始化也没有行订阅，所以不是等功能冷启动排名。自动阈值、真实 WXML 成本与字段大小变化留给第 4 项；列契约和公开化留给第 6 项。
- 2026-10-14 [公开化兼容性评估](batch-entry-assessment.md) 已完成缺口核对与候选路径比较，并实际执行其中的检查命令：原型拒绝嵌套 JSON、不发初始视图、保留的 rows 结果是值快照、未知 key 抛错、不能通过现有 ListBinding 品牌校验；公开 API 的嵌套字段、未知 key 返回 false 与声明品牌同时验证。评估不是公开 API 的实现或人工设计裁决；共享 bridge/owner 集成、类型、同能力测量、文档与包体积仍待验收。

## 4. 微信密度验证（已取得模拟器样本）

入口按验收要求写好：[run-wechat-density.mjs](../../benchmarks/run-wechat-density.mjs) 与 [build-wechat-density.mjs](../../benchmarks/build-wechat-density.mjs) 生成独立工程 `.generated/wechat-density`，四个页面共用同一份平铺七字段 WXML（无子组件、无窗口化）；场景为表长 100 / 1000 × 变化行 1 / 10% / 50% / 100% × city 追加 0 / 128 个汉字（每行 +0 / +384 UTF-8 B）。每个样本断言业务模型、每个 WXML 行的 dataset 与布局、callback 次数、在途峰值，并把实际 JSON 补丁独立重放到初始视图。

- 复跑：`npm run benchmark:density:render`，端口由 `WECHAT_DENSITY_PORT` 指定（默认 9443，被占用时须换端口重建封签工程）；重连需要 `WECHAT_CONNECT=1 WECHAT_SKIP_BUILD=1 WECHAT_PROJECT_PATH=<封签工程>`。
- 已完成两次成功运行：[最新 2026-10-13T16-52-30-231Z-a36a8998](../../benchmarks/results/wechat-density-runs/2026-10-13T16-52-30-231Z-a36a8998/README.md)（runner 与启动 helper 定稿后的复跑）与[首轮 2026-10-13T16-23-53-295Z-59937d20](../../benchmarks/results/wechat-density-runs/2026-10-13T16-23-53-295Z-59937d20/README.md)，两份都保留，不互相改写。各为四组 × 16 场景 × 3 次正式样本 = 192 次更新，另有 64 次预热；256 次初始/最终模型、全部 WXML 行、callback 和实际 JSON 补丁独立重放通过，8 张截图保留，SDK exception 为 0，`launch.method` 都是 `cli-auto-connect`。前后验证输入、工程与快照哈希。
- 最新运行的 1000 行改全部：短字段公开逐行 45 ms / 25639 B、公开整表 41 ms / 106806 B、原型 sparse 31 ms / 25639 B、原型 whole 44 ms / 106806 B；city 每行追加 384 B 后，公开逐行 118 ms / 25639 B、公开整表 118 ms / 490806 B、原型 sparse 41 ms / 25639 B、原型 whole 81 ms / 490806 B。改单项：公开逐行 20 ms / 24 B、公开整表 68 ms / 106772 B。
- 稳定性边界：短字段改全部两轮都是整表中位数略低（48/44 与 45/41 ms），长字段改全部则从 49/148 变成 118/118 ms —— 公开逐行与整表的排序在两轮之间翻转，不能当成稳定分界。原型 sparse 在首轮 16 个场景的中位数都不高于 whole，本轮是 15/16：100 行改全部出现 8 比 7 ms 的反转，且 min-max 重叠。因此只保留“1000 行场景下 sparse 中位数低于 whole”这一方向，不拟合自动阈值。
- 策略结论：显式批量原型暂保持 sparse，不从公开逐行入口的交叉点推导原型阈值；整表成本随静态字段大小变化，两轮各 3 个模拟器样本不足以拟合通用百分比或推出真机结论。成本系数仍须显式注入。
- 归档形态：完成运行保留 `results.json`、README、截图与产物快照；中途 `progress.json`（与 `results.json` 只差 `state` 和末尾 `summary`，本轮各约 17.75 MB）在运行成功时由 runner 删除，失败时保留作排障。两次已完成运行在提交前按同一规则去掉该重复文件，`results.json` 未被改动。
- 启动修复：工程增加原生首页，进入被测页面与安装夹具都在更新时间外。SDK `launch` 在本机对缺失的 `Tool.getInfo().SDKVersion` 执行版本比较时报 `undefined.split`；runner 仅针对该已观察错误回退到 `cli auto` + `automator.connect`，保留原错误，并把启动方式与端口记进结果的 `launch` 字段（该字段中的端口是本轮之后才补上的，两次运行只记录了启动方式）。端口被旧窗口占用时仍明确失败，不自动关闭其他工程。
- 早期 AppService 超时与后来的版本比较/端口失败全部保留在 [wechat-density-runs](../../benchmarks/results/wechat-density-runs/)，不改写为成功。原生首页诊断的 [成功证据](../../benchmarks/results/wechat-startup-runs/2026-10-13T16-08-21-134Z-c26c7098/startup.json) 是排障记录，不是密度或冷启动测量；正式测量不依赖被忽略的临时脚本。

## 5. 初始化、内存、资源释放（Node 与微信首屏已测）

[run-resources.mjs](../../benchmarks/run-resources.mjs) 在生产构建上比较 `data` / `createList` / `bindList` 三种绑定、100/1000/5000 行：安装的同步返回与 callback 完成时间、初始补丁字节、显式 GC 后的 `heapUsed` 增量、连续 30 次挂卸后的堆与 WeakRef 回收。每格 15 样本、3 个独立进程、显式 `--expose-gc`。

- 结果（[运行 2026-10-13T15-55-43-019Z-4c8ce223](../../benchmarks/results/resources-runs/2026-10-13T15-55-43-019Z-4c8ce223/README.md)）：5000 行挂载后堆增量为 `data` 约 3.25 MB、`createList` 约 21.2 MB、`bindList` 约 10.0 MB；释放一次后回到约 0（-2.4 KB / 4.7 KB），30 次挂卸后的增量在 ±1.1 MB 内波动、不随轮次增长。每格 90 次挂卸的 cleanup 各执行一次，全部宿主 WeakRef 均被回收。
- 行为证据：`tests/resources.test.mjs` 保留旧 setter、已保存的方法引用和晚到 callback，在 30 轮挂卸后断言不再产生行读取与提交；两种构建条件各 2 项通过。
- **已测量（微信模拟器）：真实 WXML 首屏与应用 JS 启动。** [run-wechat-startup.mjs](../../benchmarks/run-wechat-startup.mjs) 为 native / data / createList / bindList 各建独立封签工程，关闭后重开该工程得到新应用实例，首个页面 1000 行，随后在同一实例内 reLaunch 挂载 100/1000/5000 行。[正式运行 2026-10-13T17-42-33-080Z-6f0df034](../../benchmarks/results/wechat-startup-runs/2026-10-13T17-42-33-080Z-6f0df034/README.md) 每格 3 样本、组顺序轮转，共 12 个不同应用实例、48 次页面挂载、85 200 个真实 WXML 节点断言（七字段、正尺寸、页面级 dataset），另逐个核对业务模型、原生 callback 次数与在途峰值，并把实际补丁独立重放到初始视图；SDK exception 为 0，初始补丁 1000 行 106772 B、5000 行 537882 B。前序 [四组冒烟运行](../../benchmarks/results/wechat-startup-runs/2026-10-13T17-29-52-320Z-af0d939f/README.md) 保留，不被这次运行覆盖。
  - 冷启动 1000 行中位数（min-max）ms，顺序为 `native` / `data` / `createList` / `bindList`：安装同步返回 17.0 (16–17) / 6.0 (5–6) / 9.0 (8–10) / 3.0 (3)；安装到首次原生 callback 170.0 (144–172) / 146.0 (143–168) / 169.0 (165–200) / 162.0 (161–215)；onReady 41.0 (32–45) / 39.0 (35–47) / 65.0 (59–98) / 60.0 (58–79)；onReady 与 callback 都完成后的 WXML 验证 246.0 (223–256) / 244.0 (207–259) / 259.0 (242–265) / 253.0 (243–294)，节点查询本身 59–99 ms。四组范围大幅重叠，本次运行不构成组间排名。
  - 从 `app.js` 首次取钟到 onReady / WXML 验证：`native` 97.0 (90–107) / 298.0 (281–322)；`data` 147.0 (145–166) / 344.0 (317–386)；`createList` 167.0 (164–232) / 364.0 (334–409)；`bindList` 163.0 (145–175) / 360.0 (346–370)。控制器从开窗到取回结果的中位数为 8406–9731 ms（全距 8193–15173），含 SDK 回退、编译、连接与 RPC，不作为框架排名。
  - 5000 行 warm 的 WXML 验证中位数 `native` 696 (687–704)、`data` 701 (685–739)、`createList` 746 (725–784)、`bindList` 752 (739–762)；只 3 样本、含节点查询成本，只能描述这次运行的方向。
  - 工具事实：12 个冷样本共 16 次尝试，4 次失败（`data` 第 0 轮探测超时与等待超时、`bindList` 第 2 轮构建校验超时与等待超时），失败尝试、端口、关闭结果与原因全部保留在 `attempts`。9 个样本由 SDK `launch` 打开、3 个走 CLI `auto` + `automator.connect` 回退，说明缺失 `SDKVersion` 的版本比较失败并非每次必然出现。四张截图内容相同（同一夹具与模板）且互为字节相同文件，不能当作四次不同渲染的证明。
- 验证与复跑：`npm run check` 开发与默认条件各 49/49，类型与示例通过；`npm run benchmark:projection:verify` 两种条件各 73/73（含截图哈希三种形状与未知/漂移/缺失的修复）；`benchmarks/tests/startup.test.mjs` 覆盖四组的 onReady/callback 两种到达顺序、重复 callback、封签应用时钟与带 query 的导航。复跑 `WECHAT_STARTUP_PORT=<空闲端口范围起点> npm run benchmark:startup:render`，默认 3 轮、36 个独立尝试端口；拒绝重连/跳过构建，以免把旧会话当冷启动。实现与运行证据提交：`2b6696ec3f252f9c6c8d79e5531acd99e7ddef92`。
- 早期运行全部保留、不重写：[SDK 版本比较失败](../../benchmarks/results/wechat-startup-runs/2026-10-13T16-07-08-787Z-43bb0f46/)、[端口 9456 占用](../../benchmarks/results/wechat-startup-runs/2026-10-13T17-11-28-003Z-756f5e66/)、[10 秒探测超时](../../benchmarks/results/wechat-startup-runs/2026-10-13T17-11-50-036Z-c534b727/)、[同端口重试三次都报占用](../../benchmarks/results/wechat-startup-runs/2026-10-13T17-16-35-584Z-f98c4b0a/) 与 [9470](../../benchmarks/results/wechat-startup-runs/2026-10-13T17-19-26-606Z-eb5b02a7/)、[探测超时后同端口重试](../../benchmarks/results/wechat-startup-runs/2026-10-13T17-22-29-511Z-0429b617/)、[会话退出被杀的半截运行](../../benchmarks/results/wechat-startup-runs/2026-10-13T17-40-23-557Z-bcd54c56/)；原生首页诊断的 `16-08-21` 与两次 `wechat-startup-probe-runs` 是排障记录，不是首屏测量。
- 结论边界：Node 侧是 V8 的 `heapUsed`，不是设备 RSS 或渲染内存；`createList` 的行 store 副本显著高于通用 `data`，是第 6 项列投影/窗口化的直接动机。微信侧是开发者工具模拟器，`app.js` 之前的代码加载、原生进程启动、完整设备冷启动与设备内存都不在内，所以本项仍是部分完成。

## 6. 通用模式与后续优化（进行中）

- **已实现：通用绑定只编码即将提交的帧。** 稳定快照仍在 tracked phase 深校验；等值判断改为标量直接比较、对象用挂在帧上的一次性编码指纹，背压期间的中间值不再编码。变更在 `src/runtime.ts`，提交 `601ac8b`。
  - 行为证据：`tests/encoding.test.mjs` 在 20 次背压更新下断言只有即将提交的那一帧触发编码（1 次而不是 21 次）、非法值照常报错并恢复、反回旧值仍然提交、重载前后对象与标量切换的语义不变（`null` / `undefined` / `-0` / 字符串 / 布尔）；`npm run check` 两种条件各 49 项通过。
  - **独立量化：** `npm run benchmark:encoding` 的 [正式运行](../../benchmarks/results/encoding-runs/2026-10-13T20-41-05-247Z-639d492d/README.md)，六场景 × 两臂 × 三个独立进程 × 五个样本 = 180 个正式样本，各三轮预热；eager 使用 `601ac8b` 的父提交 `da2403ab3b6a487348ce6ba8247231092dd257d2` 的封存运行时，其余源码与依赖哈希相同，`validateComparison` 通过。每样本断言全部写入仍被追踪、在途不超过 1、最终数据和实际补丁独立重放，跨组读取/提交/字节一致；实际执行的两个生产 bundle 已归档并验证前后哈希。
  - 5000 行背压 20 次写入：指纹编码 eager/deferred 为 20/2 次，编码耗时中位数 37.96/3.61 ms，总耗时中位数 246.58/212.24 ms（p10-p90：241.01-252.44/207.50-226.48 ms）。无背压同为 20 次编码，总耗时 333.48/325.09 ms，分布重叠，本轮未见退化，不承诺普遍提速；嵌套长字段背压 10 次写入为 10/2 次编码、95.17/85.21 ms。标量背压从 100 次指纹编码变为 0，提交仍为 2。
  - 这只减少被覆盖的编码，不消除整表快照，也未单独隔离快照成本；总耗时含 mock JSON、计数器与调度，V8 噪声未隔离。第 3 项的公开逐行路径（`createList`）走 `list.ts`，不受此改动影响，不从本测量推断列表、WXML 或设备成本。
- **已测量：当前 API 生产包体积。** `npm run benchmark:size` 的 [独立运行](../../benchmarks/results/size-runs/2026-10-13T16-14-53-465Z-89104213/README.md) 保留五组入口、实际 CJS/gzip/metafile、已安装依赖与源码哈希。基础 API：Solid 56645 B / gzip 20843 B、Vue Mini 28997 B / gzip 9856 B；Solid 加列表 API 后 58432 B / gzip 21477 B（gzip 增量 634 B）；全量导出：Solid gzip 21655 B、Vue Mini gzip 11265 B。全量功能集合不同，不作等功能排名。
  - 验证：第二次独立构建字节与 metafile 相同、gzip 解压一致；无 DOM/process/require/原生 queueMicrotask 的 VM 内验证页面、store、memo、ready、cleanup 和卸载后不再提交，列表入口还验证两种列表更新。`benchmarks/tests/size.test.mjs` 两种条件各 6/6；`npm run check` 两种条件各 49/49、类型与示例通过；完整实验套件两种条件各 54/54。
  - 边界：这是保留指定导出的运行时体积，不是 tree shaking 后的业务包、小程序上传包、微信首屏或冷启动；尚无 TSX 编译器，不能称为 TSX 包体积。
- **已实现独立原型：列投影与元数据/热字段分离。** 提交 `130c5ac` 的 [column-list.mjs](../../benchmarks/experimental/column-list.mjs) 维护 key、位置、元数据行与热字段列的一致性，复用私有 bridge 与严格 JSON 校验；显式选择 sparse / columns / whole，结构变化整表回退。没有新增公开 API。
  - 行为证据：[column-list.test.mjs](../../benchmarks/tests/column-list.test.mjs) 在开发与默认条件各 18/18 通过，覆盖安装、字段路径、变化列替换、策略选择顺序、背压、反向更新、失败修复、结构变化、迟到/重复回调、校验与卸载；完整 `npm run benchmark:projection:verify` 两种条件各 92/92 通过。
  - **Node 更新与安装已测：** `npm run benchmark:columns` 的 [最终输入运行](../../benchmarks/results/column-list-runs/2026-10-13T18-40-27-244Z-7298a9cd/README.md)，五组 × 30 场景 × 15 样本 = 2250 次 host/实际 JSON 补丁独立重放；覆盖 100/1000/5000 行的四档热字段密度、单行/全量元数据更新、追加/删除/清空/移动，保留 p10/p90、同步操作时间、安装与实际 bundle。5000 行改单项：公开逐行 0.089 ms / 25 B、列 sparse 0.052 ms / 24 B、列 columns 0.325 ms / 13605 B；改全部金额：公开逐行 53.847 ms / 132641 B、公开整表 15.203 ms / 538047 B、列 sparse 12.782 ms / 127641 B、列 columns 6.227 ms / 13770 B。元数据改全部与结构变化没有同样的整列优势，不能据此采用一个通用密度阈值。
  - **Node 堆与回收已测：** `npm run benchmark:resources` 的 [四模式运行](../../benchmarks/results/resources-runs/2026-10-13T18-41-28-786Z-c91c2cfc/README.md)，每模式三个独立进程。5000 行 GC 后挂载 heapUsed 增量：data 3252328 B、createList 21192808 B、bindList 9984040 B、列原型 2010128 B；安装到 callback 分别 6.334 / 31.157 / 13.877 / 11.677 ms。每进程/表长 30 次挂卸、cleanup 恰好一次；所有 1080 个宿主与 270 个列模型句柄 WeakRef 可回收。列原型没有公开响应式行 store/accessor，不作等功能安装排名；这些是 V8 堆而非设备 RSS。
  - **补充回归：** 独立补丁校验器拒绝未知路径、缺失 slot、列长不一致、元数据重复金额和重复 key；五组 adapter 连续追加/删除/移动后修改首行，验证缓存 key 顺序及保留方法在卸载后停用。完整 `npm run benchmark:projection:verify` 开发/默认各 99/99，`npm run check` 各 49/49、类型与示例通过；最后 adapter 收尾后又在两种条件各跑 5 项。早于 adapter 连续操作修复的列运行和资源 runner 收尾前的运行原样保留，不替换为新输入。
  - **模拟器 WXML/callback 已测：** 提交 `be3be56` 的 `npm run benchmark:columns:render`，成功运行 [2026-10-13T18-58-17-753Z-7335225f](../../benchmarks/results/wechat-columns-runs/2026-10-13T18-58-17-753Z-7335225f/README.md)。4 组 × 20 场景 × 3 正式样本 = 240 次更新，加一轮预热共 320 次初始/最终业务模型、每行 WXML dataset/布局、callback、补丁形状及独立重放校验；表长 100/1000，覆盖金额密度、元数据更新及追加/删除/移动/清空，保留四张截图与封签产物。1000 行改单项：公开逐行 21 ms / 24 B，列 sparse 57 ms / 23 B；改全部金额：公开逐行 37 ms / 25639 B，列 columns 58 ms / 2768 B。字节减少不等于渲染提速，原因尚未定位；1000 行已加载页面内重置安装到 callback，公开逐行/列 sparse/columns/whole 为 24/62/58/64 ms，并非应用冷启动。
  - **驱动修复与覆盖：** [失败运行](../../benchmarks/results/wechat-columns-runs/2026-10-13T18-53-35-010Z-9d18615f/results.json) 在公开逐行 append 时拒绝跨 realm 行对象；页面内 JSON 还原参数后另建成功运行。归一化在计时前完成；同次修复将 density reset 的夹具归一化移到安装计时前，旧密度报告的安装时间包含这项 harness 成本，不回填。补丁形状回归覆盖全部 80 个组/场景，VM 驱动回归覆盖跨 realm append、结构变化与 callback fence；完整实验回归两种条件各 107/107，公开检查各 49/49、类型与示例通过。审计器已有 `results.json` 识别，补充了 wechat-columns 目录的覆盖回归。
  - **已测（条件矩阵，模拟器）：** 行视图模板新增 `bindtap="columnTap"` 与 `amount >= 20` 的 HIGH/LOW 分支，驱动新增 `columnTap` / `columnUiArm` / `columnUiSnapshot`；`--conditions-only` 运行 [2026-10-13T19-25-33-018Z-fad0c3d7](../../benchmarks/results/wechat-column-ui-runs/2026-10-13T19-25-33-018Z-fad0c3d7/README.md) 对四组各在 100/1000 行覆盖金额单行与整列、元数据单行与整列、追加/删除/移动/清空，共 64 次核对：每次检查业务模型、每一行的真实 WXML dataset 与布局、两种条件节点的数量/dataset/尺寸、callback 与在途峰值、补丁 key 形状，并把实际补丁独立重放到独立初始视图；4 张截图与 18 个产物哈希匹配，61 个已记录输入全匹配，SDK exception 0。阈值夹具金额交替 19/20，更新后 LOW 必须转 HIGH；元数据更新不得改变分支数量。VM 回归另覆盖补丁 slot 与渲染行不一致、错误 key 事件、已删 key 与卸载后保留方法。[column-ui.test.mjs](../../benchmarks/tests/column-ui.test.mjs) 进入实验套件，两种条件各 121/121。
  - **仍须验收（真实点击）：** 完整模式要求交互终端 + 端口，在 `REAL_CLICK {...}` 提示后由人点击目标行再输入该 key，共 12 次（四组 × move/remove/append）。[中断运行](../../benchmarks/results/wechat-column-ui-runs/2026-10-13T19-23-02-405Z-244607c0/run.json) 在公开逐行 16 个条件场景通过后停在提示处，`SIGINT` 提前退出；非 TTY 的 [更早运行](../../benchmarks/results/wechat-column-ui-runs/2026-10-13T19-22-54-446Z-d34430c5/run.json) 在入口即拒绝。2026-10-14 复核图形通道：登录会话处于锁定（`ioreg -n Root -d1 -a` 的 `CGSSessionScreenIsLocked` 为真），`cua.getApp` 对微信开发者工具与访达都返回 `cgWindowNotFound`，属会话状态而非工具或代码问题；解锁前该门槛无法完成，且不能用 SDK `tap()` 或合成事件替代。`--conditions-only` 报告已显式写明 clicks 为 0，条件通过不代表点击通过。
  - **仍须验收（本例其余）：** 此 UI 矩阵未覆盖 5000 行；后续成本与局部对照已覆盖该表长，真机、设备内存与完整应用冷启动未测；成本系数仍为合成输入，公开 API 未变化。旧固定列模板的事件证据不覆盖本列模型。
- **原生对照已完成；后续表达式隔离证据见下一项。** [六组运行](../../benchmarks/results/wechat-column-cost-runs/2026-10-13T21-01-09-058Z-0b78e1a1/README.md) 覆盖公开逐行/列 sparse 的原生直接 `setData` 与框架同模板控制，另加各自删除条件节点的 plain 组；100/1000/5000 行、七步、三个正式样本，共 378 个正式步骤与 504 次核对。同布局原生/框架补丁逐值相同：5000 行可见单项 24 B 补丁，列原生/框架 1947/1937 ms（min-max 1933–2014/1928–1946），平铺原生/框架 97/85 ms；该步提交前延迟中位数 0–1 ms、同步 `setData` 返回 6–8 ms。全组同一 88 B 范围补丁，可见列原生/框架 1944/1953 ms，隐藏全部行节点且保留完整数组后均为 22 ms；删除 HIGH/LOW 分支后列单项仍为 1048 ms、范围为 993 ms。安装的提交前延迟中位数：公开逐行 49 ms、列 sparse 20 ms、原生平铺/列 0/9 ms；未单独计时快照或编码，不能把跨组 callback 差值当成某个内部阶段。结论是主要差异在可见列模板的原生更新链路；此轮没有隔离动态下标，未分别插桩微信内部求值/依赖分析/diff/传输。74 项输入与 24 个在线/归档产物前后匹配，6 张截图带哈希，SDK exception 0；9508 的启动失败保留，9509 一次启动成功。真机仍缺，公开 API 未变；当时实验回归开发/默认各 129/129，公开检查各 49/49，类型与示例通过。
- **表达式与命名模板局部对照已完成，自定义组件与框架集成待做。** [七组正式运行](../../benchmarks/results/wechat-column-layout-runs/2026-10-13T21-34-27-530Z-1d5c3430/README.md) 在 9514 完成 567 个正式步骤、791 次行为核对；76 项输入、27 个产物与 7 张截图前后哈希通过，SDK exception 0。每个数据形状组补丁逐字节相同，范围/隐藏补丁全组相同。5000 行可见单项 callback 中位数（min-max）：flat-local 79（73–81）ms、flat-index 1934（1922–1936）ms，均为 25 B；split-index 1963（1926–2145）ms、split-template 728（726–737）ms，均为 24 B；对象列 index/local 为 1933/4685 ms，均为 31 B。平铺只改热字段表达式就明显变慢，表达式组织是隔离出的贡献因素；命名模板降低分列成本但仍慢于平铺。隐藏单项各组中位数为 23–30 ms，可见单项提交前等待各组中位数均为 0 ms；内部依赖/diff/求值算法未插桩，不把耗时差当作算法证明。move/update-moved/remove/append/clear 逐组核对，不计入性能；真实输入与设备未测。
  - 前四次失败原样保留：[9510 启动超时](../../benchmarks/results/wechat-column-layout-runs/2026-10-13T21-22-11-473Z-e7ac7ddb/run.json)、[9511 时钟断言](../../benchmarks/results/wechat-column-layout-runs/2026-10-13T21-25-07-988Z-af294843/run.json)、[9512 原生字段重放](../../benchmarks/results/wechat-column-layout-runs/2026-10-13T21-29-10-012Z-f2ac2249/run.json)、[9513 启动超时](../../benchmarks/results/wechat-column-layout-runs/2026-10-13T21-30-59-260Z-6e504679/run.json)。SDK 时钟回退后的显式 Date.now、仅排除 __webviewId__ 的业务重放与 pendingSample 记录见 [gotchas.md](gotchas.md)；这些修复不回填旧报告。四个失败工程窗口已按项目路径关闭，成功工程保留。完整实验回归开发/默认各 133/133；最后重放修复后的局部回归各 4/4；公开检查各 49/49、类型与示例通过。
  - **已实现行为原型：可见窗口与隐藏时延迟绑定。** [window-list.mjs](../../benchmarks/experimental/window-list.mjs) 自持完整业务模型，只在窗口内 `createRoot` + `createList` + `connectList`，元数据通道与行通道合并成一次提交；隐藏时停止订阅并清空行数据，窗口外写入只改模型并计数。结构操作重建视图，失败帧由后续更新修复。[window-list.test.mjs](../../benchmarks/tests/window-list.test.mjs) 两种条件各 9 项：100/1000/5000 行初始补丁与行 store 都只含 30 行、窗口外更新不提交并在切窗后出现、隐藏时不提交行且切窗只发元数据、在途时快速滚动+隐藏+显示收敛、结构变化后按 key 更新与已删 key 被拒、旧子请求不能确认新窗口、原生失败不空转、非法输入原子性、30 轮挂卸后保留 setter 与晚到回调不恢复订阅。
  - **Node 性能与回收已测：** `npm run benchmark:window` 的 [运行 2026-10-13T19-45-51-776Z-3408fa72](../../benchmarks/results/window-list-runs/2026-10-13T19-45-51-776Z-3408fa72/README.md)，四组（公开逐行、公开整表、列 sparse、30 行窗口）× 100/1000/5000 行 × 15 步 × 15 样本，三个独立进程/组，各三轮预热；全部 2700 个正式步骤与预热逐次核对完整业务模型、mock host、范围元数据及实际 JSON 补丁独立重放。每步计时包含同步动作与统一排空栅栏，另报 callback；没有提交时 callback 为 `null`。滚动、跳转、十次同步快速切窗、隐藏与显示重建订阅都在计时内。
    - 5000 行首次安装中位数：公开逐行 27.089 ms / 537969 B、公开整表 12.952 ms / 537969 B、列 sparse 9.954 ms / 492988 B、窗口 2.799 ms / 3267 B；前三组绑定 5000 行，窗口绑定 30 行。这是 mock JSON 规模，真实 WXML 节点尚未测。
    - 同表窗口组滚动相邻/跳到末尾/十次同步快速切窗/恢复显示为 0.260/0.264/0.525/0.249 ms，提交 3269/3350/3339/3267 B；窗口外单项和隐藏更新分别 0.037/0.041 ms，均 0 次提交。全绑定控制组切窗只改范围元数据，窗口组重建订阅与行视图，二者成本语义不同。
    - 5000 行挂载后的 V8 heapUsed 中位增量：公开逐行 23197848 B、公开整表 10016448 B、列 sparse 2540496 B、窗口 1892648 B。窗口仍保留全量业务模型，不能宣称整体常驻内存只随窗口增长。每组/表长三个进程各 30 次挂卸，全部 1080 个宿主与 1080 个控制句柄 WeakRef 可回收，cleanup 恰好一次；窗口 5000 行单次释放后 +1704 B，10/20/30 轮后 +7968/+2544/+832 B，保留有符号增量，不是设备 RSS。
    - 输入与实际 bundle 前后哈希相同，产物入库；`event-key-update` 是重排后显式模型写入，不能当成真实点击。窗口对比与独立补丁重放回归另有 3 项，覆盖旧/重复 callback、隐藏/结构变化与非法路径。
  - **微信窗口验证已执行、整体未通过：** [run-wechat-window.mjs](../../benchmarks/run-wechat-window.mjs) 比较四组、100/1000/5000 行、17 步、一轮预热与三轮正式采样。[9504 运行](../../benchmarks/results/wechat-window-runs/2026-10-13T20-15-45-533Z-407ccd30/results.json) 的 612 个正式步骤与 816 次业务模型、范围、每行真实 WXML dataset/32px 高度、HIGH/LOW 分支、占位高度、绑定数、callback 栅栏与实际补丁独立重放通过，SDK exception 0；窗口首次安装始终为 30 个真实行节点与 30 个绑定，隐藏时二者归零，恢复后重建。原生滚动调用 wx.pageScrollTo 并捕获真实 onPageScroll，仍不是物理触控；按 key 更新不是点击。随后宿主 JSON 字节的样本相等断言因原生 __webviewId__ 位数变化失败，未达到最终哈希校验，不能用作成功性能报告。汇总现保留中位数/min-max和原值，模型/补丁/节点等断言不放宽。[9505](../../benchmarks/results/wechat-window-runs/2026-10-13T20-23-47-479Z-6e639c48/run.json) 与 [9506](../../benchmarks/results/wechat-window-runs/2026-10-13T20-25-48-082Z-428b1caa/run.json) 的新封签复跑启动探测超时，均保留失败；配置诊断与限制见 [gotchas.md](gotchas.md)。实验回归开发/默认各 128/128，公开检查各 49/49、类型与示例通过。
  - **微信窗口正式成功报告：** [9507 独立运行](../../benchmarks/results/wechat-window-runs/2026-10-13T20-33-16-471Z-d8d6854b/README.md) 一次启动、四组 × 三个表长 × 17 步 × 三个正式样本，加一轮预热共 816 次行为核对通过，612 个正式步骤、SDK exception 0；全部输入、在线工程与 18 个归档产物前后哈希相同，保留 16 张截图。5000 行安装 callback 中位数：公开逐行/整表/列 sparse/窗口为 532/526/1784/18 ms，提交 539384/539384/494403/3273 B；真实 WXML/绑定行数为 5000/5000/5000/30。窗口可见单项 4 ms / 25 B，窗口外与隐藏更新 0 提交；相邻切窗/跳末尾/十次同步切窗/恢复显示为 5/9/8/11 ms。常驻宿主 JSON 3292 B（3291-3292），仍保留完整业务模型，不是设备内存。启动等待在计时外，安装在已加载页面；原生程序滚动不等于物理触控，按 key 更新不等于点击。此前失败运行不改写，也不晋级为成功。
  - **仍待验收：** TSX 生成同一套声明、动态行高与物理触控、真机与设备端到端成本。窗口成功后的提交来源核对单独记录；一次启动通过不能证明工具稳定性。

最新来源核对快照：[2026-10-13T19-09-30-532Z-b6af50a3](../../benchmarks/results/evidence-audit-runs/2026-10-13T19-09-30-532Z-b6af50a3/README.md)，HEAD `ae9466433a38dbdad27ebdc7f830724988caf4c0`，工作树干净，覆盖 59 份报告。列模拟器成功运行的 56 个已记录输入中 55 个匹配，唯一漂移为上述 runner 报告措辞修正；18 个产物与 4 张截图均匹配。该核对不是新测量；[列 Node 阶段快照](../../benchmarks/results/evidence-audit-runs/2026-10-13T18-44-05-519Z-2c0ed5ba/README.md) 保留。

首屏阶段来源核对快照：[2026-10-13T18-01-47-524Z-89d0f8a7](../../benchmarks/results/evidence-audit-runs/2026-10-13T18-01-47-524Z-89d0f8a7/README.md)，HEAD `2b6696ec3f252f9c6c8d79e5531acd99e7ddef92`，工作树干净，覆盖 53 份报告；正式首屏运行的 50 个已记录输入、24 个产物和 4 张截图均匹配。提交前的 [17-59-36](../../benchmarks/results/evidence-audit-runs/2026-10-13T17-59-36-195Z-22d9c96d/README.md) 快照保留；更早一份 [17-56-59](../../benchmarks/results/evidence-audit-runs/2026-10-13T17-56-59-322Z-920da51e/README.md) 的截图误报来自审计器只识别 `sha256`、没识别 `hashes[file]` / `[file]`，其原始快照保留，修复已由行为测试覆盖。两次被中断的密度运行和一次被中断的首屏运行仍记为 `running` 且无原因，它们的中途快照随归档保留，不计为完成或性能样本。先前 [17-00-21](../../benchmarks/results/evidence-audit-runs/2026-10-13T17-00-21-077Z-ab755447/README.md)、[16-00-53](../../benchmarks/results/evidence-audit-runs/2026-10-13T16-00-53-028Z-7455a9b6/README.md) 与 [15-57-01](../../benchmarks/results/evidence-audit-runs/2026-10-13T15-57-01-733Z-4edd13c6/README.md) 快照保留。

列条件与窗口原型提交后的来源核对快照：[2026-10-13T19-38-13-633Z-f23b72ff](../../benchmarks/results/evidence-audit-runs/2026-10-13T19-38-13-633Z-f23b72ff/README.md)，HEAD `d3a679f84cd8cd95b9167e367ac986b3228bb1e1`，工作树干净，覆盖 61 份报告。条件运行的 61 个已记录输入、18 个产物与 4 张截图全部匹配；两个失败/被拒的列点击运行与全部历史失败运行按原状态列出。列渲染正式运行（18-58）的 4 项 harness 漂移（`column-comparison.mjs` 新增 `tapBenchmark`、`package.json`、`build-wechat-columns.mjs`、`run-wechat-columns.mjs`）在快照中如实标出，不回填旧哈希。该核对不是新测量；此前的 [19-09-30](../../benchmarks/results/evidence-audit-runs/2026-10-13T19-09-30-532Z-b6af50a3/README.md) 快照保留为原状态。

窗口 Node 提交后来源核对：[2026-10-13T19-51-33-000Z-7fecba48](../../benchmarks/results/evidence-audit-runs/2026-10-13T19-51-33-000Z-7fecba48/README.md)，HEAD `27e7b196159b6b1a7c8fe93288636cf35b61891e`，工作树干净，覆盖 62 份报告。窗口运行 19 项输入与 1 个生产产物全部匹配；列条件运行新增的 manifest 漂移是 `package.json` 添加窗口脚本，原产物与截图仍匹配。完整实验回归开发/默认各 124/124，公开 `npm run check` 各 49/49，类型与示例验证通过。该核对不是新测量，旧报告与快照原样保留。

微信窗口尝试与汇总修复已提交为 `36a81f2a32ef48fd644a2b57c6e9dfe8c897a555`；[提交后来源核对](../../benchmarks/results/evidence-audit-runs/2026-10-13T20-29-41-915Z-88e2b469/README.md) 在该干净 HEAD 上覆盖 73 份报告。9504 失败运行的 18 个产物与 16 张截图全部匹配，70 个已记录输入中唯一漂移为 runner 的汇总修复；9505/9506 启动失败运行各 70 项输入与 18 个产物匹配，仍列为失败，不因哈希匹配晋级。窗口 Node 运行仅新增 manifest 漂移，生产产物仍匹配；配置诊断逐项保留原输入与漂移。该核对证明来源可追溯，不替代正式成功采样或设备验收。

窗口成功与编码量化提交为 `91b4fa015f6e37db92cc6cc7ea79b2d853e2abeb`；[提交后来源核对](../../benchmarks/results/evidence-audit-runs/2026-10-13T20-46-38-040Z-8cb8d111/README.md) 在该干净 HEAD 上覆盖 75 份报告。窗口运行 70 项输入的唯一漂移为新增编码脚本的 `package.json`，18 个产物与 16 张截图匹配；编码运行全部 15 项输入与两个实际执行产物匹配，封存来源另与父提交逐文件核对。实验回归开发/默认各 128/128，公开检查各 49/49、类型与示例通过。剩余优先级表新增列模板成本排障，是 AI 基于本轮证据的建议，不是人类已裁定的公开 API 方向。

列成本分层提交为 `11b77267dfaa241260c17df40d0458805298e31a`；[提交后来源核对](../../benchmarks/results/evidence-audit-runs/2026-10-13T21-11-50-751Z-12d6e39f/README.md) 在该干净 HEAD 上覆盖 77 份报告。列成本成功运行 74 项输入、24 个产物、6 张截图全部匹配；9508 启动失败运行同样 74 项输入与 24 个产物匹配，但仍为失败、没有有效样本。窗口成功运行 18 个产物与 16 张截图匹配，输入仍只有 manifest 漂移；编码运行新增 `package.json` 脚本漂移、两个产物匹配。实验回归开发/默认各 129/129，公开检查各 49/49，类型与示例通过。该快照早于上面的七组表达式实验，不继承其无漂移结论；内部机制仍未知，后续组件实验是 AI 基于证据的执行建议，不是人类已裁定的新设计方向。

列表达式局部对照提交为 `23cc446aeed5bd09864ffd2d72e72bebd4386ad1`；[提交后来源核对](../../benchmarks/results/evidence-audit-runs/2026-10-13T21-50-47-080Z-69721aa0/README.md) 在该干净 HEAD 上覆盖 82 份报告。成功运行全部 76 项输入、27 个产物与 7 张截图匹配；四次失败仍为失败，各自 27 个产物匹配，前三次输入随 harness 修复漂移，9513 输入全部匹配。较早成本运行新增 manifest 与两个 driver 漂移来自脚本及可选时钟参数；默认时钟行为保留，旧产物/截图匹配，不改旧哈希。此快照是来源检查，不是新测量或设备验收。
