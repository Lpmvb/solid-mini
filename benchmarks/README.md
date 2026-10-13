# Solid Mini / Vue Mini benchmark

复用 Vue Mini 官方链接 benchmark 的优惠券字段、双列表结构和操作，使用固定数据及相同 WXML/WXSS 对比 **Native 全列表基线、Vue Mini 1.2.16、Solid Mini 0.1.0 + Solid 2 core RC.14**。来源与原始计时边界见 [upstream.md](upstream.md)，第三方材料许可见 [NOTICE.md](NOTICE.md)。

## 运行

```sh
npm ci
npm run benchmark:verify
npm run benchmark:node
npm run benchmark:compare
npm run benchmark:profile
npm run benchmark:encoding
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

该入口拒绝 `WECHAT_CONNECT=1` / `WECHAT_SKIP_BUILD=1`。`WECHAT_STARTUP_PORT` 为端口范围起点（默认 9500），每次尝试使用独立端口，默认三轮保留 36 个端口；`WECHAT_STARTUP_ROUNDS` 为 1-20（默认 3）。单个样本最多三次尝试，只重试失败、不重跑慢但有效的样本；失败原因、端口、关闭结果和有效实例身份保留。只关闭本次工程；CLI 关闭返回成功不表示旧端口立即释放。使用持续运行的终端会话，避免会话退出时中断测量（一次性 shell 里后台启动的运行会随会话被杀，只留下 `running` 的半截目录）。结果写入 `results/wechat-startup-runs/<run>/`，成功后去掉重复的 progress.json，失败或中断则保留。已完成的正式运行里 12 个冷样本用了 16 次尝试：9 个样本由 SDK `launch` 打开、3 个走 CLI `auto` + `automator.connect` 回退，说明缺失 `SDKVersion` 的版本比较失败并非每次必然出现。四张冷启动截图取自同一 1000 行夹具与同一模板，因此互为字节相同文件，不能当作四次不同渲染的证据。

## 运行目录与归档保护

列布局局部化入口 `npm run benchmark:columns:layout` 在 `.generated/wechat-column-layout/<run>/project` 构建七组原生页面，结果保存到 `results/wechat-column-layout-runs/<run>/`，默认端口 9510（`WECHAT_COLUMN_LAYOUT_PORT` 可改）。平铺组比较行内热字段、动态下标与命名模板；标量分列组比较动态下标与命名模板；对象分列组比较遍历元数据/遍历热字段对象（两者都保持 `wx:key=id`）。每个数据形状组内 JSON 补丁逐字节一致，范围/隐藏补丁全组一致。100/1000/5000 行、九步、一轮预热与三轮正式样本；各组另在 100 行验证移动、移动后写入、删除、追加、清空，不混入性能汇总。每步检查独立模型、业务视图、真实 WXML 行与 HIGH/LOW 节点、精确补丁 key、独立重放、callback 与计时分段。原生 `__webviewId__` 从业务重放/保留字节中排除，完整宿主 JSON 字节单独报告。全部显式使用 `Date.now`（毫秒分辨率），避开已观察到相邻读取回退的 SDK performance 时钟；不钳制负值。失败保留原始 pendingSample；命名模板不是自定义组件，不推导组件隔离、设备、自动阈值或公开 API。

[七组正式运行](results/wechat-column-layout-runs/2026-10-13T21-34-27-530Z-1d5c3430/README.md) 通过 567 个正式步骤、791 次核对，76 项输入/27 个产物/7 张截图校验，SDK exception 0。5000 行平铺同一数据和 25 B 补丁，行内字段/动态下标为 79/1934 ms；标量分列同一 24 B 补丁，动态下标/命名模板为 1963/728 ms。表达式组织是本轮隔离出的成本贡献因素，不证明内部算法；命名模板仍慢于平铺，自定义组件与框架集成是下一项实验。四次失败均保留，详见 [工作清单](../.agents/docs/work-plan.md#6-通用模式与后续优化进行中)。

列模板成本排障入口 `npm run benchmark:columns:cost` 在 `.generated/wechat-column-cost/<run>/project` 构建六组封签页面，结果写入 `results/wechat-column-cost-runs/<run>/`，默认端口 9508（`WECHAT_COLUMN_COST_PORT` 可改）。公开逐行与列 sparse 各有原生 `setData` 的同模板、同补丁控制；原生两种布局另有仅删除 HIGH/LOW 条件节点的 plain 组。100/1000/5000 行 × 安装/可见单项/范围/隐藏/隐藏单项/隐藏范围/恢复显示七步，一轮预热、三轮正式样本，组顺序轮转。隐藏时全量数组仍保留但行节点撤下；逐步核对独立业务模型、page.data、每行真实 WXML dataset/32px 高度、分支、callback 栅栏、补丁 key 和 JSON 独立重放；汇总前逐值验证同布局的补丁完全相同，范围补丁在全组完全相同。另报 action 到 setData、setData 同步返回、setData 到 callback，原生分段包含共享见证 wrapper。它用于隔离框架调度与原生模板路径，未分别插桩微信内部 diff 和跨线程传输；不作为设备排名或自动阈值。失败运行保留，成功运行删除重复进度快照，旧测量不改写。

列模型对照入口 `npm run benchmark:columns` 在 `results/column-list-runs/<run>/` 保存五组 × 30 场景 × 15 样本的 Node 更新与安装、实际 bundle 和前后哈希；每样本验证业务视图与实际 JSON 补丁独立重放。`npm run benchmark:resources` 现另加 column-list 模式，在三进程显式 GC 下观察安装、heapUsed 和 30 次挂卸，所有列模型句柄也用 WeakRef 校验回收。列表示改变数据契约，原型没有公开响应式行 store/accessor；不作为等功能冷启动、微信渲染或设备内存排名。连续结构操作与卸载回归在 `tests/column-comparison.test.mjs`，补丁校验器回归在 `tests/column-view.test.mjs`；通过 `benchmark:projection:verify` 两种条件运行。旧运行保持各自输入，源码变化后另建结果。

列模型微信入口 `npm run benchmark:columns:render` 在 `.generated/wechat-columns/<run>/project` 构建独立工程，保存到 `results/wechat-columns-runs/<run>/`，默认自动化端口 9444（`WECHAT_COLUMNS_PORT` 可改）。公开逐行/列 sparse/columns/whole 四组、100/1000 行、20 场景、一轮预热和三轮正式样本；逐样本校验初始/最终业务模型、每行 WXML dataset/布局、callback、补丁形状与独立重放，保留封签产物及截图。页面 reset 安装和更新计时都排除 SDK 参数的跨 realm JSON 还原，安装指已加载页面内重置，不是完整应用冷启动。模板用 `listDataAmount[rowIndex]` 读列；本入口的模板没有条件或点击绑定，条件与事件另由 `benchmark:columns:ui` 验收。首次成功运行 [2026-10-13T18-58-17-753Z-7335225f](results/wechat-columns-runs/2026-10-13T18-58-17-753Z-7335225f/README.md) 的 1000 行整列更新比公开逐行少发字节，却有更高 callback 中位数，不能按 Node 排名宣称渲染收益；该慢耗时的来源已由 `benchmark:columns:cost` 定位到模板侧，见下条。报告末段“条件”一词已在生成器更正，历史报告不改。重连须给 `WECHAT_CONNECT=1 WECHAT_SKIP_BUILD=1 WECHAT_PROJECT_PATH=<封签工程>`；输入漂移必须新建工程，成功清理进度快照，失败保留。

窗口 Node 入口 `npm run benchmark:window` 保存到 `results/window-list-runs/<run>/`：四组（公开逐行/公开整表/列 sparse/30 行窗口）× 100/1000/5000 行 × 15 步 × 15 样本，每组三个独立进程，三轮预热。包含安装、窗口内外更新、相邻/跳末尾/十次同步切窗、隐藏/恢复、结构变化与按 key 写入；计时包含重建订阅，另报同步与 callback 时长，不提交时 callback 为 `null`。逐步核对独立模型、mock host 与实际 JSON 补丁重放，并测首屏 JSON 行数/常驻字节、显式 GC 后堆、30 次挂卸和宿主/控制句柄 WeakRef。[首轮成功运行](results/window-list-runs/2026-10-13T19-45-51-776Z-3408fa72/README.md) 的 2700 个正式步骤通过：5000 行窗口首屏 30 行/3267 B、安装 2.799 ms、挂载 heapUsed +1892648 B。窗口组仍保存全部业务数据；JSON 行数不是 WXML 节点，事件 key 写入不是点击，Node 堆不是设备内存。微信窗口化另项验收，入口见下段。

窗口微信入口 `npm run benchmark:window:render` 在 `.generated/wechat-window/<run>/project` 构建封签工程，结果写入 `results/wechat-window-runs/<run>/`，默认起始端口 9496（`WECHAT_WINDOW_PORT` 可改）。启动最多尝试三次（`WECHAT_WINDOW_ATTEMPTS` 可改），每次使用不同端口，失败仅关闭本次新工程并保留尝试记录；重连只尝试一次，不关闭窗口。启动等待不进入性能计时。四组 × 100/1000/5000 行 × 17 步 × 3 正式样本，加一轮预热共 816 次业务模型、范围、真实 WXML dataset/32px 高度、HIGH/LOW 分支、占位高度、订阅数、callback 栅栏和实际补丁重放核对。包含安装、窗口内外更新、显式相邻/跳末尾/十次同步切窗、隐藏/恢复、结构与 key 更新，以及 `wx.pageScrollTo` 驱动并捕获真实 `onPageScroll` 的两个原生滚动场景。程序驱动滚动不是物理触控，key 更新不是点击；固定高度与 30 行窗口是显式业务策略，安装在已加载页面，不是完整应用冷启动。常驻字节取整个原生 page.data，含工具注入的 __webviewId__，报告中位数/min-max并保留原样本；模型、补丁字节和节点数仍严格断言。

[9507 正式成功运行](results/wechat-window-runs/2026-10-13T20-33-16-471Z-d8d6854b/README.md) 完成 612 个正式步骤与 816 次行为核对，SDK exception 0，输入与在线/归档产物前后哈希一致，保留 18 个产物与 16 张截图。5000 行窗口安装 callback 中位数 18 ms / 3273 B，真实节点与绑定均为 30 行；窗口外和隐藏更新 0 提交。此前 [9504 完整采样](results/wechat-window-runs/2026-10-13T20-15-45-533Z-407ccd30/results.json) 在汇总字节断言失败，未执行最终哈希校验；[9505](results/wechat-window-runs/2026-10-13T20-23-47-479Z-6e639c48/run.json) 与 [9506](results/wechat-window-runs/2026-10-13T20-25-48-082Z-428b1caa/run.json) 启动超时，均原样保留失败。一次成功不能证明稳定启动。重连须用 `WECHAT_CONNECT=1 WECHAT_SKIP_BUILD=1 WECHAT_PROJECT_PATH=<封签工程>`，输入变动必须重建。启动诊断命令 `node benchmarks/run-wechat-window-startup-probe.mjs` 只查原生首页与选定页面，`WINDOW_PROBE_ARMS=native-only` 或逗号分隔组名、`WINDOW_PROBE_MINIMAL=1`、`WINDOW_PROBE_SETTINGS_ONLY=1`、`WECHAT_WINDOW_PROBE_PORT` 可配置；结果另写 `wechat-window-startup-probe-runs`，不算性能证据。少量配置缩减后通过不能证明唯一启动根因，详见 [已发生的坑](../.agents/docs/gotchas.md)。

通用绑定编码入口 `npm run benchmark:encoding` 在 `results/encoding-runs/<run>/` 比较相同 harness 下的 eager 与 deferred 运行时：eager 来自 `601ac8b` 父提交的封存源码，夹具哈希和其余被测输入须匹配来源；两组均使用当前固定依赖构建，实际执行并保存归档 bundle。覆盖标量、1000/5000 行、嵌套长字段、背压与 steady，每组每场景三个独立进程各五次正式采样、三轮预热；计时内计数指纹编码，逐样本核对所有写入仍被追踪、单请求在途、最终视图与实际补丁独立重放，跨组读取/提交/字节相同。[正式运行](results/encoding-runs/2026-10-13T20-41-05-247Z-639d492d/README.md) 的 180 个样本通过；5000 行背压 20 次写入编码 20 → 2 次，总耗时 246.58 → 212.24 ms。严格快照仍存在，计数器与 V8/调度噪声未隔离；本测量不覆盖 WXML、设备或列表专用路径。

列模板条件与点击入口 `npm run benchmark:columns:ui` 在 `.generated/wechat-columns-ui/<run>/project` 构建带 `bindtap` 与 `amount >= 20` 分支的独立工程，保存到 `results/wechat-column-ui-runs/<run>/`，默认自动化端口 9495（`WECHAT_COLUMN_UI_PORT` 可改）。四组（公开逐行 / 列 sparse / columns / whole）× 100/1000 行 × 8 场景，逐次校验业务模型、每一行的真实 WXML dataset 与布局、两种条件节点的数量/dataset/尺寸、callback 与在途峰值、补丁 key 形状，并把实际补丁独立重放到独立初始视图。`--conditions-only` 不做任何鼠标输入，非交互环境可跑，报告明确写 `scope: conditions-only` 与 clicks 为 0——条件通过不等于点击通过。完整模式要求**交互终端**：出现 `REAL_CLICK {...}` 后由人在模拟器点击目标行，再输入该 key 确认，四组共 12 次（move / remove / append）；非 TTY 会在入口直接拒绝，把命令交给会吞掉 TTY 的包装器时必须用 `rtk proxy`。[条件矩阵运行 2026-10-13T19-25-33-018Z-fad0c3d7](results/wechat-column-ui-runs/2026-10-13T19-25-33-018Z-fad0c3d7/README.md) 完成 64 次核对；[真实点击中断运行 2026-10-13T19-23-02-405Z-244607c0](results/wechat-column-ui-runs/2026-10-13T19-23-02-405Z-244607c0/run.json) 与被入口拒绝的[非 TTY 运行](results/wechat-column-ui-runs/2026-10-13T19-22-54-446Z-d34430c5/run.json) 原样保留。真实点击依赖 macOS 图形通道，登录会话锁定时所有窗口查询都返回 `cgWindowNotFound`，须等解锁后重跑，不接受 SDK `tap()` 或合成事件替代。

复跑型入口一律写入 `benchmarks/results/<kind>-runs/<run>/`，不再覆盖 `results/` 下的历史报告。已转换的入口：`run-node.mjs`、`run-stress.mjs`、`profile-node.mjs`、`compare-node.mjs`、`compare-scaling.mjs`、`run-projection.mjs`、`run-density.mjs`、`run-list.mjs`、`run-batch-list.mjs`、`run-resources.mjs`、`run-size.mjs`、`run-wechat.mjs`、`run-wechat-render.mjs`、`run-wechat-list.mjs`、`run-wechat-density.mjs`、`run-wechat-column-ui.mjs`、`run-wechat-startup.mjs`、`probe-wechat.mjs`、`wechat-ui-events.mjs`、`summarize-wechat-render.mjs`。

- **运行 id 不复用。** `benchmarks/shared/evidence.mjs` 的 `runPaths()` 生成 `<ISO 时间戳>-<8 位随机>`；`reserveRun()` 用不带 `recursive` 的 `mkdir` 建立运行目录，目录已存在就直接抛错。半截的运行目录也是证据，绝不复用。
- **`run.json` 生命周期。** `reserveRun()` 先写 `{runId, startedAt, state:'running'}`；未捕获异常与正常提前退出会把状态改成 `failed`，附可获取的堆栈与退出码；`SIGINT` / `SIGTERM` / `SIGHUP` 中断时记录 `failed`、信号、原因和结束时间，并保留原信号终止行为；`completeRun()` 写 `complete`，`failRun()` 写 `failed`，收尾时释放信号监听。同一个运行不能结束两次。结果与报告文件用 `{flag:'wx'}` 写入，截图只写本次运行目录。`SIGKILL` 或断电无法执行收尾代码，仍可能留下 `running`，这种半截目录不复用，也不视为有效测量；旧半截运行不回填状态。
- **输入与产物前后验证。** 每个入口在测量前后各算一次 `hashFiles()` / `verifyHashes()`，覆盖被测源码、adapter、构建脚本、锁文件与实际 bundle。测量期间任何一项变化都会抛错。
- **严格的对照门槛。** `benchmarks/shared/comparison.mjs` 的 `validateComparison()` 要求两份报告环境、版本、测量方法、哈希覆盖面与场景集合一致，`src/runtime.ts` 必须真的不同，其余文件必须完全相同；`compare-node.mjs` 用它比较历史归档时会在报告里写明这是历史测量，不是当前工作树的验证。
- **旧报告只记账，不改写。** 与旧归档的哈希漂移逐键记进本次运行的 `baselines`（`archivedBaselines()` / `hashDrift()`），报告正文只列漂移文件名；旧数值与旧哈希保持原样。
- **微信工程封签。** `benchmarks/shared/wechat-evidence.mjs` 先校验构建输入哈希，再往 `miniprogram/app.js` 写一个随机的 `__benchmarkBuild` 标识，并把输入与产物哈希记进工程根目录的 `benchmark-build.json`。连接后 `verifyWeChatBuild()` 断言在跑的 AppService 携带同一个标识；产物快照复制进本次运行目录，构建目录被清掉也不影响后续校验。
- **后续步骤另开运行。** `openRun()` 只按运行 id 或显式路径读取已有运行，从不创建或修改；真实点击与汇总各自新开 `wechat-ui` / `wechat-render-summary` 运行，并记录它们引用的测量运行 id。
- **入口回归。** `npm run benchmark:evidence` 跑 `benchmarks/tests/evidence.test.mjs`：运行 id 不可复用、崩溃/半截/完成三种元数据、三个真实进程信号的失败记录（同进程两个未完成运行均收尾，已完成运行保持字节不变）、严格比较的拒绝面、产物快照独立性与错误构建拒绝、五个微信入口失败时不碰归档、重复成功运行彼此隔离（包含密度矩阵）、成功的密度运行只留 `results.json` 不留中途快照、汇总记录源码漂移并拒绝被改动的快照、UI prepare/verify 链。微信控制流测试用 `benchmarks/tests/fixtures/automator.mjs` 这个协议夹具驱动，夹具数据永不归档。
- **现状核对。** `npm run benchmark:audit` 只读历史报告与各次复跑，保存 `results/evidence-audit-runs/<run>/`：列出输入覆盖、逐键漂移、产物/截图可用性、比较引用及未完成运行。没有哈希的旧文件保留“未知”，不把哈希核对当性能复测。结论与覆盖面见 [性能证据现状](../.agents/docs/evidence-status.md)。

## 结果与范围

- [微信首屏与应用 JS 启动](results/wechat-startup-runs/2026-10-13T17-42-33-080Z-6f0df034/README.md)：native / data / createList / bindList 四组各三次关闭后重开的应用会话，首个页面 1000 行，再在同一应用内 reLaunch 挂载 100/1000/5000 行；12 个应用实例、48 次页面挂载、85 200 个真实 WXML 节点断言、0 个 SDK exception。冷启动 1000 行的 WXML 验证中位数 246/244/259/253 ms，范围 207–294 ms 大幅重叠，本次不构成组间排名；`app.js` 到 onReady 中位数 97/147/167/163 ms。控制器开窗到取回结果 8406–9731 ms 中位数，含编译、连接与 RPC，不用于框架排名。应用计时不覆盖 `app.js` 之前的代码加载、原生进程启动、完整设备冷启动或设备内存。[四组冒烟运行](results/wechat-startup-runs/2026-10-13T17-29-52-320Z-af0d939f/README.md) 与各次失败、被中断的运行保留原样。`npm run benchmark:startup:render` 写新的 `results/wechat-startup-runs/<run>/`。
- [当前 API 生产包体积](results/size-runs/2026-10-13T16-14-53-465Z-89104213/README.md)：基础 Solid/Vue Mini gzip 20843/9856 B，Solid 列表入口 21477 B，全量入口 21655/11265 B。五组使用相同构建选项，保留入口、CJS、gzip、metafile 和源码/实际依赖哈希；二次构建一致、解压一致，VM 验证更新与卸载。全量功能集合不同，保留导出的体积也不是业务 tree shaking、上传包、首屏或 TSX 产物。`npm run benchmark:size` 写新的 `results/size-runs/<run>/`。
- [独立批量入口 Node 对照](results/batch-list-runs/2026-10-13T15-32-23-872Z-6233b301/README.md)：在行投影与路径构造之前，通过显式写入元数据选择 sparse / whole；仅接收标量展示字段，不导出为公开 API。4 组 × 12 场景 × 15 样本，每次独立重放实际 JSON 补丁。原型 sparse 在本次所有测试点的中位数低于原型 whole，自动切换阈值尚未校准。`npm run benchmark:batch` 写新的 `results/batch-list-runs/<run>/`，保留实际 bundle、测试与源码哈希；21 项行为回归纳入 `benchmark:projection:verify`。
- [初始化与资源释放的 Node 证据](results/resources-runs/2026-10-13T15-47-51-486Z-20343f3e/README.md)：`data`、`createList`、`bindList` 三种绑定在 100/1000/5000 行下的安装耗时、callback 完成时间、初始补丁字节、挂载后与释放后的 V8 堆增量，以及连续 30 次挂卸后的堆与 WeakRef 回收。每格 15 样本、3 个进程、显式 GC。结论：挂卸后堆增量不再随轮次增长，30 次 cleanup 各一次、宿主全部可回收；`createList` 的挂载堆增量明显高于通用 `data`，因为它持有行 store 副本。`npm run benchmark:resources` 写新的 `results/resources-runs/<run>/`。行为侧由 `tests/resources.test.mjs` 固定，两种构建条件各 2 项。
- [微信密度与字段大小样本](results/wechat-density-runs/2026-10-13T16-52-30-231Z-a36a8998/README.md)（第 4 项；[首轮 16-23-53](results/wechat-density-runs/2026-10-13T16-23-53-295Z-59937d20/README.md) 保留）：四个页面共用七字段平铺 WXML，无子组件与窗口化。表长 100/1000 × 变化行 1/10%/50%/100% × city 追加 0/128 汉字，每轮 192 个正式样本、256 次模型/全部 WXML 行/callback/实际补丁重放校验、8 张截图。1000 行短字段改全部，公开逐行/整表中位数本轮 45/41 ms；静态字段每行加 384 B 后 118/118 ms。两轮的公开入口排序不一致，不能设通用密度阈值；原型 sparse 在 1000 行场景两轮都低于 whole。`npm run benchmark:density:render` 写新运行；端口由 `WECHAT_DENSITY_PORT` 指定，默认 9443，被占用时需显式换端口重建封签工程。工程有原生首页，SDK 版本比较的 `undefined.split` 错误触发 CLI auto + connect 回退，其他错误保持失败；启动方式与端口记进结果的 `launch` 字段，初始化/导航不在更新计时内。旧失败运行全部保留。
- [Node 实测表](results/node.md)：每项 15 个样本，3 个独立进程，各预热 3 轮、测量 5 轮；进程及场景顺序轮转，中位数及 p10/p90 全部保留。最终数据严格校验在计时之外。复跑 `npm run benchmark:node` 写入新的 `results/node-runs/<run>/` 与 `results/backpressure-runs/<run>/`，不改写本表。
- [Node 原始结果](results/node.json)：记录环境、精确版本、源码/锁文件哈希、各次时间、setData 次数及 UTF-8 字节。
- [优化前后对比](results/optimization.md)：优化前在本机重新运行的 [基线](results/baseline/node.json) 及 [运行时源码](results/baseline/runtime.ts) 已保留。默认 `npm run benchmark:compare` 严格比较这两份历史报告，写入新的 `results/optimization-runs/<run>/`，不验证当前源码与旧报告吻合。比较新报告时显式运行 `node benchmarks/compare-node.mjs <before.json> <after.json>`；环境、依赖、工作负载、adapter、构建与计时规则及调用数/字节都必须可比，不能为通过门槛而放宽检查。`BENCH_RESULTS_DIR` 可指定 Node 报告父目录（相对 `benchmarks/`），其下仍新建运行 id；其他机器需要先建立该机器的基线。
- [背压验证](results/backpressure.json)：100 条券上连续 20 次单项修改，分别排空响应式队列但扣住原生回调，最后释放并验证最终状态。只比较调用数、数据量及在途数，人为回调延迟不作速度排名。
- [成本分段诊断](results/costs.md)：独立的控制组/插桩组，定位 `deep`、严格快照、相等性 JSON 与模拟传输成本。每模式 3 个进程 × 5 次采样，源码未修改；不替代排名。下一轮实施建议见 [性能模型](../docs/performance-model.md)。复跑 `npm run benchmark:profile` 写入新的 `results/costs-runs/<run>/`。
- [扩展三方对比](results/scaling.md)：单项修改扩展到 100/1000/5000 条，同一 Node 计时口径比较 Native、Vue Mini、Solid Mini，并单列预先知道位置的 Native 路径补丁。每项 15 个样本，420 个采样通过最终状态和独立 view 补丁重放校验；原始样本、分位数和哈希见 [scaling.json](results/scaling.json)。该脚本只构建独立的 Node 产物，不写微信项目配置或覆盖原有排名。复跑 `npm run benchmark:scaling` 写入新的 `results/scaling-runs/<run>/`：它只断言“本次测量期间输入与产物未变”，把 `results/node.json` 当作对照写进漂移说明，不再要求旧运行时哈希一致。
- [行投影与数值列实验](results/projection.md)：九组对比，885 个 Node 采样；固定列表的行投影使用相同的七字段校验，比较整页 store 与独立行 store，并增加 Solid/Native 数值列和 Native 路径合并基线。构建前后源码与产物哈希核验；每样本校验最终 host 和实际补丁独立重放。数值列改变视图数据契约，后续已补齐微信模板；实验不支持结构更新、不导出为公开运行时。`benchmark:projection:verify` 同时跑投影、生命周期与归档保护测试，两种条件各一遍。本轮两个 adapter 生命周期源码哈希不同于旧 Node 归档，保留旧数据，不覆盖为新哈希结果。复跑不再改写本报告：`npm run benchmark:projection` 只断言“本次测量期间输入与产物未变”，把 `results/node.json`、`results/projection.json` 的当前哈希与逐键漂移记进 `baselines`，结果写入新的 `results/projection-runs/<run>/`。职责边界见 [性能边界与框架设计](../docs/performance-frontier.md)。
- [列表密集更新交叉点](results/density.md)：公开列表 API 三种提交策略（逐行 `createList.update()`、`createList.replace()`、`bindList` 整表回退）在 100/1000/5000 条 × 1/10%/50%/100% 密度下的中位数、字节与 `setData` 次数，每格 15 样本、3 个独立进程，逐样本重放实际补丁校验独立视图。结论：交叉点落在约 10% 与 50% 之间；`replace()` 在稳定 key 下与逐行更新发出同一稀疏补丁、只多付成本；只有 `bindList` 行身份变化会发整表补丁，字节代价随表长线性增长。该报告结论段曾手写数值，已附勘误；复跑 `npm run benchmark:density` 写入新的 `results/density-runs/<run>/`，不覆盖归档。未测微信渲染与真机。
- [公开列表 API 对比](results/public-list.md)：与三方对比相同的场景、采样和哈希口径，单独测量公开的 `createList` / `bindList`（声明 key 与展示字段，框架维护行订阅与字段路径补丁），并保留 Native 路径合并参照。100/1000/5000 条改单项的中位数为 0.049/0.095/0.149 ms、每次 24–25 B；1000 条改全部、追加、删除、清空仍整表回退，初始化订阅成本单列。全部为 Node 逻辑层与模拟 callback，未覆盖微信渲染、真机和内存。复跑 `npm run benchmark:list` 写入新的 `results/public-list-runs/<run>/`，不改写本报告（含下面的哈希漂移说明）。
- [声明列表微信模拟器验证](results/wechat-list/README.md)：独立工程 `.generated/wechat-list`，只含 `native` 全量对照与 `solid-list` 两页，不改动归档的九组渲染证据。逐步对照业务模型并查询真实 WXML 节点（七字段、金额、选中、数量、分支、正宽高），另在 AppService 内逐字记录每次页面级 `setData` 的 key。1000 行改单项 17 (17–18) ms / 24 B 对 native 80 (67–132) ms / 106772 B；1000 行改全部 99 (85–108) ms / 25639 B 对 native 84 (67–88) ms。每格 3 个样本、单一模拟器，未测真机。`npm run benchmark:list:render` 复跑。
- [微信实际渲染](results/wechat-render/README.md)：九组、264 次模型/真实节点检查、75 次更新（每场景预热 1 次、采样 3 次，顺序轮转）、37 张自动截图和 10 次真实点击。金额、七字段、选中、数量、分支、布局正尺寸和原生 callback 分别校验；首轮与稳定工程复跑原始数据分别保留，控制台另行审计。数值列使用对应 amount property 模板，固定列表实验不当作完整框架排名。
- 微信入口的失败与半截运行留在自己的运行目录（`run.json` 为 `failed`，附堆栈），不再写 `results/wechat-attempt.json`。失败运行不能作为性能结果；`results/wechat-probe.json`、`results/wechat-attempt.json` 只是旧入口的历史文件。

Node 包含响应式调度、快照、真实 JSON stringify/parse 和模拟 setData 回调，不包含跨线程通信及 WXML 渲染。`tab` 仅测逻辑标记更新，组件局部选中只创建一个组件；无变化行包含通用 setImmediate 栅栏开销。Native 按上游发整个变化列表；路径补丁是另一基线，不混用。新增操作的固定数据生成和 concat 在计时内，初始 fixture、reset、校验在计时外。

旧三组模拟器入口使用同一页面和组件模板，记录全局 Page/Component 的 setData 完成，原计划 1 轮预热、5 轮采样，Page.* 预检未能通过，没有有效样本。新九组入口使用相同原始模板衍生节点校验 dataset，数值列另外适配 amount property。`callbackMilliseconds` 是业务 mutation 到最后被跟踪原生回调的时间；`barrierMilliseconds` 另包含两轮 timer/nextTick 静默检查。夹具安装和实际节点查询都在计时外，1 次预热、3 次采样、框架顺序轮转。结果不推导真机排名。

历史三方报告没有测静态文章启动、TSX 编译产物、初始化内存或真机；新增 Node 初始化/内存与当前 API 体积证据见本节的独立运行。旧代表性 API 包大小仅覆盖 Page、Component、signal/ref、memo/computed、store/reactive、ready 和 cleanup，不是框架全量 API。生产构建均使用相同 esbuild/minify/neutral/ES2020 配置。

## 当前实现的含义

Solid Mini 已改成每 binding 独立 effect，store 使用公开的 `deep()` 收集记录级依赖，统一桥接队列在 `onSettled` 合并提交；只改 `show2` 不再重读两份列表。JSON 数据检查、顶层 diff、单个在途请求和最终状态约定保留。归档 Node 对照中的 12 个列表操作中位数都低于同轮 Vue Mini，标记切换仍略慢；该结论属于那份历史测量，不能将本机逻辑层结果推广为所有应用或微信渲染排名。完整解释见 [docs/benchmark.md](../docs/benchmark.md)。
