# 坑

草稿：AI 从仓库现有证据与已发生的失败整理，未经人工确认。每条都是已经付过学费的。

## 微信开发者工具自动化

**SDK performance 时钟可能在相邻读取间回退。** 2026-10-14 的[列布局预热尝试](../../benchmarks/results/wechat-column-layout-runs/2026-10-13T21-25-07-988Z-af294843/run.json) 在首个原生安装样本被 `submitDelayMs >= 0` 拒绝。随后对同一在线页面取原始 trace，观察到 `wx.getPerformance().now` 下的提交前延迟为 -0.022216796875 ms，而 callback 分段仍能相加；这不是负的实际提交耗时。失败尝试不补写该诊断值，不改为成功。新的列布局工程显式选择 `Date.now` 并报告毫秒分辨率，仍拒绝负值，不做钳制或放宽时间断言；[回归](../../benchmarks/tests/column-layout.test.mjs) 令 SDK performance 查询直接抛错，验证选定时钟确实绕开它。共享 driver 的既有默认时钟未改，旧测量保持原状。新 runner 还在校验前保留 pendingSample，失败报告包含触发断言的原始 trace/节点快照，避免只有错误名称无法复盘。

**端口在监听 ≠ AppService 可用。** 工具窗口若卡住，`evaluate` / `callWxMethod` / `currentPage` 会全部超时，但端口仍然接受连接，看起来像 SDK 或代码问题。

- 恢复：先 `cli close --project <项目路径>`，再 `cli auto --project <项目路径> --auto-port 9442 --trust-project`，等约 20 秒，然后用 `automator.connect` 连接同一端口。
- 复跑时用 `WECHAT_CONNECT=1 WECHAT_SKIP_BUILD=1` 连接已有窗口，避免重复构建。
- 细节见 [../solid-mini/benchmarks/README.md](../../benchmarks/README.md)。

**这个工具构建下 SDK 的页面辅助接口不可靠。** `page.data` 为空，`page.$$` 会挂住，拿不到真实节点。渲染校验必须走 AppService 内的 `mini.evaluate(...)`，节点用组件自己的原生 `createSelectorQuery`（`benchmarks/wechat-render-driver.mjs` 就是这么做的）。

**连通端口不等于这次打开的工程可用。** 2026-10-13 复现：`cli close` 旧工程、`cli auto --project <多页工程> --auto-port 9443 --trust-project` 报 `✔ auto`，`automator.connect` 也成功，随后所有 `mini.evaluate` 都在 20 秒超时（`Verify live project build timed out`）。同一时刻用最小原生控制工程重开却能立即返回 `__benchmarkBuild`、真实节点与截图（`benchmarks/results/wechat-probe-runs/`）。因此“探测工程通过”不能推出“被测工程可控”。

- 判别手段：把入口 harness 的 bundle 放进 `node:vm` 里跑（`benchmarks/tests/density.test.mjs`）。5 项夹具、补丁字节与最终视图断言通过，说明问题不在 driver/adapter，而在工具侧的 AppService 通道；不要先把被测代码改“修好”。
- 处理：失败运行照常留在 `results/<kind>-runs/<run>/`（`run.json` 为 `failed`），不写归档。2026-10-14 已跑通原生首页 + CLI auto/connect 的正式密度矩阵，见 [工作清单第 4 项](work-plan.md#4-微信密度验证已取得模拟器样本)；早期阻塞不再是当前状态。

**SDK `launch` 的版本比较和可用连接是两回事。** 本机 SDK 0.12.1 从 `Tool.getInfo()` 取 `SDKVersion`，对缺失值调用 `licia/cmpVersion` 的 `.split()` 而抛 TypeError；同工程可经 CLI auto + `automator.connect` 工作。密度 runner 的 [启动 helper](../../benchmarks/shared/wechat-launch.mjs) 只为该已观察错误回退，保留错误与启动方法、探测 AppService 响应后再验证构建标识。端口占用与普通连接失败不会自动关闭其他工程或触发回退；重连路径不启动窗口。原生首页排障与 SDK 回退一起在正式运行验证，但这不是全应用冷启动测量。

**窗口工程的配置是 AppService 启动排障的疑点，原生控制通过仍须逐工程验证。** 窗口验证在 9497/9498/9500 上反复探测超时，而 [9499 原生控制](../../benchmarks/results/wechat-probe-runs/2026-10-13T20-07-10-758Z-01a79d86/wechat-probe.json) 的标识、WXML 与截图通过。独立诊断仅保留原生首页：原配置在 9501 [失败](../../benchmarks/results/wechat-window-startup-probe-runs/2026-10-13T20-11-41-302Z-f11a497b/startup.json)，缩减配置在 9502 [通过](../../benchmarks/results/wechat-window-startup-probe-runs/2026-10-13T20-13-49-654Z-66192114/startup.json)，只将 setting 改为 `{es6:true}`、保留标题和样式在 9503 [通过](../../benchmarks/results/wechat-window-startup-probe-runs/2026-10-13T20-14-59-851Z-23c737a8/startup.json)。移除显式 `minified:false` 后完整四页工程在 9504 完成所有行为采样，随后汇总另因下述字节断言失败；相同配置的 9505 [新运行](../../benchmarks/results/wechat-window-runs/2026-10-13T20-23-47-479Z-6e639c48/run.json) 再次探测超时。因此配置不是已经证明的根因或通用修复，工具启动仍不稳定；诊断不计性能结果。入口见 [run-wechat-window-startup-probe.mjs](../../benchmarks/run-wechat-window-startup-probe.mjs)，每次另开运行；SDK 在返回连接前失败可能遗留不可访问的 socket，失败记录写完后入口退出，避免空等。

**SDK 的嵌套操作参数也必须在页面内归一化。** 列模板的 [首次运行](../../benchmarks/results/wechat-columns-runs/2026-10-13T18-53-35-010Z-9d18615f/results.json) 在 append 的严格 JSON 快照中报 `Data bindings accept only plain objects and arrays`：SDK 传入行的 prototype 不等于页面的 `Object.prototype`，只有顶层字符串/数值参数的更新没有暴露此问题。页面内 `JSON.parse(JSON.stringify(operation))` 后另建 [成功运行](../../benchmarks/results/wechat-columns-runs/2026-10-13T18-58-17-753Z-7335225f/README.md)，不能因此放宽运行时对非普通对象的拒绝。归一化是 harness 成本，应在 mutation 和安装计时之前做；[column-driver.test.mjs](../../benchmarks/tests/column-driver.test.mjs) 用 VM 与宿主的不同 realm 固定此边界。密度 reset 同步调整了计时边界，旧密度安装时间仍包含归一化，历史数值不重写。

**CLI 关闭成功不表示旧端口立即释放，重试必须有自己的端口。** 首屏入口先用同端口重试，[失败运行](../../benchmarks/results/wechat-startup-runs/2026-10-13T17-22-29-511Z-0429b617/startup.json) 的 data 第一次探测超时后，后两次只报端口占用；之后按轮次、组和尝试分配端口，[四组冒烟运行](../../benchmarks/results/wechat-startup-runs/2026-10-13T17-29-52-320Z-af0d939f/README.md) 完成了 16 次页面验证，data 第二次、createList 第三次成功。因此“失败后换端口”修复重试控制流，不证明工具首次启动已经稳定，也不能把失败尝试或开窗耗时藏起来。SDK launch 在这次运行的部分重试中能成功，缺失版本的错误并非每次启动必然出现。

**首屏验证必须同时等 onReady 与首次提交 callback。** 框架的首次响应式提交可能晚于 onReady；单独等 ready 会把空视图当首屏。反之，仅 callback 完成也不能代替生命周期就绪。[首屏 driver](../../benchmarks/wechat-startup-driver.mjs) 等两道条件后才查询真实 WXML，[测试](../../benchmarks/tests/startup.test.mjs) 对四组分别覆盖两种到达顺序和重复 callback。查询结果的终点包含查询成本，因此与 onReady 和 callback 分开报告，不称为精确首帧。

**渲染 tracker 统计的是页面 + 组件两边的提交。** 想证明“框架发了哪条补丁”时，不要拿 tracker 的计数当索引去配对页面级提交——分支挂载时组件会额外提交，索引对不上，症状是“找不到补丁见证”。页面级见证要单独在 `page.setData` 上包一层，两者分开记录。

**屏幕会话锁定时，所有 GUI 查询都会失败，看起来像通道坏了。** 2026-10-14 复现：微信开发者工具与访达的 `cua.getApp(...)` 都返回 `cgWindowNotFound`，而工具进程、AppService RPC 与 `mini.screenshot` 全部正常，容易误判为电脑操作插件故障或把失败归到被测代码。根因是登录会话已锁定——`ioreg -n Root -d1 -a` 中 `CGSSessionScreenIsLocked` 为 `true`，此时 WindowServer 不向其他进程暴露任何窗口。

- 判别：先看这一项，再看应用名。锁定状态下窗口查询对**每个**应用都失败，解锁后同一调用立即恢复。
- 处理：需要真实鼠标/键盘输入的验收（列模板 `REAL_CLICK` 提示等）只能等解锁后重跑；不要用 SDK `tap()`、合成事件或改断言绕过真人交互门槛，也不要把被中断的运行改写成成功。[真实点击中断运行](../../benchmarks/results/wechat-column-ui-runs/2026-10-13T19-23-02-405Z-244607c0/run.json) 保留原状。
- 无关项：屏幕锁定不影响 SDK/CLI 驱动的 `mini.evaluate`、`mini.screenshot`、`callWxMethod` 这类走 AppService 的通道，所以条件矩阵与截图仍能在锁屏时完成。

## 基准与证据

**期望值必须在夹具变动前取。** 断言块里读 `expected.listData.length`，此时前面的步骤已经把夹具清空，比较对象变成 0；这类失败看起来像框架 bug，其实是 harness bug。把行数之类的快照在对应步骤当场存下来。

**后台 shell 起的测量会随会话退出被杀。** 用 `caffeinate ... &` 这类一次性 shell 后台启动的首屏运行，在会话退出后被终止，只留下 `run.json: running`、部分样本和 `progress.json`（[中断运行](../../benchmarks/results/wechat-startup-runs/2026-10-13T17-40-23-557Z-bcd54c56/)）。微信测量必须跑在持续存在的会话里；中断目录按归档规则保留、绝不复用，也不补写成成功状态、不从中提取性能结论。

**同一夹具与模板的截图会逐字节相同。** 四组首屏工程都用 1000 行优惠券夹具和同一份 WXML，四张 `*-cold.png` 的 SHA-256 完全一致，而且从冒烟运行到正式运行都一样。截图相同既不是“连错了窗口”的证据，也不是“四次不同渲染”的证据：窗口身份靠工程里的 `__benchmarkBuild` 标识、断言过的新应用实例 id 与逐样本 WXML 断言，截图只证明该次会话确实渲染出了内容。要区分不同组时，得让夹具或模板真的不同。

**归档证据只增不改。** `benchmarks/results/` 下已有的 `wechat-render*`、`node*`、`scaling`、`projection` 都绑定各自的源码哈希，不能覆盖或重新标记。新的 harness 另建 `.generated/<name>` 与 `results/<name>/`；例如声明列表的模拟器验证就独立在 [wechat-list](../../benchmarks/results/wechat-list/README.md)。

**复跑型 harness 写 `<kind>-runs/<run>/`，不写回归档。** `benchmarks/shared/evidence.mjs` 的 `runPaths()` 给每次运行分配时间戳 + 随机后缀的 id，`reserveRun()` 直接 `mkdir` 而不带 `recursive`，已存在的运行目录会让它抛错——故意如此，运行目录即使是半截的也算证据，绝不复用。所有复跑入口（node、backpressure、costs、optimization、scaling、projection、density、public-list、wechat、wechat-render、wechat-list、wechat-probe、wechat-ui、wechat-render-summary）都已按这个约定写入 `results/<kind>-runs/<id>/`，结果与报告文件带 `{ flag: 'wx' }`，截图只写本次运行目录。旧入口把结果写在 `results/wechat-probe.json`、`results/wechat-attempt.json`、`results/wechat-render/results.json`（连同同名截图）的做法已废止，那些文件只作为历史留在原地。

**失败和半截运行也要留下记录。** `reserveRun()` 先写 `run.json`（`state: 'running'`），未捕获异常与提前退出把它改成 `failed` 并附堆栈与退出码，`completeRun()` / `failRun()` 收尾，同一个运行不能结束两次。2026-10-14 修补已付过代价的中断缺口：`SIGINT` / `SIGTERM` / `SIGHUP` 不会触发原有 `exit` 收尾，现在直接记录失败、信号、原因和结束时间，再按原信号终止；已完成运行释放监听。`SIGKILL` 与断电仍不能收尾，历史半截目录保留原状。证据是 [evidence.test.mjs](../../benchmarks/tests/evidence.test.mjs) 的真实子进程测试，三个信号分别验证同进程两个未完成运行都收尾、已完成运行字节不变。四类微信入口在没有工具环境时也必须留下 `failed` 运行而不是静默改写归档，这一点由同文件的协议夹具固定。

**连上的窗口不等于跑的是这份产物。** 微信工具会复用已打开的项目，`WECHAT_CONNECT=1` 重连时本地路径看着对、`miniprogram/app.js` 其实可能是上一轮构建的。现在构建时往 `app.js` 写一个随机 `__benchmarkBuild` 标识并把输入/产物哈希记进工程根目录的 `benchmark-build.json`，连接后断言在跑的 AppService 携带同一标识；产物快照复制进运行目录，构建目录被清掉也能回查。`WECHAT_SKIP_BUILD=1` 必须显式给出 `WECHAT_PROJECT_PATH`，不允许“跳过构建但随手用默认目录”。

- **改了 harness 就重连不上旧工程。** 封签记录的是构建时的输入哈希，`prepareWeChatProject()` 在重连时仍逐项校验。只要后来改动 `benchmarks/run-wechat-density.mjs` 或 `benchmarks/shared/wechat-launch.mjs` 这类被记入输入的文件，旧工程就会以 `deepStrictEqual` 输入漂移失败——这是归档保护按设计工作，不是可以绕过的故障。要跑新报告就用新构建新封签；旧工程与旧运行保持原样，不要为了重连把哈希或输入清单改掉。

**后续步骤只读已有的运行。** 真实点击与摘要各自新开运行，用 `openRun()` 按运行 id 或显式路径读取测量运行——它只解析 `run.json`，调用方检查状态与内容，从不修改源运行。这样一次点击链的 `prepare`/`verify` 与它引用的测量都能各自独立复查。

**报告正文里的数字必须由同一次的数据算出。** 第一版 density runner 把 `0.133 ms` / `10.206 ms` / `20–40 倍` 写死在模板字符串里，和它自己输出的 JSON 对不上（实际约 `0.18` / `10.34 ms`，字节比随密度在 `4.1×` 到 `21515×` 之间）。错误只留在归档报告里，不会有人自动发现。现在结论段一律从 `summary` 现算。

**整个原生 page.data 的字节数不是跨页面实例的不变量。** [窗口汇总失败运行](../../benchmarks/results/wechat-window-runs/2026-10-13T20-15-45-533Z-407ccd30/results.json) 完成 612 个正式步骤与 816 次行为核对，SDK exception 为 0，随后在 `retainedViewBytes` 的样本相等断言失败。AppService 检查发现开发者工具注入 `__webviewId__`；编号从一位变成两位，100 行 bindList 常驻 JSON 从 10733 B 变成 10734 B，而补丁仍为 10715 B。修复只将完整宿主 JSON 的汇总改为中位数/min-max，保留每个原始值；模型、补丁字节、节点和绑定数继续严格核对，不能因此放宽正确性门槛。失败运行保持失败，新源码须重建、封签并另跑。

**报告标题与结论不得超出这次运行真正做的范围。** 同一入口可以有不同覆盖面的模式：列模板 runner 的 `--conditions-only` 不产生任何鼠标输入，报告必须写明 `scope: conditions-only` 与 clicks 为 0，不能把“条件分支通过”写成“点击通过”。反过来，历史 [列渲染报告](../../benchmarks/results/wechat-columns-runs/2026-10-13T18-58-17-753Z-7335225f/README.md) 末段曾用“条件”描述当时并没有条件分支的模板，属于同一类越界，生成器已更正、历史报告原样保留。写报告时按 `scope` 与实测断言生成措辞，不用更漂亮的说法覆盖实际覆盖面。

**同一入口的排序不会跨运行保持。** 密度两轮成功运行的公开逐行与公开整表在短字段上都是整表略低（48/44、45/41 ms），长字段却从 49/148 变成 118/118 ms —— 排序翻转，min-max 也大幅重叠；原型 sparse/whole 在 1000 行方向一致，但 100 行改全部本轮反成 8 比 7 ms。结论只能限定到“哪一轮的哪一格”，不能继承上一轮的分界或据此拟合阈值；每轮都要从自己的 `summary` 现算，并写清运行 id。

**中途快照在完成的运行里是重复数据。** density runner 每格写一次 `progress.json`，整轮原始补丁很大：一轮 17.75 MB 的 `progress.json` 与 `results.json` 只差 `state` 和末尾 8 KB 的 `summary`。留着它会把归档翻倍，所以运行成功时删除中途快照，失败时保留作排障；两次已完成的运行按同一规则去掉 `progress.json`，`results.json` 未被改动。`run-wechat-render.mjs` / `run-wechat-list.mjs` 有同样的残留，别把它们的中途快照当成必须归档的证据。

**审计器必须识别新报告名。** `audit-evidence.mjs` 的白名单先前遗漏 `batch-list.json`、`resources.json`、`size.json` 和 `startup.json`；运行状态虽被收录，报告自身的输入与产物却没检查。现已补齐四类并用临时目录验证报告/产物都入账；新增入口时同时维护此覆盖，不能把“发现 run.json”当成“核对了测量”。

**截图哈希的字段形状也要被审计器覆盖。** 旧渲染报告用 `sha256`，密度报告用 `[file]`，首屏报告用 `hashes[file]`；只读第一种会把另外两种的完好截图误报为漂移。审计器兼容三种已有形状，优先采用显式 `sha256`；无哈希的截图为 `not recorded`，不算匹配或漂移。`benchmarks/tests/audit-evidence.test.mjs` 覆盖三种匹配格式、已改变文件、缺失文件与未知哈希；报告表也单列截图可用性。早期错误审计快照保留，修复后另建快照。

**改 `package.json` 会让旧报告哈希对不上。** 报告记录的是测量那一刻的源码哈希；新增一个 npm script 就会让 `package.json` 那一条失配（`public-list.json` 与 `projection.json` 都各中过一次，`package.json` 已从 `f728392e…` 走到 `3163c854…`）。正确做法是在报告里写明漂移范围，而不是偷偷重算哈希；被测源码与 bundle 没变时，结论仍然成立。

**不要拿旧报告当断言的锚。** `benchmarks/run-projection.mjs` 原来在测量前断言当前 `src/runtime.ts`、`src/index.ts` 等文件与 `results/node.json` 记录的哈希一致；`lists` API 落地后这两个文件已变，该断言必然抛错（2026-10-13 复现：实际 `4aa88f6b…` 对记录 `b93bc878…`）。现在改成把旧报告当对照：记录它们当前的文件哈希与逐键漂移（JSON 的 `baselines`），报告正文只列出漂移文件名，然后写进新的 `results/projection-runs/<run>/`。断言只保留“本次测量期间输入与产物没变”这一段。

- 处理只有两种：明确重跑该报告并当作新证据，或在报告里写明漂移范围。不要只把哈希改成新值。
- 仅脚本、注释这类改动（被测源码与 bundle 未变）不动结论；`src/` 变了，旧报告的结论就不再自动继承。
- 漂移方向不统一，要逐报告看：`node.json` / `projection.json` 的 `src/runtime.ts`（`b93bc878…` → `4aa88f6b…`）与 `src/index.ts`（`55eebe41…` → `3fbe141e…`）已变，另有 harness 漂移；`public-list.json` 已记录的被测源码仍匹配，漂移的是 `package.json` 与 `benchmarks/run-list.mjs`。不要把“已记录的源码匹配”扩写成“整份证据已经是当前复测”。

## 运行时约定

**`update(key, patch)` 不能改 key。** 补丁里出现 key 字段会被同步抛错，提示改用 `replace`；列表的结构变化一律走 `replace` / `append` / `remove`。

**`replace()` 不是“发一张整表”。** key 稳定时 `createList.replace()` 复用已有行 store，只有真正变化的行进入补丁——字节数与逐行 `update()` 完全相同，却要多付“把每行快照重新写回 store”的校验与赋值成本。5000 条改全部：`update` 循环 46.670 ms，`replace` 61.852 ms，两者都发 132641 B 稀疏路径。想发真正的整表补丁，目前只能靠 `bindList` 的行身份变化回退（同一场景 14.137 ms / 538047 B）。证据见 [密集更新交叉点](../../benchmarks/results/density.md)。

- 这个行为由回归测试固定：`tests/list.test.mjs` 的 "same-key replacement reuses subscriptions and new objects stay input-isolated" 断言 `replace()` 之后只发变化的行路径。

**声明名会冲突。** `data`、`lists`、methods 与宿主已有的属性、以及 `setData` / `onLoad` 这类保留名不能重名，运行时在 setup 阶段直接抛错（保留名列表在 `src/runtime.ts`）。重复 key 在 `createList` 中同样直接抛错。

**非法输入同步抛错，之后仍能恢复。** 非法行、非法 key、非法补丁值当场抛出，后续合法更新照常提交——写业务代码时不要用 try/catch 把它当成致命状态。

**声明列表强于稀疏修改，不等于密集更新也快。** 改全部仍要逐行跑 effect 并读取声明字段，实测慢于原生整列表；模拟器里挂载组件另有组件级提交。要评估密集场景，见 [../solid-mini/benchmarks/results/public-list.md](../../benchmarks/results/public-list.md) 与 [wechat-list](../../benchmarks/results/wechat-list/README.md)。
