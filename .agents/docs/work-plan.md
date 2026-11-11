# 后续工作与验收

AI 整理；用户在 2026-10-13 要求按优先级逐项推进，直到完成。状态以本文件及链接证据为准；没有人工 vouch。

2026-10-19 用户要求复杂示例完整功能验证：已实现[项目工作台](../../examples/tsx-workbench/README.md)，新增5项产物组合契约，完整公开check开发/默认各110项；exparser/glass-easel各31检查点及独立62点审计通过。覆盖表单/递归/Context/原生slot及隔离背景/异步竞态/跨页/卸载，测试工程已归档退出。[结果与范围](../../benchmarks/results/tsx-workbench.md)。首个输入handler仍为真实dataset显式派发，SDK/CDP点击未进入编辑器的原因未查明，不能关闭真实输入项；固定组合的slot/样式通过，也不关闭一般递归兼容项。性能基准未重测，最高优先级性能差距继续保留。

| 顺序 | 工作 | 验收 | 状态 |
| --- | --- | --- | --- |
| 1 | 基准入口与归档保护 | 所有结果与截图按运行隔离；失败留下记录；源码与产物前后验证；严格比较保留可比性门槛 | 已完成，见下方证据 |
| 2 | 记录与报告现状 | 历史测量、当前复测和漂移分开；路由正确；不重写历史数值 | 已完成，见下方证据 |
| 3 | 密集更新批量入口 | 独立原型在逐行 effect 前选择策略；稀疏不退化；背压、反向更新、重试、结构与卸载测试 | 已完成独立原型，见下方证据；公开 API 与自动阈值未验收 |
| 4 | 微信密度验证 | 表长、密度与字段大小变化；真实 WXML、callback、字节和耗时验证；策略由证据决定 | 已取得模拟器样本与独立重放验证；自动阈值及真机另项验收 |
| 5 | 初始化、内存、资源释放 | 首屏与安装分别测量；重复挂卸与 GC 后内存；资源释放有行为证据 | Node 与微信首屏已完成；安卓页面callback与所属进程PSS/RSS已有实测，独立JS heap/强制GC/设备冷启动未覆盖，见当前设备报告 |
| 6 | 通用模式与后续优化 | 减少重复编码并验证语义；列投影、窗口化、包体积和 TSX 分项验证 | 重复编码与当前 API 包体积已验证；列投影已有行为、Node 性能与堆、WXML/callback、条件矩阵及成本原生对照及七组表达式/命名模板局部对照（表达式组织已隔离为贡献因素，内部算法未知），真实点击因会话锁定未验收；窗口化行为、Node 性能/堆/回收及微信 612 个正式步骤、816 次行为核对已通过；TSX For/行数据已接通、叶补丁已优化并有 14 次模拟器原生节点核对；真实输入与真机待做 |

每项完成时补充提交及可复现命令。模拟器数据不推导真机结论；没有硬件或外部环境时明确记录阻塞，继续可独立完成的工作。第 5 项包含首次安装、真实 WXML 首屏、GC 后内存与挂卸行为（模拟器/Node与安卓各自范围见证据，不能以安卓共享进程PSS替代独立JS heap）；第 6 项包含通用模式编码、列投影、窗口化、当前包体积与 TSX，各自验收，不能以一个实验通过代替全部完成。会话锁定之类的外部状态不冻结整条清单：条件矩阵已完成，真实点击作为独立门槛保留，同时推进窗口化性能与记录沉淀。

2026-10-14历史阶段（当前状态见下节）：自定义组件收尾当时正在进行：已修复观察器自触发、组件作用域节点查询、隐藏后保留属性与零实例的区分、AppService 缺少 `structuredClone`、属性包装对象缺少 `wx:key` 顶层 key。组件回归开发/默认各 6/6，完整实验回归各 139/139，公开检查各 49/49、类型与示例通过。新 [9537 运行](../../benchmarks/results/wechat-column-component-runs/2026-10-13T23-19-00-263Z-a06b76f3/run.json) 完成 183 次预热/结构核对后，在内部 bridge 组的 5000 行安装测量 RPC 超时；随后同一窗口的状态查询也超时。它保持失败，尚无正式成功性能结论。完整节点身份探针未复现早先的 1000 行缺失节点，不能据此宣称根因已证明。组件验收仍包括完整模拟器运行、公开 `defineComponent` / `lists` 集成、事件分发及卸载；其中内部 bridge 对照不替代公开运行时集成。

## 当前剩余工作的优先级

2026-10-19更新；这是当前任务入口，后面的日期段落保留各自历史范围。用户要求每项完成后报告完成项、实际验证、未解决项、阻塞和下一步；进度只写PCR记录与报告，不写AGENTS.md。

### 本轮已完成

- 2026-11-11 续：用户要求“删除优先”的第二轮审计（先删、再简化，随后才优化）。AI整理，未经人工确认。改动前源码快照在仓库外 `../solid-mini-pre-audit-2026-11-11.tar.gz`（未入库文件删除后git无法恢复；提交后可删）。`src/`与`compiler/`通读后未改：没有找到可删且不改变公开行为的部分。
  - 已删：31个无法再运行的顶层基准脚本（硬编码2026-10-20已删证据路径的21个；一次性窗口授权/事件常量的10个：`release-authorized-inspector-*`、`prepare-inspector-*-release`、`release-inspector-record-preparation`、`verify-retained-failed-targets`、`inspect-retained-tsx-app`），删除前核对无存活代码引用。编码A/B实验整体删除（`run-encoding.mjs`、`fixtures/encoding-eager-*`、`adapters/encoding.mjs`、`shared/encoding-cases.mjs`、`benchmark:encoding`）：其守卫要求其余源码等于旧提交哈希，源码演进后永久不可运行；结论已采用，语义由[encoding.test.mjs](../../tests/encoding.test.mjs)固定。
  - 已修（均实际运行通过）：`benchmark:scaling`/`batch`/`density`/`projection`启动即读已删归档基线，删去基线漂移记账与`archivedBaselines`；`benchmark:profile`按字符串注入的`src/runtime.ts`片段已不存在，改为两处注入（tracked读取与帧指纹）；`benchmark:audit`在`screenshots`为对象映射时抛错；`benchmark:compare`默认输入已删，改为必须显式给出两份报告并在占用运行目录前报用法。`audit-upstream-standard.mjs`改读保留的两份`run.json`状态，只做了语法与输入可读核对，**未跑完整审计**（需要一轮新的正式运行）。
  - 记录与文档中256个指向已删证据的链接改为纯文字并标`〔已清理〕`，链接检查现为0损坏；`benchmarks/results`内历史报告未动。
  - 验证：`npm run check`开发/默认各151项通过；`benchmark:projection:verify`410项中仍只有19项inspector测试失败。其余Node端`benchmark:*`入口逐条冒烟通过；需要微信开发者工具的入口未跑。冒烟留下的failed运行（encoding两次、optimization、costs、evidence-audit、wechat-render-summary各一次）是当时命令损坏的记录，保持failed。
  - **待用户裁决：**inspector实验只能整体保留或整体删除——测试与脚本互相把对方当封签输入哈希（如`prepare-inspector-input-candidate.mjs`哈希`tests/inspector-record-input-sdk.test.mjs`），19项红测依赖的录制已删。其余约100个未被引用的诊断脚本可运行与否未逐个证明，未删。

- 2026-11-11 用户要求全项目审计（损坏/不一致/低效/不再需要）。AI整理，未经人工确认。已修：`benchmarks/tests/size.test.mjs` 全量导出断言拿Node解析的server构建（多出`createDeepProxy`）对比browser产物，改为在`--conditions=browser`子进程取导出；keyed行列表空→空不再重发（[契约](../../tests/tsx-keyed-rows.test.mjs)）；README与[技术栈](technology-stack.md)的测试计数；删除根目录空的`outputs/`。`npm run check`开发/默认各151项通过。**待用户裁决，未动：**
  - `npm run benchmark:projection:verify` 每遍410项中19项失败：`inspector-cancellable-readiness`、`inspector-record-input`、`inspector-record-input-sdk`、`inspector-route-environment`四个文件及`inspector-input-candidate-audit`的3项读取2026-10-20清理时已删的录制。选项：删这些测试及其工具、改成最小夹具、或标记跳过。
  - 记录与文档中258个相对链接指向已删证据（gotchas 110、evidence-status 64、work-plan 24、benchmarks/README 14、map 12、inspector-rollout 12、docs/tsx 9……）；`benchmarks/results`内保留报告另有约1700个。清理说明已声明旧链接不保证有效，但未逐条改写。
  - `benchmarks/`顶层274个脚本中169个既不被package.json也不被其他模块引用，约半数是一次性的inspector/失败取证工具（capture-/release-authorized-/recover-/prepare-inspector-），其输入证据已删。
  - git：最后一次提交是2026-10-14；`src/renderer.ts`、`src/solid.ts`、`src/binding.ts`、`src/list-binding.ts`、`src/jsx-runtime.ts`、整个`compiler/`、多数`tests/`与`docs/usage.md`等764个文件未入库，1212个已跟踪证据文件的删除未提交。未入库文件丢失后git无法恢复。
  - 打包（包仍为private）：`files`不含`src`，而`compiler/runtime-entry.ts`从`../src`打包运行时；`solid-mini/compiler`运行时需要的`esbuild`与`typescript-compiler`列在devDependencies。发布前必须处理。
  - 每个页面/组件产物都带`sm_text`/`sm_list`/`sm_recursive`三个通用模板和一个`<name>.recursive/`内部组件目录，即使该入口不可能用到；重入在运行时判定，静态裁剪需要新的编译期证明。

- 2026-11-10 用户目标“性能超过vue-mini”。原生组件固定根改由WXML直接绘制首帧（表达式下沉、字面量signal作宿主数据、固定根事件槽位名、去掉文字回退占位），renderer热路径重写（新建子树期间不逐叶标记、帧拷贝代替重复快照、静态输出不建计算、事件按需读取、属性驱动的槽位校验、相等属性不通知、数字行key）。[模拟器三臂三轮诊断](../../benchmarks/results/upstream-arms-probe-runs/2026-11-10/README.md)：43个可比格中34格快于Vue Mini；创建1000行279.0→184.7 ms（同轮Vue 202.7、Native 157.3），4000→5000行追加408.7→279.7（Vue 446.0），切换363.3→229.0（Vue 224.3）。**仍慢于Vue：整表更新79.0对61.0、删除一项62.0对55.7、全部删除63.7对60.7、选中一项21.3对16.0。**`npm run check`开发/默认各141项、类型与全部示例通过；上游TSX产物VM契约48步通过；最终构建截图已核对文字与选中样式。这是诊断入口，不是正式四组封签运行，正式复测与真机未做。机制与已排除方向见[架构](architecture.md#固定根由wxml绘制)，教训见[gotchas](gotchas.md#模拟器对照与模板成本2026-11-10)。
- 2026-11-10 续（用户授权“按你的想法尝试，列表实现可以推倒”）。交叉对照把页面侧差距定位到行包装`{k, v0}`；keyed单属性原生行改为一个列表绑定（无包装、无逐行Solid行、逐行比较后只发变化行），组件props signal惰性创建。模拟器三臂四轮43格中39格快于Vue Mini，整表更新/全部删除在两种历史里互有胜负（±3–6 ms）。机制与已排除方案见[架构](architecture.md#无状态原生行是数据)，数据见[定位与结果](../../benchmarks/results/upstream-arms-probe-runs/2026-11-10-lists/README.md)。基准TSX页面改用`keyed={row => row.id}`。未做：正式四组封签复测、真机。

- 2026-11-09 TSX列表尾部追加改为按索引只发新行：renderer记录以自身路径发出的items及每行包装/node身份，纯增长时发`items[i]`，重排/删除/node替换/祖先重发/提交失败回退整表。本地Node复现优惠券页（逻辑组件与原生coupon-card两种）3000→4000、4000→5000行追加的setData载荷分别为446853→136664 B、558513→136681 B（原生组件页），Node端耗时36.9→33.1、37.4→31.6 ms；创建、整表、单项、清空载荷不变。[3项追加回归](../../tests/tsx-append.test.mjs)覆盖同帧叶补丁、node替换、重排后嵌套列表、缩短后增长及失败重发；`npm run check`开发/默认各141项、类型与示例通过。**微信模拟器/真机耗时未测**，此前拆数组诊断已证明字节减少不等于callback变快，大列表追加的1.37倍差距不能据此宣称关闭。

- 新增可独立导入的[Solid 2交互实验室](../../examples/solid2-lab/README.md)：本地延时服务展示Loading/Errored重试、action/optimistic提交回滚、store/keyed For身份、Context/成员组件/有限键原生spread、lazy报告和Reveal顺序。补齐build/watch命令并接入check；[四项产物交互回归](../../tests/solid2-lab.test.mjs)覆盖重复tap、一次重试只发一个新请求、过期返回、卸载晚到、局部身份与顺序协调。完整`npm run check`开发/默认各138项、类型、计数器冒烟及五个TSX示例构建通过；`git diff --check`通过，AGENTS.md未改。新增Demo的微信模拟器/真机、视觉和性能仍待验收，不恢复暂停的输入排查。

- Solid 2 RC.14非SSR/DOM核心兼容实现：边界readiness适配、分层accessor缓存、Loading/Errored/Reveal、lazy、组件spread/成员/多children/Fragment、有限属性集合的原生spread、响应式事件回调；action/optimistic/projection等直接复用上游。补齐包根类型/导出、attribution/refresh共享vendor、observe条件。[支持矩阵](../../docs/solid2-compatibility.md)区分导出清单、组合回归和待补原生证据；未将本次代码更新套入历史测量，也未改AGENTS.md。最终`npm run check`通过：开发/默认各134项、库与JSX正负类型、无DOM计数器冒烟及四个TSX示例构建全部通过；`git diff --check`通过，AGENTS.md哈希与本轮开始一致。

- [安卓性能与内存](../../benchmarks/results/tsx-workbench-android-performance.md)两轮500操作、60快照、436次列表原生核对完成，精确构建由Android读回，独立分析与跨轮比较通过。默认For换对象重建不对齐原生wx:key；按id后1000行更新179.37→59.51 ms，同轮原生36.85 ms，仍1.62倍；创建1.38倍、清空2.53倍，没有整体同速。10次挂卸共享进程内存明显波动，不能证明无泄漏。无properties组件非法空native对象WXML已修复，公开check开发/默认各111项、类型及示例通过。

- 工作台安卓功能实测已完成一轮：[31项视觉断言通过、2条快速输入完整性检查失败](../../benchmarks/results/tsx-workbench-android.md)，49张截图封签；新增/编辑/递归原生事件/倒序/筛选搜索/卸载重建/导航/清空重加及软键盘中文候选与确认取得系统输入证据。整体功能门槛未通过，快速24680→260及ASCII/中文输入法异常保留；用户随后明确“先不用测输入”，归因与修复保留但暂停，不再作为本轮执行项。

- 最新compiler/renderer另建封签工程完成[文章原生验收](../../benchmarks/results/tsx-current-static-acceptance-runs/2026-10-18T14-01-23-862Z-3ecaeb1e/acceptance.json)：三臂innerText及58元素标签/id/class/几何一致，原始格式文字长度仍不同，不声明像素相同。[最后工程归档关闭](../../benchmarks/results/wechat-all-authorized-release-runs/2026-10-18T14-01-37-561Z-d5596c8f/release.json)，项目窗口0。

- 深层递归补验完成：默认exparser和glass-easel各8步，b/c额外16/8层包装，初始后代实际穿过17/9个传输边界，重排/事件/隐藏重建/清理均通过；[独立深度审计](../../benchmarks/results/tsx-template-depth-audit-runs/2026-10-18T13-59-04-216Z-4520f9a6/audit.json)核对具体深度与既有8步原生证据。不宣称任意深度，slot/样式/查询等价性仍待验收。
- 正式审计的6项测试硬编码已移除，按实际AST静态名和完整成功汇总核对；3项新回归通过，完整兼容回归现为开发/默认各444项。原审计失败与恢复回执分开保留，正式原始样本未改写。

- 递归模板及文章修正后四组三轮正式复测已完成：564条记录、576动态与12静态核对，异常/恢复0；创建1000行、整表更新、大列表追加的TSX/WXML分别为1.20/1.45/1.37倍，尚未全面同速。[最新正式报告](../../benchmarks/results/upstream-tsx.md)与[独立审计](../../benchmarks/results/upstream-standard-audit-runs/2026-10-18T13-54-02-260Z-e5528b63/audit.json)通过；[精确身份归档关闭](../../benchmarks/results/wechat-all-authorized-release-runs/2026-10-18T13-54-05-061Z-e392fdb8/release.json)后项目窗口0。Hello World全部9个必需文件54518 B，比递归修正前增加1313 B；未将正确性修正称为性能收益。

- 跨实际模板重入漏显已修正：只在重入处增加内部原生组件，逻辑owner/key/状态/清理留在原renderer。[四个新工程各8步独立原生审计](../../benchmarks/results/tsx-template-boundaries-audit-runs/2026-10-18T13-26-25-379Z-c2b89b82/audit.json)通过，保留原exparser阴性结果；新增4项Node契约。递归插槽、样式选择器、原生查询作用域及更深层级仍是独立兼容门槛。[公开检查](../../benchmarks/results/public-runtime-checks-runs/2026-10-18T13-55-35-635Z-d71322e4/checks.json)开发/默认各105项、类型与示例通过；[兼容回归](../../benchmarks/results/tsx-compatibility-checks-runs/2026-10-18T13-55-35-637Z-d5b29c3f/checks.json)各444项通过。
- 静态文章的行内间距/换行差异已定位到基准WXML→TSX转换，按文本节点保留边界空格修正；[原生文章DOM独立审计](../../benchmarks/results/tsx-static-dom-audit-runs/2026-10-18T12-46-48-799Z-0a4c7373/audit.json)核对innerText及58元素几何/标签/id/class一致。普通JSX规则未改，原始格式文字与PNG不主张逐字节/逐像素一致。
- 当前生成WXML的42步CPU采样及63样本空override候选已独立审计；候选收益有限且增加切换提交，未采用。各自源码与适用范围见[调查](../../benchmarks/results/tsx-optimization-investigation.md#当前增量递归边界文章一致性与采样)。

- [订阅校验/文字分支/回退条件传参三个各63样本诊断](../../benchmarks/results/tsx-optimization-investigation.md#订阅验证与模板依赖的继续隔离)及各自独立审计完成，条件传参另通过50项原生值域和错误恢复；均未形成可合入优化。生产代码及正式计时不变，不合并订阅。两侧整表更新都发完整数组，单项TSX已是稀疏补丁；下一步查原生生成模板的依赖失效及更新工作量，不先写通用叶diff。三个测试工程均归档关闭，最终窗口0。

- 递归修正前，相邻动态组修正与标量文字编译优化已完成四组三轮正式复测：564条记录、576动态与12静态核对，异常/恢复0；创建1000行、整表更新、大列表追加的TSX/WXML分别为1.22/1.47/1.31倍，尚未全面同速。两次独立同载荷A/B中，整表更新减少7.6%和5.9%，创建和最大追加无一致收益。正式原始记录〔已清理〕、独立审计〔已清理〕通过；[46项原生值域及13产物等价](../../benchmarks/results/tsx-optimization-investigation.md#标量空值分支的编译优化)，该阶段公开检查〔已清理〕各101项、兼容回归〔已清理〕各440项。watch测试竞态与JSON负零核对已修正，20次专项通过。自有工程归档关闭〔已清理〕后窗口0，首次关闭身份门槛拒绝保留failed。

- 相邻动态accessor数组/嵌套For已修正：逻辑owner/key不变，仅展开原生行并同步重排索引；exparser/glass-easel各18步及独立审计〔已清理〕通过，另有5项新契约。当时完整公开检查〔已清理〕开发/默认各101项、类型及示例通过，完整兼容回归〔已清理〕各440项通过；之后只改了在线探针的回调排空门槛，最终双引擎新工程已封签该探针。此前正式计时属于修正前renderer，不标为当前源码结果。条件外移到block的63样本同载荷诊断也已独立审计〔已清理〕，收益不一致，未合入。
- 用户最新“继续完成 关闭所有”明确覆盖所有微信项目窗口。原15个项目归档关闭〔已清理〕包含9572/9580；随后新建测试工程也已逐一归档关闭，最终回执〔已清理〕确认项目窗口0。原失败记录与产物保留，不能再把旧15槽满额或“保留9572”作为当前阻塞。
- 9579公开运行时/PC13组合〔已清理〕及独立审计〔已清理〕75项通过：环境全文哈希、作用域AbortSignal取消及IB自有未转交请求取消。原SDK Promise不完成、不永久替换。此前录制回放四任务、导航前显式恢复的双页和所有权丢失也各自通过，不等于自动导航取消或完整IDE。
- [PC13无逐消息诊断的双项目反向顺序对照](../../benchmarks/results/inspector-route-performance.md)完成384步，其中96预热、288正式样本，独立审计通过。原DOM/Exparser/observation开关均false；5000行安装中位数491.5→272 ms，叶更新37→39 ms。只关闭该配置下的重复对照门槛，不代表观察开启、默认启用、TSX、完整IDE或设备性能已修复。
- 基准宿主已从反复序列化全部历史改为原子保存当前任务和轻量进度，终态再输出完整历史；独立审计逐份核对任务哈希及终态深相等。旧9581的152步中断保持failed、不拼入正式样本。实付教训、SIGTERM状态读取边界见[gotchas](gotchas.md#实际引擎与诊断输入边界)。
- [10月17日TSX属性直读、根/For内联、紧凑投影及整表合并的四组正式复测](../../benchmarks/results/upstream-tsx-runs/2026-10-17T14-23-42-550Z-5d6c67f3/README.md)通过564样本、576动态与12静态核对，三轮算术平均及独立审计通过。4000→5000行Native/Vue/WXML/TSX为376.0/465.7/473.7/652.0 ms；清空后新增1000行TSX478.7→286.7 ms，整表更新141.0→94.7 ms，仍为同轮WXML的1.21/1.54倍，未全面同速。[全部47格原基线及归一化比较](../../benchmarks/results/tsx-optimization-comparison-runs/2026-10-17T14-42-42-274Z-9a7acfc6/README.md)保留历史环境差异。正式核对仍是完整模型/props及原生数量、几何、class，原生文字/顺序由被测候选44步独立诊断补充，不冒充全部正式历史覆盖。新增9项回归固定值域/回退/重排/事件/卸载等语义；协议与业务源码未改，null无提交不是0。旧失败不拼接、SDK截图内部额度根因仍未知。
- 本轮继续隔离TSX/WXML差距：[399个诊断样本、42份renderer CPU及两个63样本候选对照](../../benchmarks/results/tsx-optimization-investigation.md)均各自独立审计，去memo、移除回退wx:if、页面分支内联及keys/value拆分未采用。当前保留原生文字override简化，并修正旧版空值显示null与直接嵌套数组缺字；最终17种原生值域/恢复及旧版对照〔已清理〕通过。当时完整npm check〔已清理〕开发/默认各96项、类型及三个TSX示例通过，完整实验回归〔已清理〕各440项通过；本版正式四组审计〔已清理〕通过564样本/576动态/12静态，异常及恢复0；创建/整表/大列表TSX与WXML约1.26/1.52/1.40倍，未证明可靠的整体提速。WXS集中求值另有63样本诊断及34项原生值域检查并通过独立审计，无一致性能收益，未进入编译器。
- Hello World五文件同配置旧源码独立重建完成：Solid 48452→46187 B，减少2265 B（4.67%），Vue/Native不变；10月17日TSX六文件含vendor为52775 B，本轮通用运行时能力增加1280 B（约2.5%），不是体积优化。WXML体积证据〔已清理〕、[TSX当前体积与代价](../../benchmarks/results/upstream-tsx.md#协议与验证)。

### 尚未完成，按优先级

本次Solid 2兼容改动后，新增边界/原生spread/诊断组合的微信模拟器与真机验收及性能/体积复测仍待执行；当前已覆盖的是开发/默认VM组合、observe冒烟与类型/构建。用户暂停的真实输入排查不因兼容任务重新启动。自动HMR与微信分包也未实现，不能把refresh/lazy API可用作为已完成证据。

| 优先级 | 待办 | 已知边界与完成条件 |
| --- | --- | --- |
| 高，用户暂停 | 安卓快速输入丢字归因与修复、旧输入预览闪退 | 用户明确“先不用测输入”。24680→260失败保留；恢复后做原生无绑定/原生value-setData/TSX同入口对照、输入与回写顺序及中文组合复验。旧INPUT LAB扫码闪退未定位，简化性能夹具能打开不等于根因证明。[失败证据](../../benchmarks/results/tsx-workbench-android.md)、[夹具边界](../../benchmarks/results/tsx-workbench-android-performance.md) |
| 高，当前性能任务 | TSX整表更新/全部删除与Vue Mini互有胜负（±3–6 ms）；本轮行为取舍待人工裁决；正式四组复测与真机 | 2026-11-10两轮后模拟器43格中39格快于Vue（见上）。剩余候选：文字位空值规范化约占1000行整表更新的6 ms，按TS类型改单次读取需裁决（类型与数据不符的值会闪一帧）；组件attach/detach的逻辑线程成本仍高于Vue（Node首轮约16对9 ms/1000个）；非keyed或多属性行仍带行包装。待裁决的行为变化：eager根在JS前显示（非法值闪现、抛错后骨架可见）、属性文字位不再支持函数/模板且数组拼接为文字、相等属性不触发props依赖、keyed单属性原生行不再逐行隔离错误（坏行使整表保留上次有效值）且每次变化扫整表。以下为10月旧数字：完整上游模拟器协议创建/整表/大列表仍为同轮WXML的1.20/1.45/1.37倍；独立安卓夹具按id后1000行创建/更新/清空为原生1.38/1.62/2.53倍，默认For身份不对齐已单列。下一步隔离保留身份后模板/投影与卸载成本，保留首帧/key/owner/回退/错误恢复；两类协议不混排。[上游结果](../../benchmarks/results/upstream-tsx.md)、[设备结果](../../benchmarks/results/tsx-workbench-android-performance.md) |
| 高 | Inspector观察开启及完整IDE中的性能、真实导航自动取消、默认启用与回退 | 当前288正式样本仅覆盖原观察开关false；需独立封签新工程验证开关开启/真实IDE、在途异步任务和文档变化，不把AbortSignal或导航前显式恢复当作自动导航证据。候选继续默认关闭。[启用与回退](inspector-rollout.md) |
| 高 | 节点身份候选兼容性与历史错查归因 | 旧exparser随机ID冲突已双端确认；显式单页glass-easel候选完成1053样本、1599校验、52次引擎捕获及1353身份检查。默认SDK分配器未改，旧269→1356仍缺原生ID，不能用新候选通过关闭历史反例。[证据](../../benchmarks/results/high-priority-followup.md#实际路由输入与单页启用) |
| 高，缺历史证据 | 查询超时、视图退出及剩余内存保留 | 历史结果句柄传输修复与释放约254 MiB已审计；剩余约287 MiB及超时因果、旧订阅dispose/普通RPC恢复、dump与故障PID映射仍缺。旧窗口已全部授权关闭，不能再描述现场存活；从既有封存证据继续分析，不能重建缺失的历史因果。[证据](../../benchmarks/results/high-priority-followup.md#appservice-历史结果句柄与传输修复) |
| 高，缺原始输入 | 旧path undefined根因 | 仍缺故障时main/raw来源与旧NW包；新版构建成功不能补证历史根因。[当前边界](evidence-status.md#组件首写与编译错误的当前定位) |
| 后续设备验收 | 发布环境、冷启动/FPS与独立内存 | REDMI K80 Ultra（Android 16、微信8.0.79）[两轮500操作/60快照](../../benchmarks/results/tsx-workbench-android-performance.md)完成，对齐id及工作台测量已复核。正式发布环境、冷启动、FPS、独立JS heap及长时泄漏仍缺；本轮仅debug预览/页面callback及所属进程PSS/RSS。输入按用户要求暂停，桌面SDK/CDP历史根因分项。 |
| 高，新增边界兼容 | 递归插槽、样式与查询作用域、更深层级 | 跨实际模板漏显已有内部原生边界修正及四个工程各8步验收；组件作用域仍存在，需独立验证slot转发、样式选择器与原生查询，并限定更深层级支持。不能把普通逻辑组件完全透明的说明扩展到此边界。[实现与边界](architecture.md#tsx-递归模板传输边界) |

| 中，已有对比基线 | 公开组件剩余成本与TSX产物体积 | TSX性能缺口已提升为本轮高优先项；公开组件额外成本及TSX含vendor体积仍需独立优化，更深依赖拆分不能删除语义。[TSX报告](../../benchmarks/results/upstream-tsx.md)、[组件修复与剩余差距](../../benchmarks/results/component-install-fix.md) |
| 中，公开设计尚未裁决 | 批量入口公开化、自动策略 | [兼容性评估](batch-entry-assessment.md)已完成，原型仍缺嵌套JSON/accessor、首次绑定、共享bridge与类型品牌等兼容性，不能直接进入公开API。AI评估不是人工裁决；自动阈值继续等待schema/字段大小/设备证据，保持显式策略。 |
| 中，实验集成 | TSX列投影/窗口化、动态行高与设备触控 | For/createList精确叶路径已接通；实验列投影/窗口化未接入TSX。原窗口化612正式步骤/816核对、列条件64核对仍有效，不覆盖动态行高、物理触控或设备内存。 |
| 中，应用能力扩展 | 分包、业务公共chunk、发布布局、完整微信JSX类型 | 当前多页/原生组件/共享runtime与watch/map已实现；分包、业务公共chunk和发布布局未实现，watch仅root内、非HMR/类型检查，磁盘复制非多文件事务。[既有应用边界](#本轮执行与后续保留2026-10-14) |

历史完整矩阵、双表DOM上限拆分、调试索引与结果句柄对照、失败前缀及逐次封签统一见[高优先级报告](../../benchmarks/results/high-priority-followup.md)；列条件/组件局部对照、窗口化、编码与P1历史见后续各项及[TSX阶段记录](#本轮执行与后续保留2026-10-14)。历史数值不改成当前测量，失败状态不提升为通过。

## 1. 基准入口与归档保护

所有复跑入口已隔离运行目录，完成/失败/正常提前退出留下 `run.json`；历史比较保留环境、方法、输入覆盖面、调用数与字节门槛。微信工程有构建身份与产物封签，产物快照保存在结果目录，汇总不依赖可清理的 `.generated/`。真实点击与摘要引用测量运行，各自另建运行。

- 行为证据：`npm run benchmark:evidence`，开发与默认条件各 8 项通过；包括清理构建目录后仍能验证摘要、旧运行不可复用、终态不可二次结束与错误在线构建拒绝。协议夹具只验证入口控制流，不作为微信测量。
- 已完成的入口复跑：[Node](../../benchmarks/results/node-runs/2026-10-13T14-46-31-232Z-8fbd7f04/README.md)、背压〔已清理〕、[历史比较](../../benchmarks/results/optimization-runs/2026-10-13T14-47-14-354Z-fef179e4/README.md)、[扩展对比](../../benchmarks/results/scaling-runs/2026-10-13T14-47-14-367Z-0dbed7a9/README.md)、[成本诊断](../../benchmarks/results/costs-runs/2026-10-13T14-50-14-226Z-c9a85a25/README.md)。这些复跑绑定各自的输入哈希；其后入口收尾变动不重新标记历史测量。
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
- 早期 AppService 超时与后来的版本比较/端口失败全部保留在 [wechat-density-runs](../../benchmarks/results/wechat-density-runs/)，不改写为成功。原生首页诊断的 成功证据〔已清理〕 是排障记录，不是密度或冷启动测量；正式测量不依赖被忽略的临时脚本。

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
  - 边界：这是保留指定导出的运行时体积，不是 tree shaking 后的业务包、小程序上传包、微信首屏或冷启动；测量当时尚无 TSX 编译器，不能称为当前 TSX 包体积。
- **已实现独立原型：列投影与元数据/热字段分离。** 提交 `130c5ac` 的 [column-list.mjs](../../benchmarks/experimental/column-list.mjs) 维护 key、位置、元数据行与热字段列的一致性，复用私有 bridge 与严格 JSON 校验；显式选择 sparse / columns / whole，结构变化整表回退。没有新增公开 API。
  - 行为证据：[column-list.test.mjs](../../benchmarks/tests/column-list.test.mjs) 在开发与默认条件各 18/18 通过，覆盖安装、字段路径、变化列替换、策略选择顺序、背压、反向更新、失败修复、结构变化、迟到/重复回调、校验与卸载；完整 `npm run benchmark:projection:verify` 两种条件各 92/92 通过。
  - **Node 更新与安装已测：** `npm run benchmark:columns` 的 [最终输入运行](../../benchmarks/results/column-list-runs/2026-10-13T18-40-27-244Z-7298a9cd/README.md)，五组 × 30 场景 × 15 样本 = 2250 次 host/实际 JSON 补丁独立重放；覆盖 100/1000/5000 行的四档热字段密度、单行/全量元数据更新、追加/删除/清空/移动，保留 p10/p90、同步操作时间、安装与实际 bundle。5000 行改单项：公开逐行 0.089 ms / 25 B、列 sparse 0.052 ms / 24 B、列 columns 0.325 ms / 13605 B；改全部金额：公开逐行 53.847 ms / 132641 B、公开整表 15.203 ms / 538047 B、列 sparse 12.782 ms / 127641 B、列 columns 6.227 ms / 13770 B。元数据改全部与结构变化没有同样的整列优势，不能据此采用一个通用密度阈值。
  - **Node 堆与回收已测：** `npm run benchmark:resources` 的 [四模式运行](../../benchmarks/results/resources-runs/2026-10-13T18-41-28-786Z-c91c2cfc/README.md)，每模式三个独立进程。5000 行 GC 后挂载 heapUsed 增量：data 3252328 B、createList 21192808 B、bindList 9984040 B、列原型 2010128 B；安装到 callback 分别 6.334 / 31.157 / 13.877 / 11.677 ms。每进程/表长 30 次挂卸、cleanup 恰好一次；所有 1080 个宿主与 270 个列模型句柄 WeakRef 可回收。列原型没有公开响应式行 store/accessor，不作等功能安装排名；这些是 V8 堆而非设备 RSS。
  - **补充回归：** 独立补丁校验器拒绝未知路径、缺失 slot、列长不一致、元数据重复金额和重复 key；五组 adapter 连续追加/删除/移动后修改首行，验证缓存 key 顺序及保留方法在卸载后停用。完整 `npm run benchmark:projection:verify` 开发/默认各 99/99，`npm run check` 各 49/49、类型与示例通过；最后 adapter 收尾后又在两种条件各跑 5 项。早于 adapter 连续操作修复的列运行和资源 runner 收尾前的运行原样保留，不替换为新输入。
  - **模拟器 WXML/callback 已测：** 提交 `be3be56` 的 `npm run benchmark:columns:render`，成功运行 [2026-10-13T18-58-17-753Z-7335225f](../../benchmarks/results/wechat-columns-runs/2026-10-13T18-58-17-753Z-7335225f/README.md)。4 组 × 20 场景 × 3 正式样本 = 240 次更新，加一轮预热共 320 次初始/最终业务模型、每行 WXML dataset/布局、callback、补丁形状及独立重放校验；表长 100/1000，覆盖金额密度、元数据更新及追加/删除/移动/清空，保留四张截图与封签产物。1000 行改单项：公开逐行 21 ms / 24 B，列 sparse 57 ms / 23 B；改全部金额：公开逐行 37 ms / 25639 B，列 columns 58 ms / 2768 B。字节减少不等于渲染提速，原因尚未定位；1000 行已加载页面内重置安装到 callback，公开逐行/列 sparse/columns/whole 为 24/62/58/64 ms，并非应用冷启动。
  - **驱动修复与覆盖：** 失败运行〔已清理〕 在公开逐行 append 时拒绝跨 realm 行对象；页面内 JSON 还原参数后另建成功运行。归一化在计时前完成；同次修复将 density reset 的夹具归一化移到安装计时前，旧密度报告的安装时间包含这项 harness 成本，不回填。补丁形状回归覆盖全部 80 个组/场景，VM 驱动回归覆盖跨 realm append、结构变化与 callback fence；完整实验回归两种条件各 107/107，公开检查各 49/49、类型与示例通过。审计器已有 `results.json` 识别，补充了 wechat-columns 目录的覆盖回归。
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
  - **微信窗口验证已执行、整体未通过：** [run-wechat-window.mjs](../../benchmarks/run-wechat-window.mjs) 比较四组、100/1000/5000 行、17 步、一轮预热与三轮正式采样。9504 运行〔已清理〕 的 612 个正式步骤与 816 次业务模型、范围、每行真实 WXML dataset/32px 高度、HIGH/LOW 分支、占位高度、绑定数、callback 栅栏与实际补丁独立重放通过，SDK exception 0；窗口首次安装始终为 30 个真实行节点与 30 个绑定，隐藏时二者归零，恢复后重建。原生滚动调用 wx.pageScrollTo 并捕获真实 onPageScroll，仍不是物理触控；按 key 更新不是点击。随后宿主 JSON 字节的样本相等断言因原生 __webviewId__ 位数变化失败，未达到最终哈希校验，不能用作成功性能报告。汇总现保留中位数/min-max和原值，模型/补丁/节点等断言不放宽。[9505](../../benchmarks/results/wechat-window-runs/2026-10-13T20-23-47-479Z-6e639c48/run.json) 与 [9506](../../benchmarks/results/wechat-window-runs/2026-10-13T20-25-48-082Z-428b1caa/run.json) 的新封签复跑启动探测超时，均保留失败；配置诊断与限制见 [gotchas.md](gotchas.md)。实验回归开发/默认各 128/128，公开检查各 49/49、类型与示例通过。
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

## 本轮执行与后续保留（2026-10-14）

用户要求推进上表两项高优先级（TSX 原生自定义组件、应用级构建）和两项中优先级（TSX 性能/体积、开发体验），并先记录遗留事项。按原生组件 → 多页共享构建 → watch/source map/诊断 → 当前产物测量的依赖顺序实现与验收。

| 优先级与事项 | 本轮结果 | 未覆盖边界 |
| --- | --- | --- |
| 高：TSX 原生组件 | properties、triggerEvent、静态具名/默认 slot、生命周期、独立 owner/bridge 与样式隔离；两页一组件 [示例](../../examples/tsx-app/README.md) 可运行 | 物理输入、真机及完整微信 JSX 类型仍缺 |
| 高：应用级构建 | buildApp 处理多页/组件、App 与 JSON/WXSS、唯一共享 runtime、路由校验、编译失败保留旧产物与输出所有权保护 | 分包、业务公共 chunk、发布布局未实现；磁盘复制不是多文件事务 |
| 中：开发体验 | CLI build/watch、内容变化与新增导入/配置 helper 重载、错误恢复、原始 TSX map/源码行列诊断 | watch 只覆盖 root 内，非 HMR、非类型检查；不自动控制微信工具 |
| 中：TSX 性能/体积 | 叶路径直连 bridge，快照前去除被覆盖路径；交错初始化对照约减少 35%，单行 104 → 73 B，应用 vendor 121649 → 54667 B | 首屏模板元数据仍较原生大；未覆盖真机/完整冷加载 |

验证：check 开发/默认各 85 项、实验回归各 147 项，类型与全部示例通过。[当前模拟器性能](../../benchmarks/results/wechat-tsx-performance-runs/2026-10-14T10-38-24-342Z-976e5ef4/README.md) 24 次挂载/72 次更新、exception 0；应用完整运行〔已清理〕 十项通过、恢复原工程身份。verifier 等待 handler 返回的真实导航 Promise，解决只等路由就继续的返航超时；旧失败与恢复证据均保留。初始化受控交错结果、叶补丁与裁剪细节见 [当前成本](evidence-status.md#tsx-应用与当前成本2026-10-14)。

用户随后要求解决的四项当前状态：

| 项目 | 当前结论 | 验收与剩余 |
| --- | --- | --- |
| 高：TSX 初始化 | 重复行传输图/快照已移除，祖先覆盖在快照前处理 | [交错对照](../../benchmarks/results/tsx-cost-runs/2026-10-14T10-41-18-521Z-6e35c9d3/README.md) 前后各 96 VM，1000 行 33.708 → 21.917 ms；旧高波动样本不拿来计算收益 |
| 高：旧 path undefined | 未闭环，不宣称修复 | 20 项包探针〔已清理〕 排除新版的三种简单缓存时序假说；旧 NW 故障现场的 main/raw 来源仍缺 |
| 中：返航验收超时 | 已修复验收器的导航完成边界 | 最新同源码十项一次完整通过，未加长等待或修改应用 |
| 中：补丁/运行时体积 | 叶路径与应用导出裁剪已实现 | 1000 行单项 73 B、vendor 54667 B；首帧模板元数据仍待后续独立优化 |

用户随后要求“完成前两个”，本轮范围是旧编译问题取证闭环，以及 5000 行/组件 lists 的模拟器覆盖。第一项 [只读审计](../../benchmarks/results/wechat-compiler-history-runs/2026-10-14T12-03-46-874Z-e279c781/README.md) 完成，60 份留存日志没有找回故障时 main/raw 对象，旧 NW 包已不存在；根因仍开放，不能声称已修复。第二项公开 API 范围已补齐：[三臂正式运行](../../benchmarks/results/wechat-column-component-runs/2026-10-14T12-35-35-250Z-306c2f16/README.md) 100/1000/5000 行共 243 个正式步骤、369 次核对，[组件内部多行 lists](../../benchmarks/results/wechat-component-lists-runs/2026-10-14T12-05-08-612Z-c6788efd/README.md) 共 48 项，均 exception 0。完整旧矩阵在内部 bridge 5000 行 install 超时，含 Vue 四组在 5000 行 move 超时，均保持失败；不能说两个目标已经全部关闭。范围、数字与失败统一见 [收尾报告](../../benchmarks/results/component-followup.md)。实验回归开发/默认各 155 项通过，公开 check 各 85 项、类型与示例通过，来源核对保留原产物与宿主 helper 漂移。双表同时显示 10000 个原生行视图的未收敛场景另留 [诊断](../../benchmarks/results/wechat-component-boundary-runs/2026-10-14T12-11-31-904Z-ebe4843e/README.md)，不以切换显示后的成功关闭。真实输入、设备等条件满足后再验收；首帧元数据、更完整 JSX、分包/发布布局和实验列/窗口集成不自动扩范围。

以下仍须后续处理，不能由本轮实现自动关闭：

- P1 真实鼠标/键盘输入：新版微信工具窗口控制接口无法绑定；显式事件派发不替代原生输入。
- 真机功能、完整冷启动、RSS/渲染内存和更新成本：2026-10-19安卓系统输入31项通过、2条输入完整性失败，输入按用户要求暂停；[页面callback及所属进程PSS/RSS](../../benchmarks/results/tsx-workbench-android-performance.md)两轮500操作/60快照与按id对照完成。冷启动、FPS、独立JS heap与长时泄漏未覆盖。
- 旧 `path undefined`：非法参数及 raw 路径已捕获，故障时 main 返回值/backend 缓存来源与时序未闭环；禁止盲目重编译、换端口或修改安装包掩盖问题。
- 公开组件仍有原生安装/更新差距；公开 data/lists 的 5000 行三臂与组件内部多行功能验收已完成。完整旧矩阵的内部 bridge 安装及 Vue 5000 行重排仍超时，双表同时显示 10000 个原生行视图仍未收敛，均不继承局部成功。
- TSX 实验窗口化/列投影、动态行高、批量 API 公开化及自动策略阈值：独立原型不等于已集成，之后按证据与 API 评估推进。
- 更完整 JSX：2026-10-19已补齐成员组件、组件spread、有限键原生spread与异步边界的编译/VM回归；原生ref、完整微信类型及新增能力的模拟器/真机验收仍待办，不等于全Solid/Web兼容。
- 分包、npm 发布依赖布局与 HMR：应用共享构建和 watch 不自动代表这些能力完成。
