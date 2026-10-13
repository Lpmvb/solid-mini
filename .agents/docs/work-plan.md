# 后续工作与验收

AI 整理；用户在 2026-10-13 要求按优先级逐项推进，直到完成。状态以本文件及链接证据为准；没有人工 vouch。

| 顺序 | 工作 | 验收 | 状态 |
| --- | --- | --- | --- |
| 1 | 基准入口与归档保护 | 所有结果与截图按运行隔离；失败留下记录；源码与产物前后验证；严格比较保留可比性门槛 | 已完成，见下方证据 |
| 2 | 记录与报告现状 | 历史测量、当前复测和漂移分开；路由正确；不重写历史数值 | 已完成，见下方证据 |
| 3 | 密集更新批量入口 | 独立原型在逐行 effect 前选择策略；稀疏不退化；背压、反向更新、重试、结构与卸载测试 | 已完成独立原型，见下方证据；公开 API 与自动阈值未验收 |
| 4 | 微信密度验证 | 表长、密度与字段大小变化；真实 WXML、callback、字节和耗时验证；策略由证据决定 | 已取得模拟器样本与独立重放验证；自动阈值及真机另项验收 |
| 5 | 初始化、内存、资源释放 | 首屏与安装分别测量；重复挂卸与 GC 后内存；资源释放有行为证据 | 已达 Node 部分，见下方证据；微信首屏与设备内存未做 |
| 6 | 通用模式与后续优化 | 减少重复编码并验证语义；列投影、窗口化、包体积和 TSX 分项验证 | 重复编码与当前 API 包体积已验证；列投影、窗口化、TSX、真机待做 |

每项完成时补充提交及可复现命令。模拟器数据不推导真机结论；没有硬件或外部环境时明确记录阻塞，继续可独立完成的工作。第 5 项包含首次安装、真实 WXML 首屏、GC 后内存与挂卸行为；第 6 项包含通用模式编码、列投影、窗口化、当前包体积与 TSX，各自验收，不能以一个实验通过代替全部完成。

## 1. 基准入口与归档保护

所有复跑入口已隔离运行目录，完成/失败/正常提前退出留下 `run.json`；历史比较保留环境、方法、输入覆盖面、调用数与字节门槛。微信工程有构建身份与产物封签，产物快照保存在结果目录，汇总不依赖可清理的 `.generated/`。真实点击与摘要引用测量运行，各自另建运行。

- 行为证据：`npm run benchmark:evidence`，开发与默认条件各 8 项通过；包括清理构建目录后仍能验证摘要、旧运行不可复用、终态不可二次结束与错误在线构建拒绝。协议夹具只验证入口控制流，不作为微信测量。
- 已完成的入口复跑：[Node](../../benchmarks/results/node-runs/2026-10-13T14-46-31-232Z-8fbd7f04/README.md)、[背压](../../benchmarks/results/backpressure-runs/2026-10-13T14-46-57-435Z-9235c134/backpressure.json)、[历史比较](../../benchmarks/results/optimization-runs/2026-10-13T14-47-14-354Z-fef179e4/README.md)、[扩展对比](../../benchmarks/results/scaling-runs/2026-10-13T14-47-14-367Z-0dbed7a9/README.md)、[成本诊断](../../benchmarks/results/costs-runs/2026-10-13T14-50-14-226Z-c9a85a25/README.md)。这些复跑绑定各自的输入哈希；其后入口收尾变动不重新标记历史测量。
- 成本诊断先前失败的运行也保留：[失败记录](../../benchmarks/results/costs-runs/2026-10-13T14-47-14-354Z-d6134b33/run.json)。原因是诊断插桩匹配了过期的运行时代码，修复后另建成功运行。
- 当前入口与操作约定：[基准说明](../../benchmarks/README.md#运行目录与归档保护)。实现提交：`a9d63f332b32d92d51b6381ca53307a09d86fe6f`。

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

## 5. 初始化、内存、资源释放（Node 部分已完成）

[run-resources.mjs](../../benchmarks/run-resources.mjs) 在生产构建上比较 `data` / `createList` / `bindList` 三种绑定、100/1000/5000 行：安装的同步返回与 callback 完成时间、初始补丁字节、显式 GC 后的 `heapUsed` 增量、连续 30 次挂卸后的堆与 WeakRef 回收。每格 15 样本、3 个独立进程、显式 `--expose-gc`。

- 结果（[运行 2026-10-13T15-55-43-019Z-4c8ce223](../../benchmarks/results/resources-runs/2026-10-13T15-55-43-019Z-4c8ce223/README.md)）：5000 行挂载后堆增量为 `data` 约 3.25 MB、`createList` 约 21.2 MB、`bindList` 约 10.0 MB；释放一次后回到约 0（-2.4 KB / 4.7 KB），30 次挂卸后的增量在 ±1.1 MB 内波动、不随轮次增长。每格 90 次挂卸的 cleanup 各执行一次，全部宿主 WeakRef 均被回收。
- 行为证据：`tests/resources.test.mjs` 保留旧 setter、已保存的方法引用和晚到 callback，在 30 轮挂卸后断言不再产生行读取与提交；两种构建条件各 2 项通过。
- 结论边界：这是 Node/V8 的 `heapUsed`，不是设备 RSS 或渲染内存；`createList` 的行 store 副本显著高于通用 `data`，是第 6 项列投影/窗口化的直接动机。真实 WXML 首屏、整个应用冷启动与真机内存仍未测量，因此本项只算 Node 部分完成。

## 6. 通用模式与后续优化（进行中）

- **已实现：通用绑定只编码即将提交的帧。** 稳定快照仍在 tracked phase 深校验；等值判断改为标量直接比较、对象用挂在帧上的一次性编码指纹，背压期间的中间值不再编码。变更在 `src/runtime.ts`，提交 `601ac8b`。
  - 行为证据：`tests/encoding.test.mjs` 在 20 次背压更新下断言只有即将提交的那一帧触发编码（1 次而不是 21 次）、非法值照常报错并恢复、反回旧值仍然提交、重载前后对象与标量切换的语义不变（`null` / `undefined` / `-0` / 字符串 / 布尔）；`npm run check` 两种条件各 49 项通过。
  - 未量化：这只减少被覆盖的编码，不消除整表快照；第 3 项的公开逐行路径（`createList`）走 `list.ts`，不受此改动影响，故未重测其耗时。大对象长链路的收益需要单独测量，尚未做。
- **已测量：当前 API 生产包体积。** `npm run benchmark:size` 的 [独立运行](../../benchmarks/results/size-runs/2026-10-13T16-14-53-465Z-89104213/README.md) 保留五组入口、实际 CJS/gzip/metafile、已安装依赖与源码哈希。基础 API：Solid 56645 B / gzip 20843 B、Vue Mini 28997 B / gzip 9856 B；Solid 加列表 API 后 58432 B / gzip 21477 B（gzip 增量 634 B）；全量导出：Solid gzip 21655 B、Vue Mini gzip 11265 B。全量功能集合不同，不作等功能排名。
  - 验证：第二次独立构建字节与 metafile 相同、gzip 解压一致；无 DOM/process/require/原生 queueMicrotask 的 VM 内验证页面、store、memo、ready、cleanup 和卸载后不再提交，列表入口还验证两种列表更新。`benchmarks/tests/size.test.mjs` 两种条件各 6/6；`npm run check` 两种条件各 49/49、类型与示例通过；完整实验套件两种条件各 54/54。
  - 边界：这是保留指定导出的运行时体积，不是 tree shaking 后的业务包、小程序上传包、微信首屏或冷启动；尚无 TSX 编译器，不能称为 TSX 包体积。
- **未做：** 列投影与元数据/热字段分离、可见窗口与延迟绑定，以及 TSX 生成同一套声明。第 5 项测得的 `createList` 挂载堆增量与第 3 项的字节比是这些工作的门槛依据；真机与微信端到端成本仍缺。

本轮的来源核对快照：[2026-10-13T17-00-21-077Z-ab755447](../../benchmarks/results/evidence-audit-runs/2026-10-13T17-00-21-077Z-ab755447/README.md)，HEAD `dbf59d0`，工作树干净，覆盖 44 份报告（含新识别的 batch / resource / size / startup 与两轮密度运行）。两次被中断的密度运行仍记为 `running` 且无原因，它们的中途快照随归档保留；两轮密度运行都记录了 `benchmarks/run-wechat-density.mjs` 与 `benchmarks/shared/wechat-launch.mjs` 的漂移，因为端口记录与中途快照清理是在它们之后才改的。先前 [16-00-53](../../benchmarks/results/evidence-audit-runs/2026-10-13T16-00-53-028Z-7455a9b6/README.md) 与 [15-57-01](../../benchmarks/results/evidence-audit-runs/2026-10-13T15-57-01-733Z-4edd13c6/README.md) 快照保留。
