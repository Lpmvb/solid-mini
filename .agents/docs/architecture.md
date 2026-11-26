# 结构

草稿：AI 从仓库现有证据整理，未经人工确认。

## 一句话

把 Solid 的响应式图映射到微信的 `setData`：框架拥有“变更怎么送到原生层”，业务只声明数据形状并在需要时调用列表 API。

## 单元与边界

| 文件 | 负责 | 不负责 |
| --- | --- | --- |
| [src/runtime.ts](../../src/runtime.ts) | `definePage` / `defineComponent`、`data` 与 `lists` 声明、方法安装、生命周期与 owner 作用域、保留名与冲突校验 | 具体的补丁形状、JSON 编码细节 |
| [src/json.ts](../../src/json.ts) | 快照、严格 JSON / 普通对象校验、路径与不安全键判定 | 何时提交、提交几次 |
| [src/binding.ts](../../src/binding.ts) | 共享绑定订阅；组件缓存追踪结果并本地应用首值，保留普通 effect 的挂起与错误处理 | 全局 flush、原生确认与补丁形状 |
| [src/bridge.ts](../../src/bridge.ts) | 每个宿主一个桥、至多一个在途请求；同页已 settle 的桥共享原生绘制批次，各 channel 独立确认 | 每个绑定内部的状态与依赖、推进 Solid 全局队列 |
| [src/list-binding.ts](../../src/list-binding.ts) | 私有品牌与弱引用连接器契约，供runtime验证和连接列表 | 行store与投影算法 |
| [src/list.ts](../../src/list.ts) | 声明列表：按 key 的行 store、稀疏字段路径补丁、结构改动整表回退、行订阅随宿主销毁 | 业务的行索引、setter、effect 映射、待处理状态 |
| [compiler/index.mjs](../../compiler/index.mjs) | TSX 转换为命名 WXML 模板、惰性绑定/props/事件；页面/原生组件注册、原始 TSX map | DOM、完整 JSX |
| [compiler/app.mjs](../../compiler/app.mjs) | 多页/组件配置、单份 vendor、隔离编译、产物所有权、root 内容 watch | 分包、HMR、业务公共 chunk |
| [compiler/cli.mjs](../../compiler/cli.mjs)、[config.mjs](../../compiler/config.mjs) | build/watch 入口、Worker 中重新加载配置和 helper | 任意配置函数序列化、类型检查 |
| [src/renderer.ts](../../src/renderer.ts) | TSX 逻辑树/owner 挂卸、动态数据路径、列表身份/重排、事件 ID、页面/原生组件独立 bridge | DOM diff、原生组件之间共享局部状态 |
| [src/jsx-runtime.ts](../../src/jsx-runtime.ts) | JSX 基础标签和事件类型 | 自动 JSX 的 jsx/jsxs 函数 |
| [src/index.ts](../../src/index.ts) | 公开导出与类型导出 | — |

## 关键判断，以及为什么在那里

- **普通data页面不静态依赖列表投影。** runtime只导入list-binding的品牌校验/连接器，createList/bindList注册捕获自身definition的连接器；原投影、共享bridge、owner与清理路径保留。WeakMap不会强持有已丢弃binding，伪造对象仍不能通过校验。这样未使用列表的应用可以移除列表算法，不需新增公开API或改变深层JSON追踪。同配置五文件对照〔已清理〕重新构建封签旧源码，Solid 48452→46187 B（-2265 B，4.67%），Vue/Native不变；不推导启动、TSX或设备收益。
- **业务只声明，不搬运状态。** 业务给出 `key` 与展示 `fields`，其余（行订阅、字段路径、确认缓存、批处理、结构回退、失败恢复、清理）都在 `list.ts`。这是“框架处理、业务声明”这条线的落点：见 [../solid-mini/docs/performance-frontier.md](../../docs/performance-frontier.md) 的职责表。
- **确认必须绑定到真正发出去的那个值。** 桥在提交时记录每 channel 的帧，只有对应的原生 callback 才能确认它；迟到或重复的回调不能确认更新的请求。这条规则由测试固定，见 [tests/runtime.test.mjs](../../tests/runtime.test.mjs)。
- **编码只属于即将提交的帧。** 通用 `data` 绑定在 tracked phase 深拷贝并校验快照，但 JSON 指纹延迟到 `prepare()` 才计算并挂在帧上；标量直接比较。这样背压期间的中间值不付编码代价，也不会因为缓存被改而误确认。语义边界（`null` / `undefined` / `-0` / 对象与标量切换、非法值报错后恢复、反回旧值仍提交）由 [tests/encoding.test.mjs](../../tests/encoding.test.mjs) 固定。列表绑定走 `list.ts` 自己的字段编码与确认缓存，不经过这条路径。[同输入编码对比](../../benchmarks/results/encoding-runs/2026-10-13T20-41-05-247Z-639d492d/README.md) 量化背压收益；严格快照成本仍存在，不据此推断 WXML 或设备性能。
- **结构改动故意整表回退。** 追加、删除、清空、以及 `bindList` 遇到重复 key 或非路径字段名时，都发整表或全列表，而不是尝试尾部索引补丁；尾部补丁尚未实现，这是有意的正确性优先取舍。
- **一次只飞一个请求。** 桥不排队、不轮询：失败的帧留在 channel 上，只有下一次更新到来才会重试，避免在原生命中失败时自旋。
- **已 settle 的同页提交共享原生绘制边界。** 模块队列在自然 `onSettled` 后按 `getPageId()` 分组，有多个支持能力的宿主才调用原生 `groupSetData`。它同步执行各桥的 drain，不推进 Solid 队列，也不把不同宿主的补丁/确认合并；不同页、单宿主或能力缺失回到原路径。原生 group 在进入回调前失败时逐桥报告，等待后续更新重试；卸载从待提交队列移除。首帧仍局部初始化，背压回调仍由各桥独立处理。能力依据见微信官方 [Component typings](https://github.com/wechat-miniprogram/api-typings/blob/master/types/wx/lib.wx.component.d.ts)，边界由 [bridge-group.test.mjs](../../tests/bridge-group.test.mjs) 固定；[混合安装定位与实测](../../benchmarks/results/component-install-fix.md) 说明为何需要它。不同 bundle 的运行时副本不共享此队列。
- **组件首帧局部提交。** setup 校验并安装方法，先执行 `onAttached`，再在捕获的组件 owner 中连接绑定。`binding.ts` 为组件缓存一次 tracked read，复用到本地首值与普通 effect；bridge 在连接完全部 data/list channel 后合并首写，不处理其他 owner 的队列。页面初始化与全部后续更新仍走 settle。Solid 未提交的 hook 写入在随后 settle 可见，不能为了首帧强制暴露它们；挂起与上游错误交回普通 effect，避免捕获 `NotReadyError` 或暴露内部 `StatusError`。契约见 [component-initial.test.mjs](../../tests/component-initial.test.mjs)。
- **组件只观察声明的属性子树。** 将属性名组合成一个 `property.**` 观察器，无属性则不注册；自己的 data/list 提交不再使属性 signal 失效。同引用对象与数组的原地修改仍由子树通知驱动，不能用引用相等跳过。契约见 [runtime.test.mjs](../../tests/runtime.test.mjs)，受控读取计数见 [诊断](../../benchmarks/probe-component-observers.mjs)；Node 读取计数不代表模拟器耗时。
- **实验不能变成事实上的公开 API。** 紧凑数值列和批量列仍留在 `benchmarks/`；TSX 已在用户要求开始实现后形成独立首个切片，不自动公开实验列模型。TSX 业务可保留公开行数据 API；renderer 的已知路径直接生成叶补丁，不再接第二层 connectList，未接入实验列模型/窗口化。
- **TSX 逻辑组件与原生组件边界分开。** createComponent/Show/Context 使用实际 solid-js client 核心，props 由编译器生成为 getter。模板 descriptor 捕获 Solid owner，renderer 在该 owner 下建立绑定和事件子 root；条件替换显式释放子 root，事件 ID 单调增长。一个页面逻辑树汇入一个实际提交 bridge，pending 祖先路径覆盖后代路径，背压期间只保留当前树。平台 hooks 跟随注册 owner 取消，动态创建时通过 owner context 继承宿主 scope，优先于当前同步 scope，避免其他页面 setup 干扰；派发遍历快照，清理 hook 不会跳过下一项。见 [TSX 契约](../../tests/tsx.test.mjs) 与 [能力边界](../../docs/tsx.md)。
- **列模型先验证自己的数据契约。** [column-list.mjs](../../benchmarks/experimental/column-list.mjs) 将元数据行与热字段列分开，自己维护 key 与索引一致性；结构变化重发完整视图，提交与确认复用私有 bridge。原型已有行为、Node 更新、GC 后堆、模拟器 WXML/callback 与条件矩阵证据，真实点击与真机尚未验收；模拟器上整列更新字节减少但 callback 慢于公开逐行。[同模板原生对照](../../benchmarks/results/wechat-column-cost-runs/2026-10-13T21-01-09-058Z-0b78e1a1/README.md) 将主要差异定位到可见列模板的原生更新链路：直接 `setData` 与框架组同补丁耗时接近，隐藏行节点或删除条件节点显著降低耗时。[七组局部对照](../../benchmarks/results/wechat-column-layout-runs/2026-10-13T21-34-27-530Z-1d5c3430/README.md) 保持平铺数据与 25 B 补丁不变，仅改热字段为动态下标表达式，5000 行单项 callback 中位数从 79 ms 升到 1934 ms；标量分列改命名模板从 1963 ms 降到 728 ms，仍慢于平铺。表达式组织已是隔离出的贡献因素，但内部求值/依赖分析/diff/传输尚未独立计时，不证明内部算法。命名模板不是自定义组件，组件边界与框架集成仍待验证。原型不具备公开行 store/accessor 的全部能力，进度见 [work-plan.md 第 6 项](work-plan.md#6-通用模式与后续优化进行中)。

## TSX 列表

实际 Solid For 负责 key/对象身份与组件 memo；renderer 按返回结果身份保留行 root，生成原生 wx:for 的稳定包装 key。绑定直接记录变化路径，单个 channel 在 prepare 中先剔除被祖先覆盖的后代，再严格快照实际提交值；首屏完整根只复制一次。单行属性/文本只发对应叶路径；结构变化标记整个 items，但若该 items 曾以自身路径发出、且已确认的每行包装与 node 都原位不变，只按 `items[i]` 发新尾部（投影包装在 node 替换时不变，故两者都比对；祖先路径发出或提交失败即丢弃记录，见 [追加回归](../../tests/tsx-append.test.mjs)），嵌套路径 accessor 随行索引移动。取消每行 revision、重复投影及第二层 connectList 通道，业务 createList/bindList 保持原语义。bridge 独立保存提交帧，失败重新标记路径并等下次更新，不自旋；卸载取消全部 root/事件。见 [tsx-list 回归](../../tests/tsx-list.test.mjs) 与 [受控成本](../../docs/tsx.md#当前性能与体积)。

相邻动态数组/accessor/For 共享一个原生行投影：逻辑组和 owner 保留，只有传输给 WXML 的行展开，避免同一 `sm_list` 连续递归在 exparser 中漏显。共享 WeakMap 将叶包装映射到当前扁平索引，重排后叶补丁仍命中原行；结构协调期间暂缓刷新，末尾一次展开，避免逐叶重建列表。固定原生行体仍走原紧凑路径，真实模板/宿主边界不跨界展开。[5项契约](../../tests/tsx-groups.test.mjs)覆盖错误保留、状态/事件、重排叶路径、背压失败与卸载；双引擎各18步原生审计〔已清理〕覆盖实际文字/顺序/几何及清理。这是兼容修正，不是性能提升或任意递归层级的证明。

### 无状态原生行是数据

2026-11-10，AI实现，未经人工确认。`<For each={X} keyed={row => row.id}>{row => <tag attr={row()} />}</For>`（For只有`each`与`keyed`两个属性，`keyed`是取单个字段的箭头函数，行体是只把`row()`传给一个非事件属性的原生自闭合标签）不再创建Solid行：编译器把它写成一个普通绑定槽 `<block wx:for="{{vN}}" wx:key="id"><tag attr="{{item}}"/></block>`，并在模板的`keyedRows`里登记key字段。原因有两个，都来自[单因素对照](../../benchmarks/results/upstream-arms-probe-runs/2026-11-10-lists/README.md)：

- 行包装`{k, v0}`与`item.v0`是页面侧剩余差距的唯一来源（Native页面上单加包装：删除一项+13 ms、单项整表更新+9 ms、整表更新+5 ms、选中一项+3 ms；block、嵌套路径、动态模板嵌套都没有成本）。行要成为`item`本身，key就只能是行自己的字段，所以需要用户声明。
- 这种行没有状态、事件和子节点，逐行owner/effect只带来创建、整表更新和卸载时的逻辑线程成本。

renderer对该槽只做一次`deep(each)`读取，再逐行处理：按key取上次已发送的快照，内容相同就复用（不复制、不发送），否则重新快照。保留行都在原位且至少有一行未变时，变化行和追加行按 `vN[i]` 发送；缩短、重排导致全部下标变化、或首次，发送整个数组。null/undefined/false按空数组。行不是带文字/有限数字key的对象、key重复、或源不是数组时，报告错误并保留上次有效列表（整表一起保留，不再逐行隔离）。校验和行快照都在追踪读取阶段完成（只读已提交的上次快照，不改状态），与其他绑定一致，所以`Loading`能挂起、`Errored`能接住这些错误；写入阶段只比较身份并标记路径。契约见 [tsx-keyed-rows 回归](../../tests/tsx-keyed-rows.test.mjs)。

取舍：每次变化都要扫一遍整个列表（此前单行变化只动一行）。模拟器上1000行单项更新仍是19.8 ms（Vue 50.5），因为只发一行；但几万行列表上的高频单行更新会付出这次扫描，届时应回到逐行模式（去掉`keyed`函数或给行加第二个属性即可）。不满足上述形状的For全部保持原路径。

已排除、不要重试：
- **顺序数组加行表**（`wx:for="{{order}}" wx:key="*this"` + `rows[item]`）。动态下标取值让视图层失去按路径更新：Native臂上删除一项50.5→69.8、单项叶子更新反而比发整表慢（55.8对45.5）。
- **整表更新改发1000条叶子路径**：55.3对55.8，无收益；这一格的成本在1000个组件的属性更新。

## TSX 递归模板传输边界

相邻数组展开不能跨实际模板节点消除重入。attach沿当前原生作用域传递命名模板集合，实际重入时保留逻辑record并额外包为`{t:'sm_recursive', node:record}`；子路径追加`.node`，结构变化标记外路径，重排继续使用动态祖先路径。新原生组件处重新计算模板祖先；普通无重入路径没有额外原生实例。

每个入口生成`<入口名>.recursive/index.js/json/wxml`，复制本入口模板定义并自注册`sm-internal-node`。相对usingComponents路径上移一级，原生属性别名经native对象传入。helper不创建Solid owner/bridge；绑定事件通过专用`__sm_relay`逐层转交原始事件，原renderer按原事件ID分发；业务同名smrelay事件不作特殊解包。[四个新工程各8步独立原生审计](../../benchmarks/results/tsx-template-boundaries-audit-runs/2026-10-18T13-26-25-379Z-c2b89b82/audit.json)与[四项Node契约](../../tests/tsx-boundaries.test.mjs)覆盖重排状态、叶路径、延迟回调、事件与卸载。

内部组件使用virtualHost/shared，仍有原生组件作用域：id会加前缀，页面查询需要深层选择器；递归slot转发、复杂样式选择器和更深层级在 2026-11-26 结束后续验收，不能承诺透明边界。helper模板当前逐入口复制，JS未随minify选项压缩；必需文件必须全部计入体积。这是原生呈现兼容修正，不是性能优化。

后补默认exparser/glass-easel各8步的[具体深层递归审计](../../benchmarks/results/tsx-template-depth-audit-runs/2026-10-18T13-59-04-216Z-4520f9a6/audit.json)通过：b/c额外16/8层包装，对应17/9个实际传输边界，仍保留状态、原生合成事件、重排叶更新与卸载。不外推任意深度。这几步不证明 slot、样式或查询等价。

## TSX 原生组件与应用构建

原生文字校验仍逐槽保留，不依据“整对象很慢”直接合并订阅或改为通用叶diff。[三个单因素诊断](../../benchmarks/results/tsx-optimization-investigation.md#订阅验证与模板依赖的继续隔离)中，完全禁用校验仍有差距且失去语义，文字分支拆分无收益，回退条件传参使大列表追加变慢，均未采用。当前TSX与WXML整表更新都发送完整数组；应先量化生成模板的失效/更新工作量，不能把TSX整对象快照单独认作根因。后续优化仍须保留独立错误/挂起、owner与清理语义。

原生组件入口通过 mountComponent 复用 defineComponent 的属性/owner/清理契约；普通导入的逻辑组件不注册原生 Component。函数树在 setup 中执行以注册 hooks，renderer 的原生提交门在用户 onAttached 成功后才打开；hook 抛错时不写首帧。hook 的业务 signal 写入仍由 Solid 随后结算，不能全局 flush。单个原生组件拥有自己的 bridge、属性与事件 ID；triggerEvent 使用真实原生绑定返回父宿主。静态 slot 与样式边界遵循原生配置，JSX 自定义标签必须显式声明类型和 usingComponents。契约见 [tsx-app.test.mjs](../../tests/tsx-app.test.mjs)。

原生组件入口中未遮蔽、未重新赋值、非 rest 的单一 props 参数，其已声明属性的静态成员链文字读取直接生成 WXML 原生属性绑定。模板用平坦的 `__sm_p_<property>` 别名显式传递属性；普通逻辑组件参数、计算索引、可选链和复杂表达式仍走通用 renderer。正常标量属性不再生成 `sm_text` 投影或回写；renderer继续验证值，非法值通过局部补丁保留上个有效文字并报告，恢复时以null清除override；WXML按override存在性选择回退。2026-11-10起文字位不再带通用子树占位：原生属性是JSON，数组按扁平拼接的文字作为override发送，函数/模板按非法值处理（见下节“固定根由WXML绘制”）。标量编译使用true检查、短路和零值保留，常见非零数字/非空字符串减少重复属性读取；bool/null/undefined仍显式编码为空字符串，0/-0显示0，不能把null直接交给WXML。[两次同载荷诊断、46项原生值域及13执行产物等价](../../benchmarks/results/tsx-optimization-investigation.md#标量空值分支的编译优化)通过，创建/最大追加没有一致收益。相邻直接数组组在行投影前展开，避免sm_list再次嵌套而缺字。相邻动态accessor数组与嵌套For已有双引擎专项验收（见上节）；跨真实模板边界的任意递归不在该证明范围。17种最终原生值域/错误恢复及旧版对照〔已清理〕独立通过，旧版空值和直接嵌套数组错误不再被Node归一化掩盖。 参数写入检查覆盖普通/解构赋值、for…of/in 循环赋值、增减与 delete，任一可能改写均回退通用路径。正式测量后这项编译期保护变化已用10个应用执行产物与4个Hello World产物逐字节相同〔已清理〕桥接被测构建；未把新编译器源码哈希冒充原测量哈希。

可静态确定的原生组件根模板直接内联，不再逐实例传输根模板名；其余根返回形式保留动态模板。固定根仍有普通绑定或子模板时以 `__sm.r` 就绪标记保留首帧门槛，否则由WXML直接绘制（下节）。来自 `solid-js` 的真实 For（支持导入别名、排除遮蔽），在无 fallback、回调直接返回一个原生自闭合标签时内联行体。编译器向 renderer 传递该 child 的固定模板身份，行投影直接使用 `{ k, v0, ... }`（k为数字），省掉重复模板名及 node 包装；原来的 Solid For、key、owner、事件和行状态仍保留。未静态确定的行继续使用通用记录。renderer 仅在整表每行的全部绑定都脏时合并为一次 items 提交，部分字段/部分行仍写叶路径；回压、失败重试和卸载契约不变。契约见 [10项 native text 与内联/密集更新回归](../../tests/tsx-native-text.test.mjs)。10月17日[上一版同协议正式复测](../../benchmarks/results/upstream-tsx-runs/2026-10-17T14-23-42-550Z-5d6c67f3/README.md)及独立审计已通过564样本、576动态与12静态检查；清空后新增1000行478.7→286.7 ms、整表更新141.0→94.7 ms，该版仍为同轮WXML的1.21/1.54倍，未全面同速；递归修正前动态组与标量编译优化的正式复测已通过564记录/576动态/12静态与独立审计，创建/整表/大列表TSX/WXML为1.22/1.47/1.31倍，见[当前报告](../../benchmarks/results/upstream-tsx.md)与[继续调查](../../benchmarks/results/tsx-optimization-investigation.md)。独立44步原生文字/顺序诊断不混入正式均值；Hello World含vendor代价为+1280 B（约2.5%）。

buildApp 先 canonicalize 源/输出/入口路径，在独立目录编译全部入口；runtime-usage 按最终 CJS 的符号引用汇总实际导出（含 App），再生成唯一 vendor。未知 namespace 逃逸/动态索引回退全量，flush 保留；直接 buildRuntime 默认全量。编译成功才复制产物。所有权清单拒绝覆盖外部手改文件，仅清理自己旧产物；这保护编译失败，不承诺磁盘复制失败时跨文件事务。watch 按 root 内文件内容串行重建，捕捉新增导入与 rename-save；配置 Worker 每次重新加载 helper。root/outdir 变化需重启，root 外依赖、分包和业务共享 chunk 尚不支持。原始 TSX map 在同一 TypeScript 转换链合成后交给 esbuild。

### 固定根由WXML绘制

2026-11-10，AI实现，未经人工确认。目的：原生组件列表的创建成本不再包含“每个实例一次首帧setData”。模拟器上1000个实例的这次往返及其门槛块是TSX慢于Vue Mini的最大单项；证据与逐步贡献见[诊断对照](../../benchmarks/results/upstream-arms-probe-runs/2026-11-10/README.md)。

- **表达式下沉。** 原生组件入口里，属性值若只由字面量、模板字符串、三元、`!`、`===`/`!==`/`&&`/`||`/`+`/`-`/`*`、原生属性成员链和根状态读取组成，编译器把它写成等价WXML表达式，槽位与文字共用 `nK`：`attr="{{nK ? nK.v : (表达式)}}"`。含引号、花括号、反斜杠、`<>&`、换行或形似内部槽位（`v0`/`e1`…）的字符串字面量不下沉，回到普通绑定。
- **根状态。** 入口函数顶层 `const [x] = createSignal(字面量)`（`createSignal` 来自 solid-js/solid-mini 且未被遮蔽，`x` 在函数内只声明一次）可在**根模板**里以 `x()` 下沉：值放在宿主顶层数据 `__sm_sN`，字面量初值写进 `Component({ data })`，renderer只在值偏离已发送值时发送该键。只限根模板，因为嵌套模板靠显式别名取数，跨模块的中间模板不会转发状态。
- **eager根。** 固定根没有普通绑定（`vN`）和子模板（`cN`）时不带门槛块，renderer不发首帧，`__sm`在首次override前保持undefined（WXML对其成员读取得到undefined）。
- **事件。** 固定根每个宿主只有一个实例，内联WXML直接写槽位名（`data-sm-tap="e0"`），不再发送handler ID；行模板仍用每实例递增ID。handler在事件触发时才读取（边界内仍是响应式绑定），挂载时读一次只为校验类型。
- **校验不进响应式图。** 下沉的槽位只依赖原生属性和根状态，renderer在这两者变化时直接重读校验（`onNativeProps`内部钩子），不再为每个槽位建memo/effect；首次出现非法或数组值时，该模板的槽位才各自转为普通绑定并负责override与报错。
- **属性signal按属性惰性创建，属性相等不算变化。** 属性getter在没有追踪上下文时直接读宿主`properties`；某个属性第一次被追踪读取才创建它自己的signal（此前是整个props对象一个signal，任一属性变化都会让读其他属性的effect重跑，[组合契约](../../tests/solid2-surface.test.mjs)暴露后改为逐属性）。此后父级重设对象属性时，结构相等的数据不写signal（非普通对象、含跨realm对象一律视为已变化）；没有signal的属性每次更新只跑上面的槽位校验。signal表本身也在首次追踪读取时才分配：每实例多两个空对象就让Node里5000个组件的卸载从约9变成17 ms（GC落点），见[陷阱](gotchas.md#模拟器对照与模板成本2026-11-10)。
- **原生组件的根attach不另建root。** 它与宿主owner同生共死；宿主owner上注册的生命周期hook也不再登记移除回调。

代价与取舍（2026-11-26 用户把这些算作完成，维持当前实现，不再等待裁决）：

- eager根在JS运行前就显示。非法文字值会先按WXML原样闪现一帧，再被override盖回上个有效文字；组件函数或用户onAttached抛错时，骨架仍然可见而不是空白。
- 原生属性文字位不再支持函数/模板值；数组渲染为拼接文字而不是多个文字节点。
- 依赖props对象引用变化（而非内容变化）的业务effect不再被相等数据触发。

已排除、不要重试：页面模板全内联、嵌套数据路径、observer的各种形式（通配/不带通配/属性级/空函数体，与完全去掉相差都在3 ms内）、用WXS函数合并文字保护，在模拟器上都没有可分辨收益。每个false的`wx:if`模板占位是真实成本（5个占位约占1000行创建的30 ms）。行包装`{k, v0}`是页面侧差距的来源，keyed单属性行已不再使用它（见[无状态原生行是数据](#无状态原生行是数据)），其余列表仍带包装。

更正：此前记“去掉override判断、简化文字表达式没有收益”是被行包装和噪声盖住的结论。去掉包装后重测，1000行整表更新中文字位的空值规范化（每个文字位读三次属性）约占6 ms，override存在性判断约2 ms（噪声内）。规范化承担“bool/null显示为空”的语义（WXML会把null显示成字面`null`）。按TS类型改成单次读取会让类型与数据不符的值闪一帧，不采用。keyed单属性行的坏数据继续让整表保留上次有效值。

## Solid 2 非 DOM 核心适配

2026-10-19 用户明确要求“完整支持，除了 SSR 和 DOM 相关”。该范围仍在。2026-11-26 精确钉到当时的最新稳定版 `solid-js` / `@solidjs/signals@2.0.4`，不写范围版本，不新增响应式引擎；[兼容文档](../../docs/solid2-compatibility.md)统一维护矩阵与平台限制。包根转出上游核心 API，ComponentProps 同时支持 Solid 函数组件参数提取与既有原生声明映射；共享 vendor 对所有入口统一重定向边界适配与 attribution/refresh 子路径。development、observe、默认条件互斥选择一套引擎，App 入口和页面规则一致。

[solid.ts](../../src/solid.ts)只用上游公开 Context、createComponent 和边界 API，为 Errored/Loading/Reveal 及底层边界的 children 提供 readiness 上下文。WXML 模板记录不属于上游可透视的 accessor/数组；[renderer](../../src/renderer.ts)仅在边界内以惰性 memo 预读绑定、事件类型、native text 和 child 输出，让上游观察 NotReady/error，并按其语义保留旧内容、切 fallback 和控制 Reveal。2.0.4 的 user effect 在计算阶段出错后仍会跑 error arm；边界内的子树输出必须重新抛出，页面 `onError` 才不会同时看到这份错误。普通无边界绑定仍采用原来的错误隔离与背压。不能把所有用户绑定改成 render effect 或吞掉挂起来伪造兼容。桥接里的 `deep()` 经过 [trackDeep](../../src/binding.ts)：2.0.4 对 `undefined` 不会提前返回。

attach 对嵌套 accessor 分层 memo：内层边界输出改变不重建外层 JSX 表达式和 owner；每层依赖与清理仍由上游管理。事件 getter 持续观察，闭包指向当前 handler 或空值，挂载 ID 保持稳定；卸载移除 ID。逻辑 children 保留独立项，Fragment 的表达式保持惰性，避免 Switch/Match 看不到候选或 Fragment 固定首值。

原生 spread 需要静态 WXML 属性名：编译器按实际源路径用 TS6 checker 懒推导有限属性并合并 union 键，沿用最近tsconfig的类型路径别名，将实际读取的类型文件、配置及依赖列入构建inputs，生成共享 merge/getter 和已声明属性；开放索引/any/unknown 编译报错。[nativeProps](../../src/renderer.ts)检查额外运行时可枚举键，拒绝类型断言绕过后的静默丢属性。逻辑组件 spread 不受这项原生属性名约束。根模板/For 内联无法静态识别新的表达式形式时沿用通用 renderer，不牺牲正确性强行优化。

证据：[18项组合回归](../../tests/solid2.test.mjs)、[上游导出/去重/裁剪/observe](../../tests/tsx-runtime-usage.test.mjs)、[编译与原生spread](../../tests/tsx.test.mjs)、[正负类型](../../tests/tsx-types.tsx)。旧测量归属原构建。自动 HMR 与分包不做。

## 生命周期

- 页面/组件 setup 在一个 owner 作用域内运行；`onCleanup` 与列表行订阅都挂在这个 owner 上，宿主卸载即取消。
- 同 key 的外部行对象被替换时，旧行订阅销毁、新行订阅建立——即使这会产生一次短暂的重新订阅与回退。

## 证据

- 当前源码静态文章：[新封签工程58元素/文字验收](../../benchmarks/results/tsx-current-static-acceptance-runs/2026-10-18T14-01-23-862Z-3ecaeb1e/acceptance.json)；[最后测试工程归档关闭](../../benchmarks/results/wechat-all-authorized-release-runs/2026-10-18T14-01-37-561Z-d5596c8f/release.json)，窗口0。

- 当前[公开检查](../../benchmarks/results/public-runtime-checks-runs/2026-10-18T13-55-35-635Z-d71322e4/checks.json)开发/默认各105项、类型与示例通过；[兼容回归](../../benchmarks/results/tsx-compatibility-checks-runs/2026-10-18T13-55-35-637Z-d5b29c3f/checks.json)各444项通过。包含递归边界的四项Node契约与宿主隔离、背压、错误恢复、JSX/For/原生组件类型和示例构建；测量边界见[evidence-status.md](evidence-status.md)。
- TSX 任务清单通过 14 次原生 WXML 核对〔已清理〕；事件为显式派发，并非物理输入、设备或性能测量。
- 公开 API 的补丁形态与耗时：Node 见 [../solid-mini/benchmarks/results/public-list.md](../../benchmarks/results/public-list.md)，微信模拟器见 [wechat-list](../../benchmarks/results/wechat-list/README.md)。
