# 性能证据现状

AI 核对与整理，未经人工确认。所有耗时都属于它们链接的测量，不因源码匹配而成为新测量。需要当前结果时另跑对应入口；跨版本严格比较必须通过可比性门槛。

## 当前结论

公开 `createList` / `bindList` 的稀疏字段补丁、结构回退与生命周期已有行为测试和独立 Node / 微信模拟器证据。独立批量入口已有 21 项行为测试和 720 样本 Node 对照，见 [工作清单第 3 项](work-plan.md#3-密集更新批量入口)。微信密度与字段大小现已取得 192 个正式样本和 256 次模型/WXML/补丁重放校验，见[第 4 项](work-plan.md#4-微信密度验证已取得模拟器样本)。初始化、资源释放与真实 WXML 首屏已有证据：Node 的初始化耗时、显式 GC 后堆增量与 30 次挂卸，以及开发者工具模拟器上 12 个应用实例、48 次页面挂载的首屏与应用 JS 启动，见[第 5 项](work-plan.md#5-初始化内存资源释放node-与微信首屏已测)。通用绑定的重复编码已减少并有行为测试；当前基础、列表与全量 API 包体积已独立测量（第 6 项）。列模型已有 Node、堆、模拟器平铺 WXML/callback 与条件矩阵（64 次 `--conditions-only` 核对）证据；可见窗口已有行为、Node 性能/堆/回收及微信模拟器正式成功报告（612 个正式步骤、816 次行为核对）。仍未验收：自动阈值与公开化、`app.js` 之前的代码加载与完整设备冷启动、设备内存与真机、列模板真实点击（受会话锁定阻塞）、物理触控、动态行高、TSX。微信工具稳定性与控制台审计也不能由节点校验或协议夹具替代。

第 1 项归档保护实现提交为 `a9d63f332b32d92d51b6381ca53307a09d86fe6f`。复跑入口、运行生命周期、严格比较与微信封签的约定见 [基准说明](../../benchmarks/README.md#运行目录与归档保护)；具体工作顺序见 [work-plan.md](work-plan.md)。

2026-10-14 列模型进度：`130c5ac` 已提交独立列原型与 18 项行为测试。五组 × 30 场景的 [2250 样本 Node 对照](../../benchmarks/results/column-list-runs/2026-10-13T18-40-27-244Z-7298a9cd/README.md) 和 [四模式资源测量](../../benchmarks/results/resources-runs/2026-10-13T18-41-28-786Z-c91c2cfc/README.md) 都有实际产物和前后输入哈希。提交 `be3be56` 增加 [240 样本模拟器运行](../../benchmarks/results/wechat-columns-runs/2026-10-13T18-58-17-753Z-7335225f/README.md)，共 320 次业务模型、WXML dataset/布局、callback、补丁形状与独立重放校验。1000 行改全部金额，公开逐行 37 ms / 25639 B，列 columns 58 ms / 2768 B：Node 密集更新收益没有在本轮模拟器上变成 callback 收益。模板没有条件/事件绑定，报告末段“条件”措辞过度，当前生成器已修正、旧报告不改；这一项 runner 文字漂移不构成被测运行时变化。跨 realm 参数与完整渲染场景的补充回归进入实验套件，开发/默认各 107/107。本次平铺运行不覆盖条件；后续条件证据见下段，真实点击与设备仍缺；原型没有公开响应式行 store/accessor，不能当作等功能冷启动或设备排名。对应契约与剩余验收见 [第 6 项](work-plan.md#6-通用模式与后续优化进行中)。

2026-10-14 列条件矩阵与窗口原型（提交 `d3a679f`）：行视图模板新增 `columnTap` 绑定与 `amount >= 20` 的 HIGH/LOW 分支，驱动新增 `columnUiArm` / `columnUiSnapshot` / `columnTap`。[条件矩阵运行](../../benchmarks/results/wechat-column-ui-runs/2026-10-13T19-25-33-018Z-fad0c3d7/README.md) 为四组 × 100/1000 行 × 8 场景 = 64 次核对，逐次断言业务模型、每行真实 WXML dataset 与布局、两种条件节点的数量/dataset/尺寸、callback 与在途峰值、补丁 key 形状并独立重放实际补丁；61 个已记录输入、18 个产物与 4 张截图全部匹配，SDK exception 0，报告写明 clicks 为 0。真实点击模式仍需交互终端，[中断运行](../../benchmarks/results/wechat-column-ui-runs/2026-10-13T19-23-02-405Z-244607c0/run.json) 与被拒绝的非 TTY [运行](../../benchmarks/results/wechat-column-ui-runs/2026-10-13T19-22-54-446Z-d34430c5/run.json) 都按归档规则保留；2026-10-14 定位到会话锁定（`CGSSessionScreenIsLocked` 为真，所有 `cua.getApp` 返回 `cgWindowNotFound`），解锁前该门槛不可完成，也不以 SDK `tap()` 替代。窗口原型 [window-list.mjs](../../benchmarks/experimental/window-list.mjs) 与 [9 项行为测试](../../benchmarks/tests/window-list.test.mjs) 只覆盖行为（窗口内订阅与补丁、窗口外更新不提交、隐藏时 detach、快速滚动收敛、结构变化、失败修复、卸载后失效），行为阶段的提交尚无性能或微信模拟器数字；后续 Node 证据见下段。

2026-10-14 窗口 Node 性能与资源：[独立运行](../../benchmarks/results/window-list-runs/2026-10-13T19-45-51-776Z-3408fa72/README.md) 四组 × 三个表长 × 15 步 × 15 样本，2700 个正式步骤与预热均核对完整模型、mock host、范围元数据与实际 JSON 补丁独立重放。5000 行窗口安装 2.799 ms / 3267 B，投影与绑定均 30 行；公开逐行/整表/列 sparse 为 27.089/12.952/9.954 ms、537969/537969/492988 B。相邻切窗、跳末尾、十次同步切窗和恢复显示为 0.260/0.264/0.525/0.249 ms；窗口外与隐藏更新 0 提交，callback 耗时标为 `null`。5000 行窗口挂载 heapUsed 增量 1892648 B，仍包含完整业务模型；全部 1080 个宿主与 1080 个控制句柄 WeakRef 可回收。安装、重建订阅和恢复显示都在计时内；这些是生产 Node + JSON/callback mock，JSON 行数不等于真实 WXML 节点，堆不是设备 RSS，显式事件 key 写入不是鼠标点击。完整数字与验收边界见 [第 6 项](work-plan.md#6-通用模式与后续优化进行中)，微信窗口化的整体成功门槛仍未通过，后续尝试见下段。

上述内容已在提交 `d3a679f84cd8cd95b9167e367ac986b3228bb1e1` 落盘，[提交后干净工作树快照](../../benchmarks/results/evidence-audit-runs/2026-10-13T19-38-13-633Z-f23b72ff/README.md) 覆盖 61 份报告：条件运行 61 项输入、18 个产物与 4 张截图全部匹配；两个失败/被拒的列 UI 运行按原状态列出。同一快照显示列渲染正式运行（18-58）的 56 项已记录输入里 4 项 harness 漂移：`benchmarks/adapters/column-comparison.mjs`（新增 `tapBenchmark`）、`package.json`（新增脚本）、`benchmarks/build-wechat-columns.mjs` 与 `benchmarks/run-wechat-columns.mjs`（UI 入口）。被测运行时、四组模板与 18 个产物未变，`tapBenchmark` 只新增入口、不改已有更新路径，因此旧回调数值仍然成立，但不回填旧的哈希或结论。

2026-10-14 微信窗口验证尝试：[9504 完整采样](../../benchmarks/results/wechat-window-runs/2026-10-13T20-15-45-533Z-407ccd30/results.json) 的 612 个正式步骤、816 次模型/范围/真实 WXML 与分支/布局/绑定/callback/实际补丁重放通过，SDK exception 0，首次安装 100/1000/5000 行都只渲染与绑定 30 行，隐藏归零。随后汇总把整个原生 page.data 的字节数当不变量，因开发者工具 __webviewId__ 位数不同失败，未执行最终哈希校验；该运行保持失败，不能摘取耗时作为正式性能结论。汇总修复为中位数/min-max，保留原样本；9505/9506 新封签运行在启动探测超时，正式成功报告待取得。原生控制与配置诊断只作排障证据，见 [gotchas.md](gotchas.md)，不证明启动稳定或真机可用。驱动/独立校验器进入实验套件，开发/默认各 128/128，公开检查各 49/49、类型与示例通过。

2026-10-14 微信窗口正式成功：[9507 新运行](../../benchmarks/results/wechat-window-runs/2026-10-13T20-33-16-471Z-d8d6854b/README.md) 一次启动，612 个正式步骤、816 次行为核对、最终输入与在线/归档产物哈希验证均通过，SDK exception 0，18 个产物与 16 张截图保留。5000 行窗口安装 callback 18 ms / 3273 B、真实 WXML/绑定均 30 行，公开逐行安装 532 ms / 539384 B、5000 行；窗口外与隐藏更新 0 提交。隐藏/恢复、原生程序滚动、结构变化与显式 key 更新的验收详见报告。此前失败均保留，不因新成功回填；物理点击/触控、动态行高、设备与全应用冷启动仍未测。

2026-10-14 通用绑定长链路编码量化：[六场景双臂运行](../../benchmarks/results/encoding-runs/2026-10-13T20-41-05-247Z-639d492d/README.md) 180 个正式样本通过，eager 封存来源为 `da2403ab3b6a487348ce6ba8247231092dd257d2`，其余被测输入与依赖相同，通过严格比较；每个样本核对完整追踪、最终数据与独立补丁重放，两个臂读取/提交/字节一致。5000 行背压 20 次写入编码 20 → 2 次，总耗时中位数 246.58 → 212.24 ms，编码耗时 37.96 → 3.61 ms；steady 同为 20 次编码，本轮未见退化。两个实际执行 bundle 保存在结果目录并前后封签。严格快照仍然存在，未独立隔离快照/GC/计数器成本，不覆盖列表专用路径、WXML 或设备。

## 历史报告的覆盖面

2026-10-13 逐报告核对输入哈希。这里只概括漂移类别，完整文件名与哈希由 `npm run benchmark:audit` 的独立快照保存；后续修改会让这个快照成为历史，不能把它的无漂移结论一直继承。

| 报告 | 与核对时工作树的关系 | 如何使用 |
| --- | --- | --- |
| [原始 Node](../../benchmarks/results/node.json)、[基线](../../benchmarks/results/baseline/node.json)、[第一次优化](../../benchmarks/results/first-optimization/node.json) | `runtime.ts`、`index.ts` 与构建/runner/worker 已漂移；没有记录实际 bundle 哈希 | 历史三方与优化前后结果，不能描述新增列表 API |
| [优化摘要](../../benchmarks/results/optimization.json) | 自身没有输入哈希，引用上述基线与优化后报告 | 历史比较摘要，沿引用检查可比性，不当作另一次测量 |
| [成本诊断](../../benchmarks/results/costs.json) | `runtime.ts`、`index.ts` 与诊断 runner 已漂移 | 通用整字段模式的历史成本定位；新诊断另开 `costs-runs` |
| [扩展对比](../../benchmarks/results/scaling.json) | `runtime.ts`、`index.ts` 与 runner 已漂移 | 历史规模与 Native 路径参照，不从旧哈希推出当前结果 |
| [固定列表投影](../../benchmarks/results/projection.json) | 运行时、manifest、runner、两个 adapter 生命周期源码已漂移 | 历史固定形状实验，不能当作公开列表 API 或当前生命周期复测 |
| [公开列表 Node](../../benchmarks/results/public-list.json) | 已记录运行时、adapter、工作负载与锁文件匹配；manifest 和 runner 已漂移 | 公开 API 的历史首轮结果；新入口复跑另开 `public-list-runs` |
| [密度](../../benchmarks/results/density.json) | 已记录运行时、adapter、工作负载与锁文件匹配；manifest 和 runner 已漂移 | 三种公开更新入口的历史 Node 对照；微信阈值尚未测定 |
| [九组微信](../../benchmarks/results/wechat-render/results.json)、[首轮](../../benchmarks/results/wechat-render-first/results.json) | 运行时与构建/runner 已漂移 | 历史 WXML 功能、点击与 callback 证据；不覆盖新的公开列表 API |
| [公开列表微信](../../benchmarks/results/wechat-list/results.json) | 已记录运行时、adapter 与模板匹配；构建/runner 已漂移 | 独立模拟器首轮证据，不代表新封签入口已在微信实际复跑 |
| [旧背压](../../benchmarks/results/backpressure.json)、[旧尝试](../../benchmarks/results/wechat-attempt.json)、[旧控制项目](../../benchmarks/results/wechat-probe.json) | 未记录输入哈希；失败或控制项目也不是性能测量 | 来源覆盖面未知，不能写成“无漂移”；失败不能计入有效样本 |

原报告没有记录的文件仍是未知覆盖面。`package.json` 的漂移不能只凭 hash 推断为依赖变化；锁文件、adapter、构建方式需要分别看。旧产物通常位于被忽略的 `.generated/`，本机可用且哈希匹配不等于它们已经入库。新微信入口把产物快照放在结果目录，解决后续清理导致摘要无法验证的问题。

## 独立复跑与核对

- 入口修复时的成功 Node / 背压 / 扩展 / 成本复跑链接在 [work-plan.md](work-plan.md#1-基准入口与归档保护)。它们绑定各自输入；后续新增脚本和证据 helper 收尾已形成 manifest / harness 漂移，已记录运行时仍匹配。
- `optimization-runs` 默认是重新计算历史比较，并未重新测量当前代码。环境、版本、方法、哈希覆盖面和场景集合要一致，运行时必须真的不同，其余输入须相同，调用数与字节也须相同。
- 第一次运行目录格式的 projection / density / public-list 证据早于 `run.json` 生命周期落地；缺少状态文件不补造成功状态，也不改写旧目录。
- `npm run benchmark:audit` 只读测量和当前输入，另建 `evidence-audit-runs/<run>/`。`audit.json` 保存已读文件的 SHA-256、漂移分类、产物/截图是否存在与匹配、比较引用和失败运行元数据；读取期间变化会失败。未记录的哈希标为未知，只有失败元数据而没有测量的运行也会列出。
- 核对器的回归在 `benchmarks/tests/audit-evidence.test.mjs`，覆盖未知来源、缺失产物、运行时漂移、失败元数据、读取期间输入变化，以及不把产物内 JSON 误作测量。完整实验与证据回归：`npm run benchmark:projection:verify`。
- 核对器已补齐 `batch-list.json`、`column-list.json`、`window-list.json`、`encoding.json`、`resources.json`、`size.json` 与 `startup.json` 的识别。早期快照只列出了部分运行的状态，遗漏报告自身的输入和产物；旧快照保留原样，新核对验证完整覆盖，启动诊断仍不计为性能测量。
- [列模拟器提交后的干净工作树快照](../../benchmarks/results/evidence-audit-runs/2026-10-13T19-09-30-532Z-b6af50a3/README.md) 在 `ae9466433a38dbdad27ebdc7f830724988caf4c0` 上覆盖 59 份报告。列模拟器成功运行的 18 个产物和 4 张截图匹配；56 个已记录输入中的唯一漂移是 runner 的报告措辞修正，不代表新的性能测量。首次失败运行也纳入清单。
- [首屏提交后的干净工作树核对快照](../../benchmarks/results/evidence-audit-runs/2026-10-13T18-01-47-524Z-89d0f8a7/README.md) 在 `2b6696ec3f252f9c6c8d79e5531acd99e7ddef92` 上覆盖 53 份报告，正式首屏运行的 50 个已记录输入、24 个产物和 4 张截图均匹配。截图哈希兼容旧 `sha256`、密度 `[file]` 与首屏 `hashes[file]`；未记录哈希仍是未知，不误报为漂移。提交前的 [17-59-36 快照](../../benchmarks/results/evidence-audit-runs/2026-10-13T17-59-36-195Z-22d9c96d/README.md) 与此前 [17-56-59 快照](../../benchmarks/results/evidence-audit-runs/2026-10-13T17-56-59-322Z-920da51e/README.md) 中的误报保留，不倒填修正。

## 仍需取得的证据

第 4 项已取得两次成功的 [微信密度样本](../../benchmarks/results/wechat-density-runs/2026-10-13T16-52-30-231Z-a36a8998/README.md)（[首轮](../../benchmarks/results/wechat-density-runs/2026-10-13T16-23-53-295Z-59937d20/README.md) 保留）。长静态字段使整表更新成本上升；原型 sparse 的中位数在 1000 行场景两轮都低于 whole，但公开逐行与整表的排序在两轮之间翻转，100 行改全部本轮还有 1 ms 反转，因此继续保留显式策略与成本注入，不把公开逐行入口或 Node 交叉点固化为一个通用百分比，也不从两轮的中位数拟合阈值。历史 AppService 超时、SDK 版本比较失败和端口占用仍作为失败证据保留；成功启动不表示控制台审计或真机验收。

初始化的 Node 部分、显式 GC 后堆增量、反复挂卸，以及开发者工具模拟器上的真实 WXML 首屏与应用 JS 启动均已测量并有行为证据（[第 5 项](work-plan.md#5-初始化内存资源释放node-与微信首屏已测)：12 个应用实例、48 次挂载、85 200 个 WXML 节点断言）。仍缺：`app.js` 之前的代码加载、完整设备冷启动、设备内存与真机，以及微信工具用 16 次尝试才取得 12 个冷样本所反映的启动稳定性。通用模式已减少被覆盖的编码；[当前 API 包体积](../../benchmarks/results/size-runs/2026-10-13T16-14-53-465Z-89104213/README.md) 已测量，保留导出而非业务 tree shaking，不代表上传包或 TSX 产物。列模板条件已验收、真实点击受会话锁定阻塞；窗口化已通过行为、Node 性能/堆/回收及微信模拟器正式成功运行，物理触控、动态行高和设备仍缺；TSX 仍按 [工作清单](work-plan.md) 分项实施与验收。

窗口 Node 提交后来源核对：[2026-10-13T19-51-33-000Z-7fecba48](../../benchmarks/results/evidence-audit-runs/2026-10-13T19-51-33-000Z-7fecba48/README.md)，HEAD `27e7b196159b6b1a7c8fe93288636cf35b61891e`，工作树干净，覆盖 62 份报告。窗口运行 19 项输入与 1 个生产产物全部匹配；列条件运行新增的 manifest 漂移是 `package.json` 添加窗口脚本，原产物与截图仍匹配。完整实验回归开发/默认各 124/124，公开 `npm run check` 各 49/49，类型与示例验证通过。该核对不是新测量，旧报告与快照原样保留。

微信窗口尝试提交后的最新 [来源快照](../../benchmarks/results/evidence-audit-runs/2026-10-13T20-29-41-915Z-88e2b469/README.md)：干净 HEAD `36a81f2a32ef48fd644a2b57c6e9dfe8c897a555`，73 份报告。完整采样但汇总失败的 9504 运行保留失败状态，18 个产物与 16 张截图匹配；70 项输入的唯一漂移是 runner 汇总修复。9505/9506 启动失败运行各 70 项输入与 18 个产物匹配，仍非成功性能结果。窗口 Node 当前仅 manifest 漂移、产物匹配。原生控制、配置诊断与早期失败均如实列入，不改旧哈希。

窗口成功与编码量化后的 [来源快照](../../benchmarks/results/evidence-audit-runs/2026-10-13T20-46-38-040Z-8cb8d111/README.md)：干净 HEAD `91b4fa015f6e37db92cc6cc7ea79b2d853e2abeb`，75 份报告。窗口成功运行 18 个产物与 16 张截图匹配，70 项输入仅新增 manifest 漂移（编码脚本）；编码运行 15 项输入与两个实际执行产物全部匹配。实验回归开发/默认各 128/128，公开检查各 49/49、类型与示例通过。该快照中 5000 行列 sparse 可见单项 callback 1930 ms / 24 B、公开逐行 87 ms / 25 B 的未知原因已由后续排障定位，见下段。

2026-10-14 列模板成本分层：[同模板原生对照运行](../../benchmarks/results/wechat-column-cost-runs/2026-10-13T21-01-09-058Z-0b78e1a1/README.md) 六组（列 sparse/公开逐行的原生与框架同模板控制，另加两组原生删除 HIGH/LOW 分支）× 100/1000/5000 行 × 七步 × 三个正式样本 = 378 个正式步骤、504 次模型、page.data、每行真实 WXML dataset 与 32px 高度、条件节点、callback 栅栏、补丁 key 与独立重放核对。SDK exception 0，74 项输入与 24 个在线/归档产物前后哈希匹配，六张截图带哈希。同布局补丁逐值相同：5000 行可见单项 24 B，列原生/框架 1947/1937 ms，平铺原生/框架 97/85 ms，该步提交前延迟中位数 0–1 ms。全组同一 88 B 范围补丁，可见列原生/框架 1944/1953 ms，隐藏全部行节点且保留数组后均为 22 ms；删除条件节点后列单项仍为 1048 ms。主要差异已定位到可见模板的原生更新链路，不能仅以传输字节或框架提交前工作解释；该成本实验未隔离动态下标；后续七组表达式对照见下段。微信内部求值/依赖分析/diff/传输未单独插桩，组件与设备未验证。9508 的 [启动探测超时](../../benchmarks/results/wechat-column-cost-runs/2026-10-13T20-58-23-036Z-f074f949/run.json) 保留失败；9509 一次启动成功不证明工具稳定性。新增对照与故意损坏 row/branch/timing 的拒绝回归后，实验套件开发/默认各 129/129，公开检查各 49/49、类型与示例通过。

列成本分层后的 [最新来源快照](../../benchmarks/results/evidence-audit-runs/2026-10-13T21-11-50-751Z-12d6e39f/README.md)：干净 HEAD `11b77267dfaa241260c17df40d0458805298e31a`，77 份报告。成功运行全部 74 项输入、24 个产物与 6 张截图匹配；启动失败运行 74 项输入与 24 个产物匹配，但仍保留失败状态。先前窗口与编码产物全部匹配，各自 manifest 漂移按报告原输入保留；该来源快照不是新测量。

2026-10-14 列模板表达式局部对照：[七组运行](../../benchmarks/results/wechat-column-layout-runs/2026-10-13T21-34-27-530Z-1d5c3430/README.md) 在 9514 完成 567 个正式步骤、791 次核对，SDK exception 0；76 项输入、27 个产物与 7 张截图前后校验通过。保持平铺数据与同一 25 B 补丁，5000 行仅把热字段改为动态下标表达式，单项 callback 中位数从 79（73–81）ms 升到 1934（1922–1936）ms；标量分列同一 24 B 补丁，命名模板从 1963（1926–2145）ms 降到 728（726–737）ms，仍高于平铺。对象列同一数据与 31 B 补丁，改为遍历热字段对象、动态读取元数据后从 1933 ms 升到 4685 ms。各组可见单项提交前等待中位数均为 0 ms，隐藏单项 callback 中位数 23–30 ms。表达式组织是独立贡献因素；没有内部插桩，不推断微信具体依赖/diff/求值算法。命名模板不是自定义组件，组件隔离、框架集成、真实输入、设备与公开 API 仍需独立验收。

此次四个失败均保持终态：[9510](../../benchmarks/results/wechat-column-layout-runs/2026-10-13T21-22-11-473Z-e7ac7ddb/run.json)、[9511](../../benchmarks/results/wechat-column-layout-runs/2026-10-13T21-25-07-988Z-af294843/run.json)、[9512](../../benchmarks/results/wechat-column-layout-runs/2026-10-13T21-29-10-012Z-f2ac2249/run.json)、[9513](../../benchmarks/results/wechat-column-layout-runs/2026-10-13T21-30-59-260Z-6e504679/run.json)。SDK 时钟回退采用显式 Date.now 毫秒时钟，未钳制负值；业务重放仅排除原生 __webviewId__，完整宿主字节单列；验证失败保留 pendingSample。旧报告和哈希不回填，修复改变 harness 后的漂移需在新审计快照如实列出。批量公开化的兼容差异已核对并写入 [评估](batch-entry-assessment.md)，尚未选定公共 API 方向。实验回归开发/默认各 133/133，最后重放修复后局部回归各 4/4；公开检查各 49/49、类型与示例通过。

列表达式局部对照提交为 `23cc446aeed5bd09864ffd2d72e72bebd4386ad1`；[提交后来源核对](../../benchmarks/results/evidence-audit-runs/2026-10-13T21-50-47-080Z-69721aa0/README.md) 在该干净 HEAD 上覆盖 82 份报告。成功运行全部 76 项输入、27 个产物与 7 张截图匹配；四次失败仍为失败，各自 27 个产物匹配，前三次输入随 harness 修复漂移，9513 输入全部匹配。较早成本运行新增 manifest 与两个 driver 漂移来自脚本及可选时钟参数；默认时钟行为保留，旧产物/截图匹配，不改旧哈希。此快照是来源检查，不是新测量或设备验收。
