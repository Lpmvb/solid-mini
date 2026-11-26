# 坑

草稿：AI 从仓库现有证据与已发生的失败整理，未经人工确认。每条都是已经付过学费的。

**关闭前先核对会话中最新授权，不能沿用已经被覆盖的逐窗限制。** 用户2026-10-17明确要求“继续完成 关闭所有”，覆盖此前保留9572及其他失败窗口的要求。本次先归档15个项目的目标、PID、工程文件与哈希，再逐一关闭；最终项目UI PID均不存在，自动化端口均断开，回执〔已清理〕确认15→0。失败记录与归档文件保留；后文逐窗授权是当时的历史边界，不能再据此重复询问同一关闭范围。首次归档因先创建cp目标目录触发EEXIST，尚未关闭任何窗口；修正为只创建父目录后使用新运行目录完成归档，不覆盖失败回执。

## 复杂工作台的组合与验证

**原生 wx:key 与默认 For 的身份条件要对齐。** 安卓整表更新两侧都换新行对象时，原生 `wx:key="id"` 保留行，默认 For 按对象身份重建；首轮1000行更新34.22/179.37 ms不能当作同身份renderer开销。后补 `keyed={row => row.id}` 和行accessor对照为36.85/59.51 ms，仍1.62倍，创建/清空未改善；这是用法对齐而非生产renderer提速，旧结果保留。[设备报告](../../benchmarks/results/tsx-workbench-android-performance.md)。进程内存还须从前台Activity关联实际PID，不能混入另一个用户配置的微信；第二次预览实际换PID，不能沿用首轮归属。自动GC导致明显升降，不以末点差值宣布泄漏或无泄漏。

**无属性原生组件不能生成空 WXML 对象参数。** 微信实际预览编译拒绝 `native="{{ {} }}"`；compiler在properties为空时省略native传参，主/递归模板都有[回归](../../tests/tsx-boundaries.test.mjs)。构建成功不等于预览编译成功，CLI即使exit 0仍须核对preview成功输出。旧INPUT LAB扫码闪退未定位；简化夹具后成功不证明某个全局包装是根因，输入测试已由用户暂停。[范围与失败](../../benchmarks/results/tsx-workbench-android-performance.md#编译缺陷与预览启动)。

**快速输入丢字不能通过放慢测试或最终业务正确掩盖。** 安卓系统一次注入24680，确认前框内已变260，提交后也保存260；分次输入24680和软键盘选词“你好”成功，但不能证明快速输入已修复。当前没有原生无绑定/原生value绑定对照，不把现象直接归因ADB、输入法或renderer。必须比较相同设备入口并关联事件值与回写顺序。键盘开合与滑动惯性会移动控件，旧坐标未命中的尝试不算重复复现。[原始截图与失败边界](../../benchmarks/results/tsx-workbench-android.md#高优先级快速输入完整性)。

**排序保留业务源，嵌套局部状态显式按业务id绑定。** 工作台初稿用完整行快照replace排序，同轮尚未结算的字段修改会被旧快照覆盖，嵌套对象重建也会导致局部状态重挂载。示例改为单独的排序signal和派生视图，嵌套For显式keyed到id；[生成产物契约](../../tests/tsx-workbench.test.mjs)固定同轮toggle/reverse/rename及在途背压，另检查递归重排后局部状态和事件目标。此处是业务实现约束，不是宣称createList提供事务快照。

**深层SDK查询成功不代表查到了目标，进入handler之后的验证不能冒充输入入口验收。** 本轮SDK `#workbench >>> #nested-progress`曾返回workbench view，SDK/CDP点击edit-b均未打开编辑器；显式派发原生dataset可以进入同一handler。最终封签夹具登记实际宿主，在自己的原生query作用域查节点并要求唯一owner，再显式调用handler，保留实际triggerEvent与递归relay。两引擎各31步通过只证明这个组合的业务与原生渲染；首个handler的物理输入及点击未触发的原因仍开放。[成功与失败边界](../../benchmarks/results/tsx-workbench.md)。不要把SDK的深层选择器语义等同wx原生query，也不要将它作为通用scope透明性证明。

**异步视图表达式先await再编码；原生样式class有作用域前缀。** 首轮视图helper把Promise直接JSON.stringify，得到空对象及非法触摸参数；后续先await结果再编码。实际隔离WXSS类名带前缀，直接query `.progress-shell`查不到组件元素，最终检查真实class后缀。原失败保留，修正只落验证器。

**新的工具工程可能结束旧自动化端点，关闭脚本要核对实际目标。** 收尾连接旧9590失败，从9591快照也找不到旧项目；原成功回执里的UI PID已退出。关闭脚本现在允许已封签的另一工作台回执作为控制通道，若目标不在快照，要求原回执PID退出且原端点断开，归档后仅记录已离线；在线项目仍按精确路径关闭。不能拿控制工程的构建ID冒充被关闭工程的身份，也不按端口猜测项目。

## 实际引擎与诊断输入边界

**截图保存失败不等于业务计时失败，也不能据此清空沙盒。** Vue Mini同协议复跑完成552条动态记录、576次校验后，在首个静态截图收到`saveFile:fail exceeded the maximum size of the file storage limit`，整轮保持failed。只读捕获〔已清理〕记录原构建、页面和空saved-file列表；用户目录仅日志约2.6MB，临时PNG约257KB，尚不能确定工具内部额度计数根因。对同一原生视图直接Page.captureScreenshot成功，实际helper证明〔已清理〕核对页面/构建、target/PID与PNG。基准改为在计时和原生校验之后精确选择当前renderer直接截图，不调用wx.saveFile、不删未知缓存；旧failed不拼成正式通过，新工程另跑完整三轮。[保护测试](../../benchmarks/tests/simulator-screenshot.test.mjs)覆盖旧构建、目标歧义、导航变化及坏PNG拒绝。 修正后全新三轮独立审计〔已清理〕通过564条记录、576动态/12静态核对及四组精确页面截图；这证明截图替代通道可用，不证明旧SDK额度错误的内部根因。

**阶段持久化不能反复序列化全部历史。** 第一轮无逐消息插桩性能测量完成152步后主动中断：不断增长的probe.json约129.5 MB，每次传输阶段都重写全部请求/回调图，宿主runner当时占用98.7% CPU。这是基准宿主负载，不是SDK业务耗时。原始输入、152步及中断归档〔已清理〕保留，排除正式对照。现仅原子写当前submission，终态生成完整报告；[保护测试](../../benchmarks/tests/incremental-probe.test.mjs)阻止重新序列化旧图，验证持久化失败拒绝及篡改检测，[完整新对照](../../benchmarks/results/inspector-route-performance.md)另用两个新构建取得288个正式样本，逐任务文件与终态报告独立核对。不能把宿主保存策略的墙钟改善当业务收益。

**发出终止信号不代表已经退出。** 上述只读中断归档在SIGTERM后固定等待500 ms就读run.json，仍为running而拒绝；实际终态随后已确认。归档启动到终态标记约1.45 s，但未记录发信号时刻，不能把这个流程间隔当作进程退出延时。原捕获失败保留，新离线归档核对failed/SIGTERM、原输入/产物和已授权关闭回执，未重试业务。后续依赖必须轮询终态及精确PID退出，不能增加一个猜测的固定延时。

**回调命令枚举相同，不代表消息对象字段相同。** 轻量候选9574在真实PC3停用：SDK下拉开始/停止的PC3/PC2仅有command字段；受控重放统一补data={}，漏掉实际形状。候选业务转发及六引用恢复正确，但不能算持续路由或完整消费者通过。已加入真实无data形状回归，并仅对PC2/PC3放行；未知无data PC13/PC99仍停用。后续必须从真实归档派生形状，不再统一补默认字段。PC3原消息〔已清理〕、新失败与恢复〔已清理〕、114命令重放〔已清理〕。

**本地 VM 参数归一化不能代替实际 RPC 的传参边界。** 9572公开运行时组合首轮在`dynamic-style`失败：本地测试曾把对象在目标VM中重建，但在线`Page.callMethod`仍直接传对象，`createList.replace`因此拒绝跨realm行；标量已经更新、rows仍为空。实际归档及同PID只读复核见[组合记录](../../benchmarks/results/high-priority-followup.md#公开运行时与pc13组合)。这是已有跨realm教训的重复遗漏，不能归因PC13路由。诊断入口现在只接JSON字符串，并在页面内解析；测试必须从另一realm直接传字符串，覆盖对象在任何写入前被拒绝。公开JSON校验不放宽，旧失败不改。

**新增入口协议必须贯穿完整审计器，业务证据还要逐步关联。** 新publicRuntime分支接受JSON字符串，但完整auditor另有旧协议断言，独立静态审查在再次实测前发现；现统一协议检查，并按业务步骤的唯一提交序号、固定请求内容和原生补丁重放关联，拒绝借用/重复提交。针对性测试不代替完整在线成功；旧原生72项报告可由新完整auditor复核，不代表public组合已经通过。见[组合记录](../../benchmarks/results/high-priority-followup.md#公开运行时与pc13组合)。

**原生输入宿主的普通属性不是内部INPUT，最终值正确也不能证明只调用一次。** 9569人工给WX-INPUT赋value并派发Exparser事件，原dispatch会沿传播路径改写event.target，formatInput又在await查询后才读取target.value，实际记录只有detail.value而缺顶层value；未捕获该次最终target，不能命名具体祖先。原SDK回放先向内部INPUT派发原生事件，再派发Exparser事件，实际产生undefined及正确值两次业务job；useExparserEvent只控制tap分支。候选input seed现仅从内部INPUT派发原生事件，回放前严格校验原记录顶层字符串value、detail、路径与目标，DOM也读取内部INPUT；多余job在归档后立即拒绝，不能改成期望5项或从detail回填后算原生通过。每步及最终还须核对真实业务patch，不能以沿用录制阶段的旧inputValue替回放完成背书。原SDK类、实际dispatch及任务patch共7项新增保护通过，9570在线确认顶层value恢复，但一次内部INPUT产生两条原记录，新9571显式候选已通过此原生WXML输入门槛，完整IDE/物理输入及默认兼容仍开放。[失败与独立审计](../../benchmarks/results/high-priority-followup.md#录制回放的完成见证与生命周期)。

**一次原生业务不等于一条录制命令。** 9570仅设置内部INPUT并派发一次input，业务job只有一个且补丁/DOM正确；原SDK实际生成两条input记录，均有顶层value，第一条childName=input且eventData为空，第二条含value/cursor。不能丢弃第一条、从第二条补字段或用最终业务值判录制通过；原失败116次轮询超时，现对录制命令数量也在保存快照后立即拒绝，避免重复等待。原9570失败时未stop/replay；不能用该失败反例声称回放已验证。后续9571另封签显式SDK候选，在事件产生处跳过精确拥有的内部层而保留语义事件，已在线验证单次记录/回放与恢复；不是对原始消息去重。[运行与独立审计](../../benchmarks/results/high-priority-followup.md#录制回放的完成见证与生命周期)。

**源码替换的replacement字符串会解释美元符号。** 离线SDK候选使用String.replace(before, after)时，Exparser的`$$`被JS替换语法收成`$`，包装内部节点的反例因此失败；现使用返回原文的callback replacement，仍要求固定源码哈希、锚点唯一及受控执行。候选独立复核还发现fallback延迟blur未执行测试会漏掉不可调用错误，以及closest(wx-input)不能证明最近WX组件；现实际执行所有fallback timer并检查最近组件/精确所有权，不跨其他WX边界。相关保护见离线候选测试〔已清理〕。

**SDK方法恢复必须覆盖在途异步和延迟回调。** 只看到业务job完成不代表replayer已返回或100ms blur已执行。9571显式诊断绑定从各原方法的真实作用域取得不同模块依赖，只借用候选prototype方法而不构造新SDK服务；按实例保存原方法与own descriptor，不改全局prototype。恢复门槛同时要求active/timers/errors为空、方法所有权未变和录制已停止；完成后核对原引用/descriptor/prototype、自有key与句柄释放。不得将离线类文本或测试桩视为真实绑定成功。[原PID成功与独立审计](../../benchmarks/results/high-priority-followup.md#录制回放的完成见证与生命周期)。

**代理上的可写属性描述符不能证明调用路径经过包装。** 9568原生tap与setData/DOM完成，但页面messager.send见证126次为空；只读现场描述符显示owned函数，实际连续get却返回不同native函数。原SDK EnvMessagerService的get优先返回桥接对象的方法并重新bind，本地赋值被绕过。现在在已取得的原preload service观察send，并在首个业务前用对应start回执验证接通；回执仍不充当业务完成。保护测试直接执行封签原SDK代理类，并要求转发、上限不中断及所有权/描述符恢复。新9569已捕获start、tap/input记录、stop及两次replay回执，完成三项业务前缀，但input回放另有反例，不能晋级为完整录制通过。旧9568消息是否发送仍未知。[证据](../../benchmarks/results/high-priority-followup.md#录制回放的完成见证与生命周期)。

**原生就绪事件必须落在明确检查区间，复用工程的任务编号不能重置。** 首轮72项执行完成，但开启轮pageReRender早于首个业务检查点，独立审计正确拒绝。现在安装时不武装，在首个业务检查点之后显式arm，先前事件只计数，不解除就绪；仍要求真实已挂载BODY且事件时间落在该步区间。第二轮只复用已完成且精确恢复的自有夹具，任务15..29接续前轮0..14，审计从已封签前轮推导编号基数，不能清历史或放宽重复/跳号检查。[72项及审计](../../benchmarks/results/high-priority-followup.md#实际消费者验证与ib就绪缺口)。

**录制回放不能以命令回执或重新安装钩子作为完成见证。** 固定SDK原类受控复现中，replayRecord命令回执在异步回放仍等待时已经发送；停止后同实例重新startRecord会再次安装dispatch钩子，却保留isStop=true，不再产出记录。后续在线探针必须等待真实录制数据、业务回放结果及最终DOM，明确初始化每腿录制状态并精确恢复。该复现使用测试替身，不能扩大为完整IDE生命周期必然失败；IDE是否重建实例尚未观察。[原类证据及边界](../../benchmarks/results/high-priority-followup.md#录制回放的完成见证与生命周期)。

**窗口限额数字必须从实际版本核对，不能凭记忆扩大关闭范围。** 本次未核实就称上限10个、建议关闭6个，随后当前ASAR运行池源码与15窗口快照确认为0..14共15槽，只需释放1槽。用户2026-10-17分别明确授权9550、9567及“仅关闭 9568 并继续”，每次只对对应自有失败窗口归档释放。最新9568回执〔已清理〕核对129输入/73产物、原业务/构建/PID及其他目标/URL/PID不变，15→14；原failed保留。用户随后明确“仅关闭 9569 并继续”，9569回执〔已清理〕核对129输入/73产物、原五任务/构建/PID与见证后释放，15→14，其他非devtools目标/URL/PID不变；另有devtools165同时消失，归属未在关闭前记录，不能扩大为全部其他目标不变。原failed保留。用户随后仅授权9570，9570回执〔已清理〕核对130输入/73产物、原业务/构建/PID及活跃见证后释放，15→14，其他非devtools目标不变，另列出devtools171消失但不推定归属。9571成功/恢复/独立审计后按自有成功夹具规则释放，当前14项目；以上均不授权关闭其他失败现场。9550回执〔已清理〕、9567回执〔已清理〕。

**ASAR中的虚拟路径不是普通文件系统目录。** 从错误栈拿到`app.asar/js/...`后直接用Python Path读取会NotADirectoryError；必须先识别归档，再按真实ASAR索引/偏移读取并核对完整源码哈希，或用Electron自己的虚拟文件系统。中文错误字符串也可能通过语言表引用，搜索类/方法与实际抛错守卫，不能因直接中文搜索未命中就猜文件不存在。[当前可复现读取器](../../benchmarks/analyze-wechat-window-capacity.mjs)。

**三轮一致不能替代业务不变量；私有adapter门面也不是公开业务入口。** 旧默认引擎叶更新实际只剩一行，key/颜色丢失，但早期检查只断言变化的文本/高度，三轮同错仍通过。跨引擎全投影比较暴露反例，补强独立审计明确拒绝原输入，旧弱通过不再作完整正确性依据。现逐步核对全部行数/key/文本/颜色/高度并先保存完整预期快照；业务改用公开Page.callMethod，默认十九项三轮及独立审计通过。公开原生三项控制也保留完整叶更新数据。具体私有代理机制未完全定位，不能归为SDK普遍故障或框架修复；旧glass非IB42项复审通过不等于同版99项。[反例、当前验证和边界](../../benchmarks/results/high-priority-followup.md#实际消费者验证与ib就绪缺口)。

**运行时源码身份不能靠显示URL或全局API名字猜。** 消费者验证先把profile的HTTP jsdebug路径当作CDP sourceURL，漏掉实际`ide:///extensions/pageframe/index.js`；随后把当前`WeixinJSBridge.on`包装器当作原SDK函数，闭包匹配失败。均在业务检查前停止。之后先按实际scriptParsed发现并核对三份全文SHA-256，再沿已核对的WAWebview包装器闭包取得原bridge，检查函数原文、FunctionLocation和确切注册表；UUID回调只清理自身确切引用。[来源、失败和范围](../../benchmarks/results/high-priority-followup.md#实际消费者验证与ib就绪缺口)。

**原生dataset与先归档再断言的旧教训必须真正复用。** 本轮再次用glass-easel的HTMLElement.dataset读业务key，误判已正确重排的DOM；项目已有`__wxElement.dataset`读取约定，这属于重复犯错。独立原生夹具现以明确的row class核对顺序，不能把它升级为双端宿主身份验证。早期失败又在校验后才归档，导致失败操作的已drain事件未保存；当前每步先保存operation/DOM/checkpoint/events再断言，事件和发布回调的校验也移到归档之后。旧缺失证据不回填。[实际消费者及失败边界](../../benchmarks/results/high-priority-followup.md#实际消费者验证与ib就绪缺口)。

**发布回调要求主题已注册，dispatcher吞异常不能证明直接调用安全。** 9577所有权探针在原路由已精确恢复后，直接调用保留publisher并传入未注册主题；固定SDK回调对`e[eventName]`直接读length，抛错发生在受控替换命令表之后，现场保持failed，尚未导航。之前绑定消息经过原dispatcher的逐回调try/catch，没有暴露该异常，不能由此推断相同主题可直接调用。所有权检查与PC13语义无关，改用原publisher会忽略的非PC13惰性命令；精确SDK原回调回归〔已清理〕同时复现旧错与验证新分支。不要为无关控制目标构造未经原实现验证的消息；只读归档〔已清理〕，未stop/restore/重试失败业务。

**SDK回调被调用不代表异步就绪已完成，断点诊断超时也不代表默认业务故障。** 当前公开业务通道glass-easel的IB PC11控制轮六原回调均执行，状态仍false；只读检查就绪Promise为pending，原SDK仅在旧vdSync SET_DATA_CALLBACK解除等待。默认exparser就绪为fulfilled，但在真实setData期间暂停六槽绑定曾造成callback pending；无wrapper/断点的公开原生控制通过，提前disable仍pending。现在用独立、没有处理器的UUID发布消息完成绑定，精确撤掉诊断后才做真实更新；不再在渲染回调中采集绑定。该协议解决诊断卡住，不证明内部暂停机制。不得手动resolve、伪造确认或重发失败业务；非IB通过不能关闭完整IB失败。当前就绪审计〔已清理〕、[范围](../../benchmarks/results/high-priority-followup.md#实际消费者验证与ib就绪缺口)。

**跨桥监听器的移除必须验证实际内部引用。** 合成微基准页面将同一个函数传给onMessage/offMessage，preload测试监听器仍保留；首次整轮清理失败，不能以计时成功宣布完成。后续仅对原先不存在的UUID测试命令取得确切preload回调引用，核对后精确移除并删除空命令，释放owned句柄，原业务监听器未改。复测再次出现API移除后保留，直接引用清理通过；这支持继续检查跨桥代理身份，但还没有直接核对offMessage参数与注册代理的同一性。原失败和独立恢复分开归档，不能用这种受限测试清理去清业务失败现场。[回执与范围](../../benchmarks/results/high-priority-followup.md#执行上下文与跨桥复制微基准)。

**上下文隔离与合成复制成本不能直接命名CPU未知帧。** 当前Debugger元数据确认preload为isolated、页面门面为native代理，但两个全局均没有process，不能声称直接读到了contextIsolated。5000条合成嵌套数据约6.51ms/次不是实际SDK载荷；后续实际大消息为292511帧/7.50MB，同载荷空跨桥调用约337.725ms/次，量级不能由业务行数替代。原六槽逐一计时包含复制/代理/消费者工作，仍不能把未知CPU帧完全归因为复制，也不能把空回调乘六作为收益。计时0只表示低于分辨率。静态六处注册数量相同不等于已绑定实际六槽，不得据此跳过消费者。[实测与边界](../../benchmarks/results/high-priority-followup.md#真实载荷与逐监听器分段)。profile URL请求HTTP得到500后改为当前自有Debugger读取，不把URL当可直接获取的源码。读取文件必须先rg列出实际路径或从回执解析；曾凭时间猜capture目录，本轮又凭功能猜错两个脚本名造成ENOENT，必须停止这种重复猜名。

**phase必须对应单次读取，取出的事件须先归档再读下一项。** 最新视图CPU轮完成36步后在5000行show核对超时；三个业务/快照job和六份CPU均完成，但snapshot标签还覆盖身份/状态/全部事件读取，且最终raw未写，无法确定子操作或找回全部计时边界。入口现分开logical/view/verify及每项事件读取，操作marker在采样结束后归档，每次takeEvents返回后立即独立封签，避免下一读取失败连带丢失已取数据。身份读取增加归档失败即停止下一端读取的反例；不重发旧业务补数据，不把失败前缀升级为完整成功。原目标随后可读且pending=0，只证明捕获时状态；监听端口、活PID和可响应是三种不同证据。见[失败、只读捕获和前缀分析](../../benchmarks/results/high-priority-followup.md#视图采样对齐与核对超时)。

**展示父节点不是实际存活路径，reset也不是索引释放。** 当前逻辑树展示用getParent可在组件边界返回null；ownerShadowRoot则在节点删除后仍可能存在。清理必须沿实际parentNode与shadow-root host追到当前roots，先完整验证正向/反向/pseudo索引，再删除确实脱离的SDK调试索引，并保留活ID及条目对象身份。实际_reset/getDocument/resetDocument不清强ID索引；重复复用场景本轮积累约198万条。deleteNode只删除索引，removeNode删除业务节点，不能混用。四项反例覆盖隐藏组件边界、脱离owner、cycle、索引损坏及pseudo-only；[实际诊断与边界](../../benchmarks/results/high-priority-followup.md#回复批次间隙与历史调试索引保留)。显式丢弃旧调试句柄不是默认SDK或消费者兼容性修复。

**时钟区间不能靠中点变成确定延迟。** 因果交付仅在恒定偏移/等速假设下求上下界；CPU采样用start/stop命令前后包围，边界跨窗权重单列。opcode78第二项是节点ID，第三项才是回调ID，初次按通用frame.id连接失败后改为只连接已核实的8/9生命周期。不要回填封签原始帧摘要，也不要把inclusive重叠权重或异步等待相加为CPU。

**相同工具的不同执行上下文仍要核对可用对象。** 逻辑CDP上下文未暴露wx，全局查询因此ReferenceError；glass-easel视图也没有旧DOM适配器，直接读取导致TypeError。只读捕获现取消不必要的wx访问并先判断视图viewer是否存在，两次失败未执行业务或清理，原归档保留。不要从UI/业务上下文或旧引擎复制全局对象假设。

**比较实际工程哈希，不比较运行专属归档根。** 清理对照审计首轮对整个project深比较，被两轮各自bundleHashes路径拒绝；应核对project/buildId及相对projectHashes和buildInputs。后轮探针新增准备回执门槛是实际源码变化，不得叫完全同源码；审计固定已审阅前后SHA，测量主体/helper不变，其余漂移仍拒绝。原两次失败及最终审计〔已清理〕都保留。

**回调ID只在未完成生命周期内唯一，同一步内也可能复用。** 队列分析首轮以整步Map拒绝重复ID，在首个100行步骤失败；真实记录包含请求完成后的合法ID复用。重放现按入队→FIFO发送→接收完成维护active映射，完成后才允许复用，并用每次真实调用/回调区间核对；增加同ID连续两代成功、在途复用/错序/重复发送/错误回调区间拒绝测试。不能把历史所有ID做全局唯一键。见保留的失败〔已清理〕及修正后的独立重放〔已清理〕。


**合并开关开启不等于真正减少发送，阴性对照须先证明干预生效。** 三轮原样/微任务合并/恢复中，每次5000行安装和显示仍是5002条确认、5002次确认发送，整42步30647次也完全未减；因此只能认定该微任务窗口未聚到确认，不能说“确认合并没有收益，所以确认发送不是瓶颈”。先独立重放实际输入/输出和操作阶段边界，再解释性能；下一步补确认产生/发送及上游分发的时间边界。见[实际边界与三轮证据](../../benchmarks/results/high-priority-followup.md#渲染确认微任务合并的实际边界)。

**整个核对步骤的消息数不是测量操作的消息数，异步等待也不是同步样式成本。** 5000行整步含10001条布局查询；在业务任务返回、fence/快照前增加实际view序号边界后，这些查询均不属于测量阶段。每次安装/显示仍有5002条渲染确认与20000条伪元素回复。原查询等待中位数6.8/8.0秒，但4万次同步style获取/属性读取各自累计仅几十至几百毫秒；不能把Promise等待叫作原生样式计算，也不能凭确认条数认定IPC根因。保留原Promise和对象，用逻辑序号独立重建并发，计时/样式观测的具体范围见[新证据](../../benchmarks/results/high-priority-followup.md#伪元素查询等待与原生样式分段)。

**热点和消息数量不能代替关键路径因果。** 首装profile中出现getPseudoTypes热帧，实际把每次安装/显示20000条回复合为40次发送后，callback仍9–10秒；只能证明合并生效，不能宣称性能已修复或IPC次数解释剩余耗时。原生样式查询未减少，下一步应保留实际查询，分开记录同步调用和异步等待。profile的idle采样比例也不是CPU占用率，重叠查询延迟不能直接相加。见[采样和阴性对照](../../benchmarks/results/high-priority-followup.md#首装采样与伪元素回复合并)。

**命令同步完成时没有session_id；编排异常不等于子命令未执行。** 本轮三个独立命令已全部发出并完成，保存不存在的session_id使编排器报错；随后从实际回执/归档恢复状态，没有重复生产测量。只在返回有效句柄时保存并轮询，依赖命令仍等真实终态回执，不能根据外层异常盲目重跑。

**平铺通过不能继承为组件通过，空页换路由也不是缓存持续启用的跨页验收。** 原诊断只读取平铺页面，组件还要从page-scope props重建业务，并归档双端实际节点映射；只记hosts摘要无法独立发现错ID/逆向映射。现增加原始props任务和完整身份重放，另在候选保持active/owned时带100行组件离页、另一页安装再返页，实际捕获每页目标/PID和文档失效；[三组与跨页证据](../../benchmarks/results/high-priority-followup.md#inspector-候选的公开组件与跨页验证)。这些显式reLaunch结果不外推到所有导航和消费者。

**节点对象键还需要防止数字 ID 往返复用，删除通知也不能依赖当前 SDK 映射。** 属性缓存若只用 WeakMap<Node, value>，ID 从 A 指向 B 再回到 A 时可能恢复旧信任；若删节点前 SDK 已移除映射，按 getNodeById 查找也无法递归回收。候选增加数字 ID 的弱引用索引，所有权变化先失效旧记录，删除依靠已捕获的子树关系；未知节点仍转发。专门反例与实际工具检查见 [生命周期验证](../../benchmarks/results/high-priority-followup.md#inspector-属性缓存生命周期与代际验证)。弱引用回收测试不等于 SDK 自身索引或设备内存已修复。

**审计路径也必须等真实回执，不能填写占位值。** 本轮属性审计命令误填 `placeholder` 路径，在读取输入时失败，未连接工具；原失败〔已清理〕保留。随后以已经完成的业务审计回执重新执行并通过。依赖命令必须顺序执行，后续通过编排器保存并传递回执中的 directory，不在并行命令中预填尚未得到的目录。这是重复错误，不能把入口拒绝错误路径称为已经避免犯错。

**回执给绝对路径，hashFiles却接收相对路径，边界必须显式归一化。** 自动传递真实回执后，属性审计仍因path.join(root, absolute)重复拼接根目录而在读取输入时失败；失败归档〔已清理〕保持原样。属性auditor、comparator和诊断复用入口现在先path.resolve再path.relative，归档键和来源比较统一为仓库相对路径；真实绝对业务审计回执随后实际通过。不要修改公共hashFiles或回填旧输入哈希来绕过封签。

**消息条数要结合值和控制变量才能归因。** 5000行结构步骤约4.5万条属性通知中，只有0或2条改变值；保留业务/WXML/补丁，显式过滤相同值后callback约0.33–0.35秒，恢复消息分发后又约11–12秒。同步分发计时含下游调用，不能叫独占CPU或完整前端耗时；顺序单样本不是稳定收益。[对照和逐条属性重放](../../benchmarks/results/high-priority-followup.md#inspector-重复属性通知的因果对照)。

**属性表相同不等于事件流相同。** 过滤候选只允许依据真实CDP节点载荷建立已知状态，未知节点仍转发；要归档种子并独立重放，不能让探针自己的previous字段充当独立证据。v2已补平铺场景的删除回收、重置/模式切换及并发文档失效，组件和显式reLaunch见上方独立证据；真实调试器消费者和完整稳定性能仍未验收，不能将诊断过滤器接入默认SDK或公开运行时。上方报告列明当前边界。

**新工程的 inspector 状态不能预设。** 9545的逻辑DOM/Exparser及观察状态均false，错误的“默认已开启”前置条件使诊断在安装前失败；9546随后实际均true。入口现在先保存真实状态，只有显式 `--enable-inspector` 才可开启，保持Exparser原开关，成功后恢复原状态。某个工程的开关不能代表所有默认工具环境。[运行、失败与边界](../../benchmarks/results/high-priority-followup.md#inspector-子节点遍历候选与真实消息核对)。

**复用路径必须由成功记录派生。** 本轮手写 `.generated/...-runs/`，真实目录却没有 `-runs`，虽在连接前被精确路径门槛拒绝，仍是已付过学费的重复错误。入口已取消手工工程路径：只接收已完成运行及独立审计，读取其中project路径，再核对封签、实际目标、PID和空视图；不允许靠改字符串继续猜。记录见上方报告，原0任务失败保留。

**生成器的递归成本需在实际递归入口计数。** 首轮离线计数只包装getChildren，遗漏iterateChildren递归，断言失败；改为包装真实iterateChildren，再对已捕获源码和确定性合成树重放。该计数是算法工作量，不是实际通知频率或SDK完整耗时。独立消息核对同样会重新枚举全树，5000行install回到约18.7秒；此语义验证轮不能混入候选性能数据。[18组离线重放与三轮真实核对](../../benchmarks/results/high-priority-followup.md#inspector-子节点遍历候选与真实消息核对)。

**归档完成回执必须早于依赖它的编辑。** 本轮启动旧 helper 复制后未等进程终态就修改源码，所谓 before 实际已是修改版，不能作反例输入。原目录保留并加 scope-correction；另按历史矩阵的 SHA-256 重建逐字节相同旧版，再做实际 SDK 对照。归档、哈希确认、编辑必须顺序执行，不能只凭发出复制命令认为已保存。[修复及审计](../../benchmarks/results/high-priority-followup.md#tsx-原生兼容性与引擎诊断传输)。

2026-10-17 TSX属性直绑候选再次在封签回归期间修改renderer，开发/默认虽各440项通过，末尾输入哈希门禁仍正确拒绝该轮；失败回执〔已清理〕保持失败。候选编辑、回归终态、正式测量应串行；任何需继续修改的候选都要等旧运行退出后另建封签，不借测试全绿越过源码一致性门槛。

**内部 CDP returnByValue 不控制外层 SDK 句柄。** 引擎捕获内部已按值返回，外层 mini.evaluate 仍返回对象，每次新增10个远程句柄。外层必须等待异步结果再传 JSON 字符串；服务可能返回 undefined，使用 `{value: await invoke(...)}` 信封。实际旧版三次10/20/30，修复后三次30/30/30，业务/PID不变；这不等于剩余内存或查询超时全部修复。[契约](../../benchmarks/tests/wechat-component-engine.test.mjs)、审计〔已清理〕。

**现场保留是有时间边界的事实。** 2026-10-15封签的875/948/874在当时仍存在；2026-10-16实际快照均无这些目标，不能继续声称旧窗口当前存活，也不能据此归因是谁关闭或重开。历史证据保留，后续只在新建且身份明确的工程验证。

**进行中的progress文件不是原子快照。** 正式复测时，旁路读取撞上writeFile更新，出现半截JSON；短暂重读后进度正常，正式运行最终通过。旁路解析失败不能当作业务失败、重提任务或重开工程的理由；仅重读文件，终态验收读取results及complete运行标记，再核对封签。[完整运行与审计](../../benchmarks/results/high-priority-followup.md#显式逻辑观察关闭的完整矩阵)。

**构建输入不止目录扫描返回的基础列表。** 四腿观察诊断108项已完成，但运行中误以为根目录runner未被封签而编辑，最终hash校验失败；实际builder在基础列表外还登记了该runner。必须读取本次 `project.buildInputs` 全部键，再安排任何并行编辑；不能只看 `wechatBuildInputs` 或按目录猜测。保留failed，新失败诊断审计明确排除的唯一漂移不等于测量通过。[本次失败及边界](../../benchmarks/results/high-priority-followup.md#平铺顺序对照与窗口上限)。

**满额不等于所有槽位都是失败现场，根run的complete也不等于窗口仍成功。** 9548原42项成功、恢复与独立审计均成立，后续封签拒绝发生在连接前，可按成功夹具规则只读复核后释放；9543根run完成但独立审计失败，9546/9547根run完成后又实际重入失败，不能一概关闭。先前漏查9548而反复请求关闭失败窗口，造成不必要阻塞。须逐一追溯后续运行及当前所有权/PID，再决定成功夹具清理；新审计〔已清理〕、释放及其他目标不变〔已清理〕。

**公共页面API和SDK逻辑隔离上下文不是同一个global。** 9548首轮释放前检查在engine.context中调用getCurrentPages，实际ReferenceError，尚未发关闭请求；公共页面状态改用已验证的mini.evaluate公共上下文，逻辑context只读自身适配器。错误读取不能归因为业务故障，也不能绕过构建/PID和状态核对后直接关闭。失败只读检查〔已清理〕、正确释放〔已清理〕。

**CLI退出0也可能是窗口数量上限，关闭回执也不是已退出。** 实际code10“已经打开多个项目窗口”被SDK忽略的输出隐藏，表层报服务端口/连接失败。显式捕获CLI内容并拒绝[error]/失败标记；释放只针对已完成、已恢复、已审计的自有工程，核对精确构建和PID，轮询真实目标退出。首个关闭检查过早失败已保留，后续不重发已完成请求；原失败窗口不关闭。[证据与实现](../../benchmarks/results/high-priority-followup.md#平铺顺序对照与窗口上限)。

**新视图没有旧 inspector，不代表逻辑端没有观察器。** 9526 的实际玻璃引擎视图不提供旧适配器，但实际逻辑上下文中的 DOM/Exparser 适配器共享同一棵启用观察的树。12 个安装诊断中，部分慢样本在注入脚本的 onChildListChanged 子树累计约 10–12 秒采样时间；该回调在父节点已经登记时重新枚举全部孩子。实际源码、CPU、端与上下文必须一起核对，不能把“没有旧视图适配器”推广为“无 inspector 成本”。[当前诊断与证据边界](../../benchmarks/results/high-priority-followup.md#glass-easel-慢样本与逻辑端观察器)。

**完整 inspector 文档读取也会发出异步原生查询。** 开关对照首次在 getDocument({depth:-1}) 等待中超时，5000 行安装尚未执行，恢复请求也超时；实际源码的 getPseudoElements 会转发 backend getPseudoTypes。独立健康通道请求一次真实 backend render，116 ms 后收到原生回调，原窗口自动化随即恢复；1000 行业务、trace、观察开关和进程均未变。失败保持失败，不把补发渲染算业务性能样本。新诊断将登记与实际 render 收尾放在计时外，通过独立通道轮询，不在目标自己的自动化 RPC 内等待该文档 Promise。失败〔已清理〕、恢复与一致性验证〔已清理〕。

**采样间隔不可在已有采样运行时修改。** 第二次对照在 Profiler.setSamplingInterval 收到 Cannot change sampling interval when profiling，仍未执行 5000 行安装，观察状态已恢复。既有采样的来源未确认，不停止它、不把它归为应用故障；后续开关诊断不新增 CPU profiler，并披露未控制该背景状态。原失败与原版脚本〔已清理〕。这不能代替关闭插桩后的正式复测。

**reset 不是异步排空，pending 步骤不是故障子阶段。** 第三次全树观察对照只完成79/432校验、3/16安装、2次恢复确认，随后AppService875退出，视图与UI仍活。原pending=hidden-range覆盖操作、读取/释放、快照、属性、身份和状态查询，不能据此命名业务故障；独立通道也不能让死亡目标恢复。_getCDPNode 的既有 Promise 没有被 reset 取消的证据，documentUpdated 还可触发更多前端工作。下一诊断必须先记录子阶段和原job，归档后再清理，恢复只归还自己拥有且可回读的状态。已落实长任务阶段/job编号与先归档再释放：归档失败保留原结果，释放回执丢失不等于业务未完成，也不能保证job仍在。诊断失败不再尝试恢复；成功分支恢复前要求自有任务已返回、PID未变，且不额外resetDocument。退出预检实际拒绝原875、零业务job；这仍不证明异步队列排空。已审计的平铺单次ON→OFF不能晋级为完整因果对照或稳定修复。[失败、部分审计与双独立复核](../../benchmarks/results/high-priority-followup.md#glass-easel-慢样本与逻辑端观察器)。

**新崩溃不能继承旧 OOM 解释，稀疏近邻符号不能当真实函数。** 这次关联时间的dump为PID99248，EXC_BAD_ACCESS/code1/地址0，无v8-oom-location注解；LLDB仅四个未命名/稀疏帧，显示的最近符号偏移极大。它不是旧9515的OOM关联现场，也缺故障前875→99248直接映射。保存原始异常与证据限制，不从时间相近或近邻符号声称观察器、GC或V8编译器致崩。只读捕获与分析〔已清理〕。

**读取脚本源码前核对 Debugger 域状态。** 热帧源码首次读取因域未启用失败；随后只在源码读取期间启用并在 finally 关闭，原先关闭状态得到恢复。该捕获器只适用于已证明域原本关闭的现场，不能对未知或人工已启用的会话照搬关闭动作。源码捕获〔已清理〕。

**冲突的发起端必须沿消息方向确认。** [双端来源捕获与审计](../../benchmarks/results/high-priority-followup.md#逻辑端-id-来源与实际引擎选择) 证明实际 WASubContext.js 先随机生成 ID，再发送 FLOW_ALLOC_NODE_ID；同一冲突已覆盖两端映射。视图侧加查重不能修复逻辑端既有身份，不得把独立 glass-easel 分配器重放冒充这个现场的实际引擎。

**兼容编译、配置请求与实际引擎必须逐层核对。** 最初四个候选仍 exparser；加入 requiredComponents 后仅 compatible 变为 true。实际路由发送端和 SDK 入口的 page.window 均只有 usingComponents；全局配置可读不代表路由消息携带启用字段。沿实际调用栈定位后，在单页 JSON 显式声明才使 9526 两端实际 glass-easel。初次连接超时和诊断读取失败均保留 failed，同一已加载工程的后续验证另存，不反改原结果或依赖新端口等待不碰撞。

**静态相似类不能代替实际调用栈，观察器不能位于将被暂停的线程。** 最初设置的 Navigator 原型断点不在真实路由路径上；实际栈为 triggerAppRoute → AppserviceMessager.triggerOnEvent。一次将 Debugger 订阅放在目标 UI 后，断点同时冻结了观察器，导航超时；使用独立健康 UI 观察并恢复。失败与清理另存，不能归因应用或靠重开消失。

**新引擎必须重新验证对象形状和身份采样覆盖。** glass-easel 的分配器直接位于 renderBackend，不在假设的 activeContext；后端 ID 表是数组，首次误按 Map 解构查询失败，异常远程对象已释放。修正后 42 项虽然通过旧门槛，但旧 __wxExparserNodeId__ 不存在，nativeIds=0；必须额外核对真实逻辑/视图双端映射和实际 DOM，不能把零覆盖当无冲突。实际 42 项/61000 宿主及审计通过；新契约拒绝缺失/重复 ID、覆盖与错配，允许不同生命周期复用已释放 ID。该视图没有旧 DOM inspector 适配器，旧清理控制不可无条件复用。

**路径先从实际封签和成员表读取。** 这轮再次猜错基准脚本名及 app.json 根：先用 rg --files 和结果中的 project 路径，再读 project.config 的 miniprogramRoot。宿主文件系统不能把 app.asar 当目录；格式解析后的成员路径和 Electron 内 require 是不同入口。提取多个 index.js 时必须保留原成员目录，不能用同一 basename 相互覆盖。失败查询与应用缺陷分别记录。

**文件 URL 不能作为普通路径字符串传给 fs。** 完整矩阵离线审计的首次自归档使用 readFile(import.meta.url)，Node 将 file:// 字符串当作字面路径而报 ENOENT；改为 readFile(new URL(import.meta.url)) 后实际审计通过。原失败和匹配哈希的脚本保留，矩阵数据与断言未改；见 [完整候选矩阵及审计](../../benchmarks/results/high-priority-followup.md#完整引擎候选矩阵通过与剩余性能问题)。这类问题应由正确的 API 输入类型消除，不能靠换 cwd 或猜绝对路径补救。

**诊断必须限制上下文与输出范围。** 一次内联查询括号错误、一次在 mini.evaluate 上假设 __wxConfig.page 可用而抛 TypeError；后续按实际 CDP 执行上下文读取白名单字段。不要转储整个运行配置，避免账户、令牌或无关元数据进入输出和仓库；原始完整 SDK/堆留仓库外，仓库只保存必要的来源哈希、片段及脱敏结果。

**整包解析失败后缩小有明确问题的模块范围。** 本轮整 SDK REA 分析堆耗尽，改为两份实际编译器模块后语法解析成功；语义覆盖仍未知，不能据此宣称运行链路完整或启用引擎。原失败保留，不原样重试或盲目扩大堆。

**回归调度改变不等于原命令通过。** 当前检查封签〔已清理〕 同时保存并行开发 186/187 的原 30000 ms 子进程超时，及后续串行开发/默认各 187/187。重测只改变测试调度，不改测试、超时或断言；不能断言宿主负载就是原失败原因。运行封签和回归期间冻结相关源码；首次并行运行期间曾修改构建器，后续串行验证固定最终输入并归档，不能让旧日志替新输入背书。

## 双表与历史产物验证

**历史 bundle 的契约不能从当前源码推断。** 这轮把当前 list-panel.js 的 45000 ms 错报为历史双表的回调门槛，实际封签产物为 600 次轮询、每次等待至少 10 ms；轮询/查询开销可增长，不能换算成固定墙钟期限。另一次捕获凭空调用 listModel，而历史实例只提供 listOperate/listWitness。先读封签 bundle 和实际方法，再编写捕获；独立审计〔已清理〕 钉住真实门槛。查询失败、应用失败与解释错误分别记录。

**本次 Dom limit 是单次模板的虚拟元素计数，不是整体物理 DOM 容量。** 实际编译函数重放〔已清理〕 中，主表 5000 行计数 15001，副表 5000 行计数 5001，两表合并在 16000 抛错；每次模板调用重置计数。视图控制台可保留错误而 mini exception 事件仍为空，原生流程因抛错停在收尾回调之前；不能继续把空闲等待归为计算慢，也不能补发 callback 或改 SDK 限制来伪装成功。父组件保留业务/共享提交、子组件拆分渲染的 [42 项和 10000 行实际 DOM](../../benchmarks/results/high-priority-followup.md#双表渲染限制与组件拆分修复) 已通过；结论限于该夹具架构。

**跨原生组件的 DOM 读取必须使用实际组件根和 class 前缀。** 额外 DOM 验证曾用 .panel-row 得到 0，但 SDK 组件内查询和两表渲染均正确；实际类名为 index--panel-row，前缀来自 exparser:info-class-prefix。首次失败与原源码〔已清理〕 保留；修正后只读同一场景，按组件根及真实前缀验证全部 10000 行，未重提交操作。离线工厂的注册键同样要按原内容读取：它是 ./components/panel/index.wxml，漏 ./ 只会返回 undefined；不能归咎微信编译或通过重开窗口处理。

**本次记录放错位置的更正。** 用户质疑写入 AGENTS.md 后，核对发现未提交的重复故障处理段落已被 gotchas 覆盖，故仅撤回该重复新增，保留原 PCR 块；git diff --exit-code -- AGENTS.md 通过。进度、具体故障和本轮纠错更新本文件及 work-plan，不借它们扩充 AGENTS.md 的会话约束。本条记录的是实际纠正，不把用户的提问虚构成新的已裁决规则或 vouch。

## 大列表身份与耗时诊断

**AppService 活着不能证明视图活着；先核对目标 webContents 的实际进程。** 9515 的查询 job 一直 running、组件 pending 0，但 实际视图退出捕获〔已清理〕 发现视图 757 的 PID 已为 0。相关 minidump 的 V8 OOM 注解只能按已有时间关联，缺直接历史 PID 映射时不得写成确证。用实际工具服务 attachDebugger 后再发 CDP 命令；未 attach 时首条命令可能只入队、返回 undefined。不能用空闲进程 sample 冒充视图 CPU profile。

**调试器索引可以把已卸载的原生节点继续强持有，查询本身也要独立对照。** 实际视图对照〔已清理〕 只调用 inspector tree.deleteNode 清除与根断开的调试索引，未删页面节点，GC 后堆下降约 313 MiB、DOM 390085→65085；此方法不同于会改真实 DOM 的 removeNode。关闭观察后旧索引不会自动释放，且 DOM 稳定不等于 JS 堆稳定。固定同代节点六次查询〔已清理〕 排除了新建/卸载，仍有额外堆保留。诊断删除/停观察/强制 GC 不作为正式性能修复，也不能顺便清掉自然失败现场。

**查询消息被控制台强持有，不能凭大回调表就判定查询泄漏。** 八条实际堆根路径〔已清理〕 指向 DevTools console；清理对照与七万条独立审计〔已清理〕 核对仅清控制台释放 103448556 B，固定同代 12×5000 查询后最终堆比基线多 1344 B，DOM 与 135045 项回调表均不增长。回调表 Object.keys 在 GC 后还会分配临时大数组，中间堆值含观察开销；不能推成通用零泄漏或修复历史 OOM。自然错查仍保持原样。原始 heap snapshot 只留仓库外，仓库只存脱敏分析。

**暂停 DOM 观察不等于查询不会登记索引；SDK 的逆向映射还包了一层对象。** 首次显式控制矩阵〔已清理〕 完成 flat-local/100 的 14 次预热核对后，索引 504≠4，原“总数不变”门槛错误。随后把 idNodeMap 值误当成节点，受控运行再次在初始化失败；实际结构与旧源码封存〔已清理〕 证明值是 {node,pseudoType}，另有 pseudoNodeIdMap。控制器应允许当前连接节点的新索引，只在计时外用实际父链判断断开节点，调用 tree.deleteNode 删调试映射，并保留全部连接的正向、逆向与伪节点映射；[六项契约回归](../../benchmarks/tests/wechat-debug-records.test.mjs) 覆盖这些边界。不能让与真实 SDK 结构不同的 mock 代替现场核对；两个错误版本与失败运行均保留。

**工具 launch action 返回仍不等于 AppService 已加载。** 同窗口阶段诊断〔已清理〕 中 renderer/main/backend 当前根均正确，launch action resolved 后 AppService 仍 about:blank。安装包 AppService.reload 的成功 continuation 还会执行 webview.src=await simulator.serveAppservice()；只补此 continuation〔已清理〕 才确认原构建 App 注册、startup 路由与 SDK 3.16.2。它是另存证据的诊断恢复，不是自动启动修复；首次 launch error undefined 的触发点仍缺，不能据此声称是旧 path 错误或把首次失败改成功。

**超时后的收敛不使原样本通过；视图的阳性对照也不能泛化到 AppService。** 完整矩阵失败审计〔已清理〕 核对 Vue 5000 install 在 45 秒门槛失败，页面 callback 后来于 152991 ms 到达。粗略 5000 行计数不是完整身份/字段见证。AppService 三次 GC 后约 543 MiB，但清其控制台只释放 24400 B；不能拿视图清控制台释放 99 MiB 的旧对照解释它，更不能用延长门槛制造修复。

**已有入口的跨环境归一化不能在诊断重写时漏掉。** 双表复核曾直接把 mini.evaluate 参数交给旧组件，触发“仅接受普通对象/数组”；原 verifier 已有 JSON.parse(JSON.stringify(operation))。错误入口封存〔已清理〕 后按原契约修正并重连同一工程，应用字节不变；之后 5000+5000 的真实回调超时与这个验证器错误分开记录。

**按值返回对象仍可能建立远程调试根，删除应用任务不等于结果可回收。** 实际 SDK 注册表与 GC 对照〔已清理〕 发现 794 个已完成快照结果被 Runtime 的 remoteIdToObjectMap 持有，只释放这些句柄便减少 266361912 B，业务/失败现场不变。原始 JSON 字符串对照〔已清理〕 没有新增句柄，因此基准方法、长任务轮询和页面状态 helper 在 AppService 中等结果后编码、宿主解码；不能序列化 Promise，也不能把错误或 undefined 静默改成成功。不要清空整个 SDK 注册表；这条不要求公开运行时或任意 IPC 都改用 JSON。正式性能还要按新传输条件重新验收。

**大快照不能在持久化确认前破坏性出队，保留失败现场不能兼任大块传输中继。** 失败捕获〔已清理〕 在一次 64 块出队后 RPC 失败，数据丢失且 9516 的普通自动化通道受阻；不能复用残缺文件或声称 dispose 已成功。修正捕获〔已清理〕 由独立健康通道控制原前端逐块直写仓库外私有文件，核对完整哈希、关闭文件并释放订阅；[写入契约](../../benchmarks/tests/heap-file-writer.test.mjs) 覆盖部分写、磁盘错误、零进展和关闭失败。CDP 可选参数缺省时直接省略，不能经 RPC 将 undefined 传成无效参数；首次句柄探针因此在任何释放前退出，失败归档保留。

**自然错查要同时保存真实 DOM 与宿主原生 ID。** 已捕获自然反例〔已清理〕 中 255/3261 共享 3fa84967，两次作用域查询都把 255 指到 3261；独立检查全部 5000 行实际 DOM 仍正确。运行中的实际分配器〔已清理〕 确为无冲突检查的 Map.set，不能假定请求 glass-easel 就换了它。保留自然冲突，不按业务 ID 排序掩盖错查，也不把这次反例倒灌为旧 269→1356 的历史原生 ID。

**跨批 ID 复用不等于同批冲突，配置请求也不等于实际引擎。** 原构建 65 批独立审计〔已清理〕 记录 8 次跨批 ID 复用，但先前节点已卸载，5000 个同时存活宿主均唯一。诊断必须同步保存同批宿主、预期业务 ID 和查询结果，出错立即复读并保留现场；不能按全程累计 ID 重复误报。glass-easel 配置、实际查询传输 ID 和后端分配器是不同证据层；提取压缩变量必须同时核对其后端调用绑定，单独搜索同名变量会落到另一模块。当前 后端工厂重放〔已清理〕 仅证明受控分配/回收行为，不证明运行中的页面执行了它。

**宿主 RPC 超时不会替 AppService promise 执行 finally。** 扩大运行〔已清理〕 的第 97 批查询不返回，300 秒宿主超时后临时 Query.in 仍在。现在 [扫描 helper](../../benchmarks/shared/native-identity-scan.mjs) 逐条保存结果并提供独立取消/描述符恢复；失败清理 RPC 自身也有预算，失败必须显式记录，不能宣称一定恢复。丢失回调回归在未解决 promise 前检查描述符已恢复，迟到结果也不能改成成功。计数集合成员是包装对象；需要真实宿主时用 witness 的 Query.in 边界捕获，不从不存在的 properties 推断全部宿主丢失。[不发送新查询的捕获](../../benchmarks/capture-component-query-stall.mjs) 只保存宿主状态，不能冒充悬挂查询返回。旧运行仍保留旧包装，后续受控清理不得算作 SDK 故障修复。

**查询返回的业务 ID 唯一，仍不证明查询指向了正确宿主。** 原 5000 行 Native show 失败留下逻辑宿主 269 返回 1356 的反例；只按返回 ID 排序会漏掉一一互换的错误。现在 [共享见证](../../benchmarks/wechat/component/witness.mjs) 同时读取宿主 props 的预期 ID、SDK 原生节点 ID 和查询结果；[驱动](../../benchmarks/wechat-column-component-driver.mjs) 拒绝错误对应及原生 ID 冲突，拒绝前保留全部反例，runner 将反例独立归档。SDK 私有 ID 仅用于诊断，不进入公开运行时契约。当前 SDK 3.16.2 的旧引擎节点分配器用 32 位随机 ID 且不检查覆盖，实际代码片段重放〔已清理〕 可以稳定复现覆盖；旧失败没有保存这些原生 ID，不能把机制复现升级为历史根因证明，更不能用重建后的通过关闭原失败。

**插桩 SDK 方法必须绕过宿主 setter，并保存原描述符。** 诊断中直接赋值 groupSetData 曾进入 SDK 的属性 setter，使 setData 行为变化；之后采用 Object.defineProperty 安装实例自有方法，finally 恢复原描述符。原生调用返回、回调结束与视图更新阶段是不同边界；99 项分段诊断〔已清理〕 使用官方 setUpdatePerformanceListener 和 AppService 心跳，不能将 callback 总耗时直接称为 Solid 计算耗时。插桩结果也不能冒充无插桩性能样本。

## TSX 编译与验证

**交互Demo不能只验证单次tap与成功路径。** Solid 2的pending写入异步提交，同一轮连续事件不能用`pending()`充当同步互斥锁；[solid2-lab](../../examples/solid2-lab/src/home.tsx)用同步inFlight锁防重，signal负责界面。Errored reset会重算失败资源，直接在memo中重新创建Promise会让一次重试发起多次请求；示例每个请求意图建立Promise、memo纯读取，并在请求更新后的微任务reset。[四项产物回归](../../tests/solid2-lab.test.mjs)固定重复tap、一次重试仅一个新请求、乐观回滚、旧响应和卸载晚到结果；不要靠只resolve最后一个请求掩盖重复发起。

**WXML记录对上游异步边界是不透明的，嵌套accessor不能在一个观察计算中全部重建。** RC.14边界会flatten accessor/数组，但不会读取模板记录里的动态绑定；直接使用边界会让renderer的用户effect先吞掉pending/error。现在通过公开Context在边界内预读模板就绪状态，复用上游Loading/Errored/Reveal；attach按accessor层级缓存，避免内层Promise完成导致外层JSX表达式重跑、创建新的永不完成的Promise与owner。不要依赖内部owner字段或把全局绑定改为render effect；[组合回归](../../tests/solid2.test.mjs)覆盖reveal隐藏effect、旧值保留、异常恢复、过期完成、背压和卸载。

**组件children的形状和Fragment的求值时机都是语义。** 把多个Match包成一个WXML模板会破坏Switch，把独立Fragment的表达式直接求值会冻结首值。编译器保留独立子项、丢弃注释，并为Fragment表达式保留惰性；新增响应式Fragment、children().toArray和Switch回归，不能只以生成了合法WXML为验收。

**RC.14接口以实际声明和构建条件为准。** omit是可变参数键，初次isPending读取会参与loading而非立即返回true；Errored在开发构建会自动打印没有声明error参数的fallback捕获的错误。底层三个boundary API运行时存在于solid-js但其root声明未导出，用signals的公开类型做适配签名。Node会选择Solid server条件，微信构建显式browser；production/observe的signals入口是目录index.js，不是prod.js/observe.js，去重断言必须检查真实metafile。[运行时契约](../../tests/tsx-runtime-usage.test.mjs)从锁定.d.ts核对公开导出，同时核对App和页面的子路径去重，避免App单独打入一套引擎。

**审计不能把测试总数写死成协议。** 新增文章回归使上游测试6→7，正式564样本成功后仍被旧审计断言拒绝。现从测试AST取得静态名称，逐项核对实际成功行，并严格核对tests/pass、fail/cancelled/skipped/todo汇总；新增测试自动纳入，缺项/跳过/重复/错误汇总均拒绝。原失败编排保留，新审计与关闭恢复另开记录，见[当前正式报告](../../benchmarks/results/upstream-tsx.md#协议与验证)。

**同名模板重入不限于业务自递归，原生边界也不是透明替换。** 不同业务模板的嵌套列表仍会重入通用sm_list；按调用位置改列表名只修好该对照，真正Branch递归仍漏显。当前以内部原生组件隔开实际重入，四个工程各8步审计见[调查](../../benchmarks/results/tsx-optimization-investigation.md#当前增量递归边界文章一致性与采样)。virtualHost/shared仍会改变id/查询作用域，递归slot/样式未验收，不能当完全兼容。

**源WXML文字直接交给JSX换行规则会丢失行内边界空格。** 基准转换器按TSX AST仅折叠文本节点空白、保留前后空格，不能用正则跨属性拆标签，也不能strip每段文字。修正后innerText与58个元素几何一致，原始格式textContent和PNG不作相同承诺；普通编译器JSX空白规则不改。

**逻辑树完整、原生回调排空仍不证明实际呈现。** 本轮跨模板exparser逻辑树完整但原生叶为空；必须独立读视图文字/顺序/尺寸，并保留引擎与目标PID。SDK trigger/tap在内部递归组件探针中未进入事件方法，原因未定；CDP合成触摸通过实际原生绑定和多层relay才是该测试的事件证据，仍不是物理输入。卸载会删除宿主动态方法，旧回调测试须在卸载前保存函数引用，不能在卸载后重新bind不存在的方法。

**条件传参不证明未激活分支原先仍求值，删掉校验也不是安全优化的严格上界。** 三个新工程各63样本显示：禁用五个校验订阅只有有限收益且失去保护；文字if/else拆分无收益；按complex延后alias传递使最大追加578→614 ms，未采用。条件RHS仍引用原对象，本轮未采当前生成脚本，不能宣称减少静态依赖或避免了整对象复制。两侧整表更新均发完整数组，不能把它归为TSX独有问题；下次先比较原生模板失效与更新工作量。保留[诊断、50项值域验收及独立审计](../../benchmarks/results/tsx-optimization-investigation.md#订阅验证与模板依赖的继续隔离)，不重复走这三条路线而省略新证据。

**正式协议恢复旧工程后，关闭身份必须取实际恢复目标。** 本次收尾把被测工程误当成当前工程，严格路径门槛在close前拒绝，原编排failed保留；正式和独立审计各自passed。应核对results.previous、before.build及after均指向原自有诊断工程，再以该精确路径归档关闭，不能绕过门槛或把错误窗口关掉。独立收尾与窗口0回执〔已清理〕保留来源及安全拒绝。

**watch测试应等待目标构建，JSON值域应区分输入与wire。** 标量分支优化的完整检查首轮〔已清理〕在第4次watch通知后仍看到旧入口；原地覆盖可暴露截断状态，不能按通知序号推断目标配置已落盘。测试改为rename-save并等待返回入口集合，两种构建交错20次通过〔已清理〕。另一次值域探针把JSON传输后的0与输入-0作deepStrictEqual而失败；应独立保留输入标志，按JSON后的wire值核对属性，仍直接验证实际文字。原失败及新工程46项验收见[编译优化报告](../../benchmarks/results/tsx-optimization-investigation.md#标量空值分支的编译优化)，不得修改旧记录或将探针错误算作业务回归。

**相邻动态组的逻辑递归不能直接变成同名WXML模板递归。** 旧renderer在exparser首帧丢掉accessor数组与For套For的全部文字/行，正确显式配置glass-easel后却通过12步。只展开原生行、保留逻辑owner/key，并在重排时刷新叶索引；结构协调末尾统一刷新，避免逐叶重建。Node测试必须拒绝相邻sm_list嵌套，而不只递归读取完整逻辑树。双引擎各18步独立审计〔已清理〕覆盖当前修正。最初探针误以为已启用glass；应核对实际引擎并采用已验证的app componentFramework/lazyCodeLoading与page glassEaselWebview配置，不能只写page componentFramework。

**DOM文字收敛不代表原生回调已排空，查询也要使用实测选择器。** 动态组探针的glass轮18步后导航被基准pending保护拒绝；保留failed，新增连续两次nextTick且pending=0的门槛，用新工程完成全部检查与卸载。不能清零计数或删除保护。另一次exparser用`button, .row`只拿到行而没有按钮；改为显式`.tap`原生查询，再核对id/dataset/几何。上述[失败及修正](../../benchmarks/results/tsx-optimization-investigation.md#相邻动态组的双引擎修正)保留各自终态。

**Node文字归一化会掩盖WXML的空值错误，逻辑树完整也不保证模板完整显示。** 原Node测试先做`String(value ?? '')`，把错误的null结果也当成空文字；实际WXML显示`"null"`。修正后直接拒绝null/undefined，再核对文本。在线又发现`[1,'two',[3]]`逻辑投影完整但显示`1two`，旧vendor/WXML对照也复现。空文字必须编码`''`，相邻数组组先展开再投影；只凭Node树递归读取会再次漏掉模板限制。[失败、修正及独立34项原生验收](../../benchmarks/results/tsx-optimization-investigation.md#保留的实现及原生语义修正)保留边界；不能由这些直接数组用例宣称所有动态accessor/嵌套For原生层级都已覆盖。

**动态模板上的wx:if并非冗余，减少字节也不保证减少宿主等待。** 本轮同载荷对照去掉复杂文字回退的wx:if，大列表追加603→4062 ms；拆分keys/values减少约8.2%追加字节，却585→1087 ms。保留生产保护，未采用列适配；去掉memo也无一致收益并已撤回。实际WXML的rev求值有采样贡献，但idle/未知时间不归因于该函数。[399样本与42份CPU审计](../../benchmarks/results/tsx-optimization-investigation.md)是诊断，不是完整协议排名。

**关闭工程的路径必须来自回执，不能重建时间戳。** 本轮一次手拼路径被身份门槛拒绝，未关闭错误窗口；改为读取同一receipt.project.project后成功。归档保留原拒绝〔已清理〕。用户已有“关闭所有”授权覆盖自有后续测试窗口，不因新时间戳重复索取许可。

**附加CDP不等于Debugger域已启用。** 读取生成WXML源码的首次只读失败〔已清理〕为`Debugger agent is not enabled`；后续在同一目标/PID显式enable，读取后disable，得到189057 B原脚本〔已清理〕。不改应用或SDK，不把源码读取失败算成业务故障。

**参数改写不只有二元赋值。** 原生 props 直读的收尾复核发现 `for (props of rows)`、for…in/解构循环、增减和 delete 未被原有赋值扫描识别，会把已改写的局部参数错误关联到原生属性。现在这些写入全部回退通用文字路径；7个原编译器反例与正向控制的独立审计〔已清理〕通过，新旧产物相同的证明与完整检查见其中引用。保护是在正式测量结束后补齐的；10个应用执行产物与4个Hello World产物逐字节相同〔已清理〕桥接当前源码，不能重写原测量源码哈希或称为新计时。

**只存 package.json 的依赖归档不能直接当执行环境。** 离线复核直接导入旧源码时，其局部 node_modules 中仅存包元数据，反而截断了向上查找完整依赖；移出执行副本时又遗漏静态 app.mjs 再导出，首版导入扫描还误匹配了模板字符串里的 runtime-entry 路径。三次依赖解析失败〔已清理〕、遗漏再导出〔已清理〕、扫描误匹配〔已清理〕保留。先枚举真实静态依赖及再导出，在新的执行副本中仅重定向已核对未变的依赖；不修改归档，也不宽松替换源码字符串。修正后上述独立审计通过，原三次失败不提升为通过。

**归档必须保存采集时的值，不能保存可变预期数组的引用。** glass-easel任务列表十四步实际数据与身份校验通过后，离线审计发现早期snapshot.expected被随后expected[0]赋值污染。原始logical/view与SDK rows未变，但该归档字段不能晋级；捕获时改structuredClone，另建完整封签运行验证，不回填旧JSON。旧列表verifier还残留“必须提交整行.node”的历史断言，而当前renderer只提交叶字段；须按实际补丁拒绝整行、整表、其他行及祖先覆盖，不能反向要求框架恢复旧实现。

**父状态更新不代表子组件原生文本已完成。** 这次捕获父值和逻辑属性已为4，而子DOM仍为2；同一失败现场只读复查随后为4，未重发事件。验收现在只对属性/文本收敛做有界只读等待并保存每次pending原始快照；身份、映射、插槽和样式错误立即失败，不重发业务动作。[契约](../../benchmarks/tests/wechat-tsx-native.test.mjs)、完整新运行〔已清理〕。

**SDK选择器字段和实际DOM字段不是同一个契约。** glass-easel中SDK computedStyle缺失并不证明样式错误；DOM真实id带作用域前缀，不可按裸HTML id查询。用实际 `element.__wxElement.id` 定位，直接核对getComputedStyle与插槽位置；逻辑adapter CDP上下文也没有SDK注入的getApp，构建身份在SDK层验证。VM契约使用带前缀DOM和没有getApp的上下文，避免mock遮住边界。不得猜新的源码路径，本轮又误读不存在的page.tsx，实际入口由示例README指向src/index.tsx。

**恢复性CLI警告必须与同端口成功回执配对。** `IDE may already started ... trying to connect` 后实际成功启动且完成auto，旧检查只见失败图标便误报。只放行这一精确警告及后续同端口server成功、auto完成；其他失败标记仍拒绝。缺回执、错端口、错顺序及成功后fatal都有[回归](../../benchmarks/tests/wechat-cli-control.test.mjs)。

**比较入口之前统一真实路径，哈希 helper 先核对参数契约。** esbuild 的 /private/var 路径与调用方 /var 或 symlink 不相等，曾导致入口未执行 mountPage；只看 WXML 的测试漏掉了它。buildPage 现在 realpath 入口，buildApp 对现存祖先和输出范围也用真实路径，[应用测试](../../tests/tsx-app.test.mjs) 通过别名构建后实际执行产物并断言 Page 注册及 symlink 源范围。hashFiles 使用 path.join(root, relativeFile)，不是 resolve，恢复脚本误传绝对路径曾重复拼根；改为显式 path.relative。该失败发生在连接工具前，归档保留，不当成微信故障。路径来源和 helper 契约应先读取，不能凭字符串外观猜测。

**原始 map 的 AST 转换必须在 TypeScript 同一次绑定图中完成。** 先 transform 独立 SourceFile 再注入 transpileModule，曾因 import alias 无 symbol.flags 失败。现在 transformer 在 transpileModule.before 中执行并链到 esbuild，保留 sourcesContent；测试同时定位 JSX 绑定表达式和普通方法原行，而非只检查 map 文件存在。

**首次列表确认值必须是首次提交的完整投影。** 旧 renderer 先确认空 rows 再写完整数组，曾导致完整首屏重复提交。当前已取消第二层 connectList 通道，完整根只发一次；prepare 必须先去除祖先覆盖的路径，再快照提交值，否则初始化会重复复制子树。[列表回归](../../tests/tsx-list.test.mjs) 断言首写一次及后续叶路径；[当前对照](../../docs/tsx.md#当前性能与体积) 保留历史成本，不能借全局 flush 修正。

**依赖哈希只读取磁盘文件，虚拟入口由产生它的源码封签。** buildRuntime 的 metafile 曾包含 <stdin>，第一轮应用验收在访问工具之前因读取它失败；runtime.inputs 现在排除虚拟项，编译器源码和实际输入另有哈希。失败归档〔已清理〕 不覆盖。

**路由已出现不等于原生导航已完成。** 旧 verifier 丢弃 __sm_event 返回的导航 Promise，只等页面路由即继续，曾在前进未完成时触发返回；只加路由门槛或把事件排到 setTimeout 仍失败。现在 mini.evaluate 返回并等待实际 handler Promise，再查路由/节点。完整十项运行〔已清理〕 前进耗时 1159 ms、返回 16 ms，首轮路由均匹配，exception 0。旧九项失败与只读恢复各自保留，不把恢复等同于原运行成功，也不靠延长等待或反复开窗。

**审计先核对报告自己的字段契约。** 性能报告的 screenshots 是数组，应用 verifier 的是哈希字典，输入字段也分别是 hashes 与 inputs/runtimeInputs。把应用报告直接交给通用 auditReport 曾在只读核对时因 .map 失败，未改变工具或测量；改按应用原契约逐项 verifyHashes。该失败保持失败，新核对〔已清理〕 单独封签，不能为了统一 schema 改写原报告。

2026-10-18收尾又误把独立关闭回执当包装回执，访问`release.capacity`失败；实际独立回执是顶层`capacity`，公开/兼容检查终态为`complete`而非性能回执的`passed`。原只读失败〔已清理〕保留，未重复在线测量。应在编写断言前读取每类实际字段及终态，不从旧包装器移植路径。

**For 的新增组件可能在 memo 延迟求值中创建。** 仅在 renderer 外包 currentScope，空列表重新 append 时上游内部 memo 仍可能脱离该同步 scope，导致 onShow 报“不在 setup”。宿主 context 现在放在页面/组件 root，通过 owner 继承，且优先于同步 scope，避免另一页面 setup 将旧 owner 的 hook 注册到错误页面。空态重建由 [tsx-list.test.mjs](../../tests/tsx-list.test.mjs) 固定，跨页面隔离由 [runtime.test.mjs](../../tests/runtime.test.mjs) 固定。

**WXML 生成合法不能只靠 Node 构建成功。** 原生属性直绑首轮使用嵌套对象 `data="{{...node, scope:{info:info}}}"`，实际微信编译器拒绝；随后字符串替换又漏掉一处闭合定界符。两轮均为0业务样本的编译失败，App未注册不能误判为启动或path问题。已改为集中生成平坦属性别名，增加data定界符契约，并用新工程44步原生文字/顺序核对〔已清理〕验证。原失败嵌套对象〔已清理〕、定界符〔已清理〕保留。

**生成标识符匹配需遵循标识符字符集。** `\b` 无法匹配以 `$` 结尾的原生属性别名；字符串replace还会解释 `$$`。别名替换现用显式字符边界和回调返回字面值，并排除rest props参数与自递归逻辑用途。相关[dollar/slot名称及非原生入口回归](../../tests/tsx-native-text.test.mjs)固定边界；复核发现问题后先终止并归档[未完成测量](../../benchmarks/results/upstream-tsx-runs/2026-10-17T13-49-57-967Z-80313631/run.json)，待终态和窗口释放后再改代码，不拼用其样本。

**避免给已知 TSX 叶路径再建一层行传输响应式图。** 旧 revision/结构信号曾在开发构建触发 owned-write 限制，后来用 ownedWrite 区分内部传输；当前 renderer 已移除该层信号，直接标记路径并复用 settle/bridge。业务信号仍遵循上游写入规则，不全局 flush。成本对照需交错重跑旧产物：本次旧版约 34 ms，未复现历史 95 ms；不能把环境高波动算作优化收益。

**原生节点查询用已知 class/id，不能把标签名当成可用选择器。** 任务清单首次验收用 button 标签查询，实际按钮可见但查询结果缺失，失败现场〔已清理〕 保留；对同一窗口 class/id 查询返回全部按钮。仅改 verifier 后 重连原产物〔已清理〕 通过 14 项，未重编译或重开；最终 owner 隔离改动再另建封签运行。查询错误不是框架未渲染，也不是 path 编译错误。

**先核对实际编译器 API，不能把旧 TypeScript 用法当成当前事实。** 首轮 TSX 实现从 `typescript@7.0.2` 直接读取 ScriptTarget/createSourceFile，实际入口不再提供旧 AST API，构建失败。现将 AST 转换精确锁为构建期 alias `typescript-compiler@npm:typescript@6.0.3`，类型检查仍用 TS7；检查安装包 exports 再实现，不靠降级整个项目解决。依赖理由见 [技术选型](technology-stack.md)。

2026-10-16 在监听器 AST 诊断中再次误导入 `typescript`，本地准备阶段失败；已改用现有 `typescript-compiler`。这是重复未查记录，不是新依赖问题。另一次查询猜了不存在的兼容检查脚本名；真实入口是 `benchmarks/check-tsx-compatibility.mjs`。新诊断依赖和入口应先从地图/现有导入及排除归档的 `rg --files` 解析，不重新猜命名。序列化进严格执行环境的函数须保持简单参数列表：`'use strict'` 与默认参数不能共存；此次默认 owner 参数由语法检查发现，改为函数体内补值。

**断点期间回调可以重入，时间区间不能作为唯一调用身份。** 12:30 失败〔已清理〕 在首个100行业务核对通过后，将 SDK 暂停时间匹配到4个重叠原回调区间；不是业务安装失败。此前监听器审计也误假定六槽全局相邻，已改为按同一载荷身份逐槽检查，仍拒绝缺槽、重复、乱序与同载荷重叠。现在从可见包装器调用帧直接读取 `event.id/slot/owner`，时间只作确切事件内的交叉核对；反例测试〔已清理〕 覆盖嵌套同槽与相同计时 tick。失败的9547现场只做了有界只读捕获〔已清理〕，PID未变；不恢复包装器、不复用、不重开，另建独立工程继续。此前12:21成功不能证明旧唯一时间匹配算法总是成立。

载荷对象身份也不是分发身份：同一对象可以连续或嵌套再次分发，审计现在按每个对象的分发栈分组，而非强制一个对象终身只出现六次。wrapper checkpoint/drain/restore 在原回调仍活动时拒绝，离线审计拒绝被切断的六槽组。上述失败捕获实际上观察到原 PID 一致，但旧捕获脚本只要求 PID>0/URL匹配，且按前缀扫描 owner；15秒宿主超时不取消目标执行，不能把该脚本描述成一般性的精确原进程隔离保证。后续失败捕获优先只读进程元数据；需要求值时，先限定原 PID、上下文、精确 owner 及输出上限。

**准备工程之后也不能再改被封签的诊断 helper。** 当前组件构建的 buildInputs 包括整个 shared 目录，未必只有进入应用 bundle 的文件。12:38 拒绝〔已清理〕 因准备工程后修订 listener-events helper，在连接工具之前就未通过 build-input 校验，0步、无现场操作；9548已成功的原场景未复用。保留原封签，不弱化门槛、不把旧 helper 的准备结果当新版证明；先冻结所有诊断源码，再准备新的独立工程。该拒绝不是新增的业务卡死。

**Node 默认解析的 solid-js 不是此处需要的 client 核心。** TSX 构建显式选择 browser 条件，业务/core/bridge 共享一份 vendor 和 signals；测试检查实际 esbuild inputs 包含 `solid-js/dist/solid.js`，排除 server 与 DOM renderer。不能用本地同名 mock 通过 Context/Show 测试后声称使用上游语义。 进程内`import('dist/index.js')`得到的导出集合同样是server构建的（2026-11-11多出`createDeepProxy`），与browser产物逐项比较前须用`--conditions=browser`子进程取值，见[体积契约](../../benchmarks/tests/size.test.mjs)。

**仓库内示例不能只收窄 rootDir 而沿用根包 outDir。** 示例 tsconfig 曾将 rootDir 改为 `src`，同时继承根包的 `dist` 输出目录；TS7 把 `solid-mini` 自引用的 `dist/index.d.ts` 反向映射到示例自己的 `src/index.tsx`，因此误报 onShow 未导出。`tsc --traceResolution` 可看到这条映射。现 [示例配置](../../examples/tsx/tsconfig.json) 保留仓库根 rootDir，只收窄 include；`npx tsc -p examples/tsx/tsconfig.json` 通过。先检查解析到的真实文件，不要凭导出错误重装组件或猜路径。

**原生 fields 查询必须按请求形状断言。** 首轮 TSX 验证请求 rect 却读 width/height，误报节点不可见；失败〔已清理〕 已保留，原始坐标和初值正确。修为 right>left/bottom>top 后，新验证〔已清理〕 只连接同一个封签窗口，不重建、不重开；应用输入与产物先核对未变，仅 verifier 变更单独留哈希。完成后有意恢复原工程并校验 ID，不把切换工程当编译恢复。

## 微信开发者工具自动化

**宿主样本标识必须在展开 trace/view 之后写入。** 原组件 runner 的 `{round, arm: arm.name, n, id, ...trace, ...view}` 被 trace 自带的 `arm` 轴对象覆盖，162 个正式步骤、231 次核对完成后在汇总失败。现在用 [componentMeasurement](../../benchmarks/shared/component-results.mjs) 把宿主标识放最后，并由 [测试](../../benchmarks/tests/component-results.test.mjs) 固定。完整采样且有独立有序核对时，可另建[离线恢复](../../benchmarks/recover-wechat-component-summary.mjs)，逐条核对并封签，只恢复标识，不改时间/补丁，不把失败源改成成功，也不为汇总错误重新开窗。

**同步首写不能复制全局 `flush(mount)`，也不能吞掉 Solid 的挂起协议。** 组件性能实验的全局 flush 会推进其他 owner 的工作，在 action 内还会被拒绝。公开实现使用 [binding.ts](../../src/binding.ts) 缓存 tracked read，再把当前组件各 channel 的首值交给 bridge 合并；普通 effect 继续负责更新、挂起与错误。直接把 render effect 的 compute 包进 catch-all，会把 `NotReadyError` 当成业务错误，并把上游 `StatusError` 包装暴露给 `onError`，改变既有语义。`onAttached` 写入尚未提交时首帧读到旧值也是 Solid 的规则，不能声称本地首写提交了这些写入。以上边界由 [component-initial.test.mjs](../../tests/component-initial.test.mjs) 固定，不靠记忆避免复发。

### 大规模组件验收的调用与渲染边界

**计数包装必须保留宿主能力，异步提交不能只比较补丁形状。** 旧内部组件只给 createBridge 传入 setData，丢失了 getPageId/groupSetData，使运行时已有的原生分组无法生效；原生 deferred 控制也逐行 queueMicrotask 后单独提交。原产物复现〔已清理〕 在 1000 行安装分别为 35473/36875 ms，单行更新约 100 ms。当前内部 adapter 转发绑定接收者的能力，deferred 控制按页合并微任务的绘制边界，仍保留各行补丁、独立 callback 与 pending。不能把旧计数包装的退化归为当前公开运行时的行为，也不能只凭相同 WXML/补丁声称只改变调度。实际分组与能力缺失回退由 [组件回归](../../benchmarks/tests/column-component.test.mjs) 固定；基准声明 component-scale-v2，原失败归档不覆盖。

**稳定的 wx:key 不保证派生行对象身份稳定。** 同一旧产物中，Vue 示例重排 1000 行时重新收到等值 meta，computed 又创建新对象，触发 1000 次组件写入、耗时 37319 ms。当前示例比较完整行的自有字段，等值时返回 previous；变化字段仍正常提交，回归覆盖重排及各个业务字段。它是示例投影优化，未修改 Vue Mini 包或调度器，不能把优化后的夹具冒充旧朴素 computed 对照，也不能宣称修复了第三方框架的通用问题。原生 deferred 与公开绑定原本就能跳过等值行，重排验证仍要求真实 WXML 顺序及结构正确，不能只看提交次数。

**SDK launch 成功不等于 App 已注册。** 首次失败〔已清理〕 在读取 getApp().__benchmarkBuild 时 App 尚不存在，0 样本；随后同窗口就绪。共享启动 helper 现在在 SDK 成功与 connect 两条路径等待同一连接的构建标识，缺失时有界等待，错误标识立即失败并断开本次连接，普通 RPC 错误不被吞掉；不为它重开窗口。契约见 [wechat-ready.test.mjs](../../benchmarks/tests/wechat-ready.test.mjs) 与 [wechat-launch.test.mjs](../../benchmarks/tests/wechat-launch.test.mjs)。该首个失败不是 path undefined，入口就绪检查不证明安装包初始化根因已修复。

**宿主等待预算不会取消工具内部的单次 RPC 超时。** 完整矩阵失败〔已清理〕 在内部 bridge 组 1000 行 install 等待时超时；随后同一个 job 已完成，最后组件确认 30607 ms、1000 次提交、pending 0。不能因此重执行测量、丢弃慢样本或宣布挂死。验收器让原页面方法只运行一次，通过 job id 读取原始结果；同步 AppService 工作也可能阻塞短轮询，工具超时只恢复读取同一 job，受总预算约束，错误/未完成 job 留存。页内时钟和栅栏不变，恢复事件另记，真实页面错误立即失败。契约见 [wechat-long-call.test.mjs](../../benchmarks/tests/wechat-long-call.test.mjs)。

**双列表数据规模和同时渲染节点规模要分别写明。** [10000 个原生行视图诊断](../../benchmarks/results/wechat-component-boundary-runs/2026-10-14T12-11-31-904Z-ebe4843e/README.md) 同时渲染两套 5000 行时未取得 callback/节点；直接原生提交同补丁也未收敛，单独渲染任一套 5000 行成功。后续 [48 项 lists 验收](../../benchmarks/results/wechat-component-lists-runs/2026-10-14T12-05-08-612Z-c6788efd/README.md) 始终保留两套完整数据，分支切换各自的 5000 行真实节点；它覆盖要求的单表规模，不关闭同时显示的失败。诊断观察不证明微信固定行数上限，也不作为性能比较。

### 编译失败不能靠换端口当作修复

**公开组件不能全局观察自己的 data 写入。** `defineComponent` 的 `**` 在首帧 setData 后重发全部属性，确认指纹虽阻止第二次原生提交，绑定仍多读一次。现在组合观察声明属性的 `property.**`，保留对象/数组原地修改通知，单次原生事务只刷新一次。1000 组件受控首写读取 2000 → 1000、提交均为 1000；计数归档〔已清理〕 不含模拟器耗时。回归也须按监听路径派发，不能硬编码调用 `observers['**']`。

**工具升级后先核对路径和初始化状态。** 当前产品从 2.01.2510290 的 `package.nw` 变为 2.02.2608080 的 `app.asar`；Info.plist 的 36.6.0 是 Electron 版本。新 appPath 对应新配置目录，不能沿用旧路径和服务状态。此前服务诊断〔已清理〕 确认项目打开但服务端口关闭；用户开启后，同工程同 9573 端口恢复〔已清理〕，随后正式复测通过。只保留选定字段和配置文件哈希，不复制完整配置或登录数据。打开项目不等于开启服务，连通也不等于旧编译错误根治。定位源码路径先用 `rg --files` 找到实际文件，不能猜旧版本路径或臆造组件子目录。

**安装计时必须说明页面历史与 fixture 变化。** 组件正式 runner 的 1000 行 install 接在同页 100 行操作之后，结构 clear 只在预热；`coupons(count)` 的随机种子包含 count，扩容还会改前 100 行元数据，不能称为纯追加或冷挂载。[历史对照](../../benchmarks/probe-component-install-history.mjs) 必须另行控制新页面、清空、保留旧数据与替换旧数据，保留原正式基准。两框架在混合更新/创建场景都可能慢，不能先假定 Vue Mini 无此问题；耗时和内部因果分别验证，不能靠清空页面掩盖差距。

**原生方法可能是带副作用的 accessor，探针不能直接赋值。** 3.16.2 当前 SDK 的 `groupSetData` setter 实际调用 `Uo(this, "setData", value)`；首轮开关探针〔已清理〕 因此替换了旧组件的提交方法，900 个新组件完成而 100 个旧视图未更新。此前探针失败还没保留 trace/snapshot，是诊断缺口，不得因后续恢复而回填。修复用 `Object.defineProperty` 遮蔽 accessor、断言 setData 身份不变、finally 恢复 descriptor，并在断言前保留 trace/snapshot/model/timeline；重建页面是清理此次诊断污染，不是编译错误恢复。独立审计〔已清理〕 保留真实 SDK 字节哈希/片段及实际 setter 的桩验证，成功对照〔已清理〕 保留全部开关证据。运行时只调用此方法，没有替换它；正式测量不受失败探针影响。

**计数器时间不是原生调用耗时，组件标签也不是已验证的选择器。** 首次 mixed 探针通过 `page.selectAllComponents('row-view')` 取得零实例，虽然组件作用域见证正常；失败〔已清理〕 保留，改用已有计数 registry 做时间线。真正的 native submit/return/callback 另封签 app.js，在框架安装前捕获宿主 setData；不能把 registry 的调用递增当作 native return。方法、计时与限制统一见 [修复报告](../../benchmarks/results/component-install-fix.md)。

**规范化另一个对象不能修复闭包捕获的原始对象。** [只读安装包探针](../../benchmarks/probe-wechat-compiler-artifact.mjs) 在新版实际过滤器上重现缺根错误：filterFactory 捕获 rawProject，DevtoolsProject 却另行规范化缺根为空串。创建后者不会更新前者；只给同一捕获对象补根可消除探针错误，但不是已部署修复，也未查明启动时缺根对象的来源。四项对照与包哈希〔已清理〕。

当前包的 context formatter 自身有根路径空串兜底，七项包对照〔已清理〕 执行实际 formatter/filter 验证了该边界；排查须区分格式化 context 路径与直接 raw 输入，不能仅因函数名称相似就认定旧故障的调用链已经证明。

进一步的 16 项包对照〔已清理〕 找到启动直接 raw 预编译路径，但实际 main 配置合并对缺根/读失败也兜底空串。故“绕过 formatter”只是传播路径，不是缺根来源；注入 truthy 非字符串配置可得到 undefined，也不能据此倒推出原现场就是该输入。下一次必须比较故障时 main 返回值、backend raw 缓存与 filter 捕获对象，而不是把尚未验证的读取竞态写成结论。

**先定位编译错误的输入，再继续组件测量。** 2026-10-14 用户指出：同一 `path undefined` 错误重复出现，代理却重复采用重新编译、换端口和新建工程的恢复办法，没有先确认触发条件。这是已发生的排障错误；恢复一次自动化连接不等于修复编译失败，重复失败必须转向捕获原始输入和最小复现。

- 已捕获：2026-10-14 同工程启动时，临时内存包装原始 `path.posix.join`，原样调用并记录非法实参，得到 `join(undefined, '@babel/')`。栈顶是工具包 `f274376d41497e4536b214a6d818053b.js` 的 `filterFactory`，它对捕获的原始工程对象执行 `join(a.miniprogramRoot, '@babel/')`，由 `summerCompiler._getPackageFiles` 调用。不是此前猜测的 `entry.source` 缺失；稍后当前配置和 compiler 的根都已是 `miniprogram/`。原始捕获〔已清理〕 保留实际参数、调用栈和诊断限制，临时包装已恢复，未改安装包。
- 尚未证实：配置初始化的哪条路径使原始工程对象缺根，以及如何可靠防止过滤器捕获该对象。已定位触发点，不等于启动根因已修复；[原失败](../../benchmarks/results/wechat-column-component-probe-runs/2026-10-14T01-10-56-491Z-f809ce7e/run.json) 仍为失败。`getCompileOptions` 返回 Promise，早先同步读取其字段的 trace 无效，不能作为参数正常的证据；新捕获已明确排除它。
- 已修复的自有控制流：`wechat-launch.mjs` 在 SDK 已打开窗口后遇到版本字段缺失，只等待同端口就绪，不再次执行 `auto`；已连接但 AppService 未就绪时也不重开；构建身份不符立即失败。组件、窗口和首屏入口只保留一次启动，失败不关闭现场、不换端口重试。行为门槛由 `wechat-launch.test.mjs` 与 `evidence.test.mjs` 固定；这些修复不等于安装包的配置初始化错误已根治。
- 下一次操作：沿过滤器创建时捕获的原始配置向前定位初始化时序，验证候选修复后另建证据。编译失败与组件安装慢分别验收；当前性能定位见 [证据状态](evidence-status.md#组件首写与编译错误的当前定位)。

**CLI 改变窗口后必须重新读取界面。** 2026-10-14 CLI `auto` 重建项目窗口后，代理沿用此前 DevTools inspector 的关闭按钮索引，随后前台退到旧工程且新端口消失；有误关新窗口的可能，不能归为工具启动失败。任何 CLI 打开、关闭或替换窗口后，先重新取得界面与项目路径，再操作按钮；不能把 CLI 前的 AX 索引带到 CLI 后使用。


**组件观察器不能把自己的确认写入当作新输入。** 自定义行组件用 `setData({revision})` 或 bridge 写入确认视图时，`**` 观察器也会再次执行，形成自触发循环。[失败运行](../../benchmarks/results/wechat-column-component-runs/2026-10-13T22-31-12-926Z-239cc4fc/run.json) 超时；现在两个组件只观察 `row, meta, hot, amount, scalar`。AppService 回归重放组件自己的 data 写入，循环会立即失败，不能靠增加超时预算解决。

**组件 WXML 必须在组件自身作用域核对，隐藏后不能按保留属性要求节点。** 页面级 `createSelectorQuery` 看不到组件内部的 `.window-row`，[原失败](../../benchmarks/results/wechat-column-component-runs/2026-10-13T22-53-49-943Z-98cf324a/run.json) 得到 0 行。每个实例现在提供自身选择器见证，页面按实际可见的属性 key 排序，并拒绝缺失或重复身份。非窗口页面隐藏时仍保留属性数组，但实例已卸载，合法节点数为 0；VM 回归必须保留这个区分，不能用页面 props 伪造渲染结果。`componentPending` 也由实时快照读取，不能只在测量 trace 中存在。

**VM 不要额外注入 AppService 没有的全局函数。** 组件驱动的 append 用了 `structuredClone`，Node 回归因 sandbox 提供该函数而通过，[模拟器运行](../../benchmarks/results/wechat-column-component-runs/2026-10-13T22-59-01-014Z-a6e1da31/run.json) 却报 `ReferenceError`。共享 `windowMeasure` 已在计时前 JSON 归一化参数，驱动可以直接追加归一化后的行；回归现不注入 `structuredClone`。诊断入口同样必须经过 `windowMeasure`，直接调用底层 `windowInstall` 会绕过跨 realm 归一化，[两次诊断失败](../../benchmarks/results/wechat-column-component-probe-runs/2026-10-13T23-07-42-116Z-d89d24ee/run.json) 保留，不当作被测框架失败。

**`wx:key` 指向循环项自身的字段。** 组件模板迭代的是 `{row}` 或 `{meta, amount}` 属性包装对象，`wx:key="id"` 需要包装对象顶层的 `id`，不能只存在于 `row.id` / `meta.id`。属性生成器已显式发布它，VM 按该字段复用组件。此前 [1000 行安装缺失节点](../../benchmarks/results/wechat-column-component-runs/2026-10-13T23-01-15-179Z-108ddfb6/run.json) 在 完整步骤探针〔已清理〕 中没有复现；顶层 key 缺口是确定问题，但不能据此宣称那次节点缺失的根因已经证明。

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

**窗口工程的配置是 AppService 启动排障的疑点，原生控制通过仍须逐工程验证。** 窗口验证在 9497/9498/9500 上反复探测超时，而 9499 原生控制〔已清理〕 的标识、WXML 与截图通过。独立诊断仅保留原生首页：原配置在 9501 失败〔已清理〕，缩减配置在 9502 通过〔已清理〕，只将 setting 改为 `{es6:true}`、保留标题和样式在 9503 通过〔已清理〕。移除显式 `minified:false` 后完整四页工程在 9504 完成所有行为采样，随后汇总另因下述字节断言失败；相同配置的 9505 [新运行](../../benchmarks/results/wechat-window-runs/2026-10-13T20-23-47-479Z-6e639c48/run.json) 再次探测超时。因此配置不是已经证明的根因或通用修复，工具启动仍不稳定；诊断不计性能结果。入口见 [run-wechat-window-startup-probe.mjs](../../benchmarks/run-wechat-window-startup-probe.mjs)，每次另开运行；SDK 在返回连接前失败可能遗留不可访问的 socket，失败记录写完后入口退出，避免空等。

**SDK 的嵌套操作参数也必须在页面内归一化。** 列模板的 首次运行〔已清理〕 在 append 的严格 JSON 快照中报 `Data bindings accept only plain objects and arrays`：SDK 传入行的 prototype 不等于页面的 `Object.prototype`，只有顶层字符串/数值参数的更新没有暴露此问题。页面内 `JSON.parse(JSON.stringify(operation))` 后另建 [成功运行](../../benchmarks/results/wechat-columns-runs/2026-10-13T18-58-17-753Z-7335225f/README.md)，不能因此放宽运行时对非普通对象的拒绝。归一化是 harness 成本，应在 mutation 和安装计时之前做；[column-driver.test.mjs](../../benchmarks/tests/column-driver.test.mjs) 用 VM 与宿主的不同 realm 固定此边界。密度 reset 同步调整了计时边界，旧密度安装时间仍包含归一化，历史数值不重写。

**CLI 关闭成功不表示旧端口立即释放，不能因此盲目换端口重试。** 历史 失败运行〔已清理〕 的 data 第一次探测超时后，后两次只报端口占用；后续 [冒烟运行](../../benchmarks/results/wechat-startup-runs/2026-10-13T17-29-52-320Z-af0d939f/README.md) 使用独立端口后得以继续，但它只绕过了占用，不证明编译或配置初始化已修复。当前入口已取消这种自动重试，首次失败保留现场，先诊断再启动。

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

**归档报告不能覆盖或重新标记；历史数据按明确清理授权处理。** 新运行始终另建目录、记录实际终态，不能把旧结论改写成当前源码实测。2026-10-20 用户进一步要求“历史数据删掉吧”，清理旧成功/失败/中断原始快照、旧源码/构建副本和临时备份，只保留历史简报、根级运行状态及当前正式基准/安卓报告直接引用的16个完整运行。[当前范围与清单](../../benchmarks/README.md#结果体积与历史明细清理)。旧目录的`PRUNED.md`说明原始文件可能已经不存在，历史passed只描述删除前状态，遗留问题不因此关闭。不能以“证据”为由无限留存全量节点树，也不能隐瞒删除后的复核边界。

**忽略目录不等于全是可重建缓存。** `.generated/` 曾混有唯一诊断脚本和SDK源码捕获，不能仅凭目录名推断可重新生成。2026-10-19曾先备份再清除临时工作区；2026-10-20用户授权删除历史数据后，该旧备份也已删除，不能再按旧恢复说明操作。新诊断使用保留的仓库入口重新采集，不能拿新材料冒充旧封签输入。

**实验测试有直接依赖历史录制的旧耦合。** `benchmarks/tests/inspector-*.test.mjs`中的部分测试直接读取忽略的`results/*-runs/`快照/SDK源码。历史数据删除后，这些回放需要重新采集匹配版本的材料，完整`benchmark:projection:verify`不能视为可直接运行或已通过；基础公开测试和独立`benchmark:evidence`不使用这些录制。后续应把需要长期回归的最小输入作为专用、版本化的测试夹具，避免依赖可清理的完整运行目录；不得通过跳过断言或编造SDK录制来宣称回归通过。

**复跑型 harness 写 `<kind>-runs/<run>/`，不写回归档。** `benchmarks/shared/evidence.mjs` 的 `runPaths()` 给每次运行分配时间戳 + 随机后缀的 id，`reserveRun()` 直接 `mkdir` 而不带 `recursive`，已存在的运行目录会让它抛错——故意如此，运行目录即使是半截的也算证据，绝不复用。所有复跑入口（node、backpressure、costs、optimization、scaling、projection、density、public-list、wechat、wechat-render、wechat-list、wechat-probe、wechat-ui、wechat-render-summary）都已按这个约定写入 `results/<kind>-runs/<id>/`，结果与报告文件带 `{ flag: 'wx' }`，截图只写本次运行目录。旧入口把结果写在 `results/wechat-probe.json`、`results/wechat-attempt.json`、`results/wechat-render/results.json`（连同同名截图）的做法已废止，那些文件只作为历史留在原地。

**失败和半截运行也要留下记录。** `reserveRun()` 先写 `run.json`（`state: 'running'`），未捕获异常与提前退出把它改成 `failed` 并附堆栈与退出码，`completeRun()` / `failRun()` 收尾，同一个运行不能结束两次。2026-10-14 修补已付过代价的中断缺口：`SIGINT` / `SIGTERM` / `SIGHUP` 不会触发原有 `exit` 收尾，现在直接记录失败、信号、原因和结束时间，再按原信号终止；已完成运行释放监听。`SIGKILL` 与断电仍不能收尾，历史半截目录保留原状。证据是 [evidence.test.mjs](../../benchmarks/tests/evidence.test.mjs) 的真实子进程测试，三个信号分别验证同进程两个未完成运行都收尾、已完成运行字节不变。四类微信入口在没有工具环境时也必须留下 `failed` 运行而不是静默改写归档，这一点由同文件的协议夹具固定。

**连上的窗口不等于跑的是这份产物。** 微信工具会复用已打开的项目，`WECHAT_CONNECT=1` 重连时本地路径看着对、`miniprogram/app.js` 其实可能是上一轮构建的。现在构建时往 `app.js` 写一个随机 `__benchmarkBuild` 标识并把输入/产物哈希记进工程根目录的 `benchmark-build.json`，连接后断言在跑的 AppService 携带同一标识；产物快照复制进运行目录，构建目录被清掉也能回查。`WECHAT_SKIP_BUILD=1` 必须显式给出 `WECHAT_PROJECT_PATH`，不允许“跳过构建但随手用默认目录”。

- **改了 harness 就重连不上旧工程。** 封签记录的是构建时的输入哈希，`prepareWeChatProject()` 在重连时仍逐项校验。只要后来改动 `benchmarks/run-wechat-density.mjs` 或 `benchmarks/shared/wechat-launch.mjs` 这类被记入输入的文件，旧工程就会以 `deepStrictEqual` 输入漂移失败——这是归档保护按设计工作，不是可以绕过的故障。要跑新报告就用新构建新封签；旧工程与旧运行保持原样，不要为了重连把哈希或输入清单改掉。

**后续步骤只读已有的运行。** 真实点击与摘要各自新开运行，用 `openRun()` 按运行 id 或显式路径读取测量运行——它只解析 `run.json`，调用方检查状态与内容，从不修改源运行。这样一次点击链的 `prepare`/`verify` 与它引用的测量都能各自独立复查。

**报告正文里的数字必须由同一次的数据算出。** 第一版 density runner 把 `0.133 ms` / `10.206 ms` / `20–40 倍` 写死在模板字符串里，和它自己输出的 JSON 对不上（实际约 `0.18` / `10.34 ms`，字节比随密度在 `4.1×` 到 `21515×` 之间）。错误只留在归档报告里，不会有人自动发现。现在结论段一律从 `summary` 现算。

**整个原生 page.data 的字节数不是跨页面实例的不变量。** 窗口汇总失败运行〔已清理〕 完成 612 个正式步骤与 816 次行为核对，SDK exception 为 0，随后在 `retainedViewBytes` 的样本相等断言失败。AppService 检查发现开发者工具注入 `__webviewId__`；编号从一位变成两位，100 行 bindList 常驻 JSON 从 10733 B 变成 10734 B，而补丁仍为 10715 B。修复只将完整宿主 JSON 的汇总改为中位数/min-max，保留每个原始值；模型、补丁字节、节点和绑定数继续严格核对，不能因此放宽正确性门槛。失败运行保持失败，新源码须重建、封签并另跑。 2026-10-17录制准备探针又对完整page.data做纯业务对象相等断言，再次因__webviewId__失败。现机器约束在`benchmarks/shared/inspector-record-data.mjs`：仅允许该SDK字段和两项业务字段，SDK编号必须等于已捕获逻辑pageId；实际失败输入及错误编号/缺字段/未知字段/业务值反例进入`inspector-record-data.test.mjs`。新失败保持failed且原现场保留，不能由修正离线断言推出在线录制成功。

**报告标题与结论不得超出这次运行真正做的范围。** 同一入口可以有不同覆盖面的模式：列模板 runner 的 `--conditions-only` 不产生任何鼠标输入，报告必须写明 `scope: conditions-only` 与 clicks 为 0，不能把“条件分支通过”写成“点击通过”。反过来，历史 [列渲染报告](../../benchmarks/results/wechat-columns-runs/2026-10-13T18-58-17-753Z-7335225f/README.md) 末段曾用“条件”描述当时并没有条件分支的模板，属于同一类越界，生成器已更正、历史报告原样保留。写报告时按 `scope` 与实测断言生成措辞，不用更漂亮的说法覆盖实际覆盖面。

**同一入口的排序不会跨运行保持。** 密度两轮成功运行的公开逐行与公开整表在短字段上都是整表略低（48/44、45/41 ms），长字段却从 49/148 变成 118/118 ms —— 排序翻转，min-max 也大幅重叠；原型 sparse/whole 在 1000 行方向一致，但 100 行改全部本轮反成 8 比 7 ms。结论只能限定到“哪一轮的哪一格”，不能继承上一轮的分界或据此拟合阈值；每轮都要从自己的 `summary` 现算，并写清运行 id。

**运行中的 JSON 可能正处于半写状态。** 上游协议基准进行第三轮时，监视器恰在 writeFile 的 2 MiB 分块之间解析 results.json，遇到 Unterminated string；测量进程与原生回调并未失败。运行期间先读日志，终态再按 run.json 与哈希核对完整 JSON；不能把监视读取竞争当成渲染或编译错误，也不能为它重开窗口或重跑操作。此入口尚未采用临时文件加 rename 的原子进度发布，运行中快照不是终态证据。

**中途快照在完成的运行里是重复数据。** density runner 每格写一次 `progress.json`，整轮原始补丁很大：一轮 17.75 MB 的 `progress.json` 与 `results.json` 只差 `state` 和末尾 8 KB 的 `summary`。留着它会把归档翻倍，所以运行成功时删除中途快照，失败时保留作排障；两次已完成的运行按同一规则去掉 `progress.json`，`results.json` 未被改动。`run-wechat-render.mjs` / `run-wechat-list.mjs` 有同样的残留，别把它们的中途快照当成必须归档的证据。

**审计器必须识别新报告名。** `audit-evidence.mjs` 的白名单先前遗漏 `batch-list.json`、`resources.json`、`size.json` 和 `startup.json`；运行状态虽被收录，报告自身的输入与产物却没检查。现已补齐四类并用临时目录验证报告/产物都入账；新增入口时同时维护此覆盖，不能把“发现 run.json”当成“核对了测量”。

**截图哈希的字段形状也要被审计器覆盖。** 旧渲染报告用 `sha256`，密度报告用 `[file]`，首屏报告用 `hashes[file]`；只读第一种会把另外两种的完好截图误报为漂移。审计器兼容三种已有形状，优先采用显式 `sha256`；无哈希的截图为 `not recorded`，不算匹配或漂移。`benchmarks/tests/audit-evidence.test.mjs` 覆盖三种匹配格式、已改变文件、缺失文件与未知哈希；报告表也单列截图可用性。早期错误审计快照保留，修复后另建快照。

**改 `package.json` 会让旧报告哈希对不上。** 报告记录的是测量那一刻的源码哈希；新增一个 npm script 就会让 `package.json` 那一条失配（`public-list.json` 与 `projection.json` 都各中过一次，`package.json` 已从 `f728392e…` 走到 `3163c854…`）。正确做法是在报告里写明漂移范围，而不是偷偷重算哈希；被测源码与 bundle 没变时，结论仍然成立。

**不要拿旧报告当断言的锚。** `benchmarks/run-projection.mjs` 原来在测量前断言当前 `src/runtime.ts`、`src/index.ts` 等文件与 `results/node.json` 记录的哈希一致；`lists` API 落地后这两个文件已变，该断言必然抛错（2026-10-13 复现：实际 `4aa88f6b…` 对记录 `b93bc878…`）。现在改成把旧报告当对照：记录它们当前的文件哈希与逐键漂移（JSON 的 `baselines`），报告正文只列出漂移文件名，然后写进新的 `results/projection-runs/<run>/`。断言只保留“本次测量期间输入与产物没变”这一段。

- 处理只有两种：明确重跑该报告并当作新证据，或在报告里写明漂移范围。不要只把哈希改成新值。
- 仅脚本、注释这类改动（被测源码与 bundle 未变）不动结论；`src/` 变了，旧报告的结论就不再自动继承。
- 漂移方向不统一，要逐报告看：`node.json` / `projection.json` 的 `src/runtime.ts`（`b93bc878…` → `4aa88f6b…`）与 `src/index.ts`（`55eebe41…` → `3fbe141e…`）已变，另有 harness 漂移；`public-list.json` 已记录的被测源码仍匹配，漂移的是 `package.json` 与 `benchmarks/run-list.mjs`。不要把“已记录的源码匹配”扩写成“整份证据已经是当前复测”。

## Solid 2.0.4 升级时付过的错

AI 记录，未经人工确认。2026-11-26 从 `2.0.0-rc.14` 钉到 `2.0.4` 时，开发条件的测试先失败，原因不在业务夹具。

- **`deep(undefined)` 会抛 `Cannot read properties of undefined (reading '_fam')`。** `value?.[$TARGET]` 缺失时，`undefined !== undefined` 为假，接着就 `walkT`。`null`、数字和普通对象仍会提前返回。页面、列表和 TSX 绑定都走 `trackDeep`，`undefined` 继续编码成 `null`。上游修好之前不要改回直接调用 `deep`。
- **development/observe 的 client 构建无条件调用 `performance.now`。** 生产 `solid.js` 不调用。微信逻辑层和测试 VM 都没有 `performance`。编译器 banner 在全局缺失时用 `Date.now` 补一个。只改测试 VM、不改 banner，开发者工具里的 development 构建仍会在 lazy 加载时抛 `ReferenceError`。
- **边界已经接住的计算错误，user effect 的 error arm 仍会执行。** 子树输出如果把错误交给页面 `onError`，`Errored` 的 fallback 能显示，测试里的 `console.error` 也会收到同一份错误。边界内要重新抛出，让上游把错误留在边界里。

## 运行时约定

**`update(key, patch)` 不能改 key。** 补丁里出现 key 字段会被同步抛错，提示改用 `replace`；列表的结构变化一律走 `replace` / `append` / `remove`。

**`replace()` 不是“发一张整表”。** key 稳定时 `createList.replace()` 复用已有行 store，只有真正变化的行进入补丁——字节数与逐行 `update()` 完全相同，却要多付“把每行快照重新写回 store”的校验与赋值成本。5000 条改全部：`update` 循环 46.670 ms，`replace` 61.852 ms，两者都发 132641 B 稀疏路径。想发真正的整表补丁，目前只能靠 `bindList` 的行身份变化回退（同一场景 14.137 ms / 538047 B）。证据见 [密集更新交叉点](../../benchmarks/results/density.md)。

- 这个行为由回归测试固定：`tests/list.test.mjs` 的 "same-key replacement reuses subscriptions and new objects stay input-isolated" 断言 `replace()` 之后只发变化的行路径。

**声明名会冲突。** `data`、`lists`、methods 与宿主已有的属性、以及 `setData` / `onLoad` 这类保留名不能重名，运行时在 setup 阶段直接抛错（保留名列表在 `src/runtime.ts`）。重复 key 在 `createList` 中同样直接抛错。

**非法输入同步抛错，之后仍能恢复。** 非法行、非法 key、非法补丁值当场抛出，后续合法更新照常提交——写业务代码时不要用 try/catch 把它当成致命状态。

**声明列表强于稀疏修改，不等于密集更新也快。** 改全部仍要逐行跑 effect 并读取声明字段，实测慢于原生整列表；模拟器里挂载组件另有组件级提交。要评估密集场景，见 [../solid-mini/benchmarks/results/public-list.md](../../benchmarks/results/public-list.md) 与 [wechat-list](../../benchmarks/results/wechat-list/README.md)。

## 性能入口与命令环境

**新的性能入口也必须复用单次长任务提交协议。** 9580在5000行预热使用Page.callMethod等待同步提交回执，IDE自己的RPC超时先于宿主预算触发，任务ID尚未归档；只读现场已有5000行，不能由超时推断没有执行，也不能倒推原callback已完成。已有wechat-long-call.mjs能够按同一job查询、先持久化再释放；新入口不得另建直接RPC慢路径或重发业务。修正同时保存提交前请求、每次传输阶段与原结果；新VM反例模拟回执丢失，实际公开提交仍仅执行一次，结果采用JSON原语传输。原失败〔已清理〕、141输入/73产物只读归档〔已清理〕。

**选择Node版本只前置PATH，不能替换已有工具路径。** 本轮把PATH设为Node/brew/system目录后，封签检查无法spawn rg，尚未运行任何测试；正确形式是Node目录前置现有PATH。失败检查〔已清理〕保留，不能归因代码。文件名也先从rg --files取得，本轮猜测release辅助文件名导致只读sed失败，不得沿猜测继续执行变更。

**取消只作用于自己拥有的等待者。** 9579新IB适配在真实就绪前只排队自有请求，取消不完成原SDK pending Promise；已转交SDK的异步任务不可强制撤回，须排空后关闭模式并精确恢复。pagehide离线契约与AbortSignal在线成功不代表所有小程序导航都自动取消。协议〔已清理〕。

**跨CommonJS包的VM验收必须隔离模块变量。** 体积拆分改变压缩符号后，upstream测试把app.js与页面bundle当同一global脚本执行，页面的var j覆盖了app闭包中的UTF-8统计函数，实际j变成Object.prototype.hasOwnProperty，首个Solid small/add-100随之报错。真实工具按模块加载；不能为迁就错误夹具恢复未使用列表依赖或改业务计时。测试改用独立CommonJS函数作用域，共享原App/Page平台全局，并断言私有符号不泄漏；完整顺序工作负载随即通过。原431项中的1项失败及封签日志〔已清理〕。

**系统锁定状态读取也要遵守真实返回结构。** 本轮ioreg的plist经管道输入不可seek，plistlib.load失败；改loads后又因假定顶层数组失败。最终兼容dict/list结构只输出锁定布尔，确认屏幕仍锁定；不能由解析失败推断锁定状态。后续优先复用已验证命令，避免重新猜测结构。

**封签必须跟随实际编译器别名。** TSX新增准备入口首版使用import.meta.resolve(typescript)，只归档TS7版本入口，遗漏compiler/index.mjs与runtime-usage.mjs真正导入的typescript-compiler（TS6 AST）。产物与48步VM检查仍有对应证据，但早期准备不能声称完整编译器输入覆盖。新入口改为实际别名的实现文件和package.json，并由TSX夹具测试断言这两份封签存在；类型检查器版本不充当AST编译器身份。

## 模拟器对照与模板成本（2026-11-10）

AI记录，未经人工确认。证据：[诊断对照](../../benchmarks/results/upstream-arms-probe-runs/2026-11-10/README.md)。

- **模拟器计时期间不要在同机跑测试或构建。** 一次对照中途并行跑了两遍测试套件，TSX创建从约189变成233 ms，足以把结论反过来；那两次运行作废重跑。Vue同一格在各次干净运行之间也有57–76 ms的波动，小于约10 ms的差异要重复后再信。
- **false的`wx:if`模板占位不是免费的。** 每个组件5个从不为真的占位，1000个组件的创建多约30 ms、切换多约70 ms。此前把差距归到表达式求值，而简化表达式、去掉override判断都没有可分辨收益。
- **Node逻辑线程耗时不能预测模拟器里的组件成本。** 把组件初始化从约11降到6 µs，模拟器创建只快了几毫秒；去掉每组件的首帧setData（及其门槛块）才快了约50 ms。先用trace里组件setData的起止时间判断时间花在哪一侧。
- **诊断产物改动后要换构建ID。** 手工改已构建工程的WXML/JS做单因素对照时，同时改`benchmark-build.json`和`app.js`里的ID并用新端口，否则探针会连上旧窗口。
- **vm/跨realm对象不是“普通对象”。** 用原型判断是否普通数据时，测试宿主在另一个realm创建的属性对象会被判为非普通；对这类对象按引用相等判“未变化”会吞掉原地修改。现在非普通对象一律视为已变化。
- **`transpileModule`会重新解析源码。** 转换前在`file`上找到的节点与transformer里拿到的不是同一对象，要按`pos`/`end`对应。
- **先做页面/组件交叉，再猜原因。** 把A臂页面配B臂组件（只改页面json的usingComponents）一次就能把差距分到页面侧或组件侧；随后在手写的Native页面上逐项加特征。此前凭推断认为选中一项慢在组件模板、整表更新慢在传输量，两个都错：差距在页面的行包装上（[对照](../../benchmarks/results/upstream-arms-probe-runs/2026-11-10-lists/README.md)）。
- **WXML里按动态下标取值会失去按路径更新。** `rows[item]`这类表达式让任何对`rows`的写入都重算全部行，传输字节从108KB降到4KB也更慢。减少字节不等于减少视图层工作。
- **开发者工具残留实例会让后续运行全部失败。** 一次自动化超时后，旧实例仍占着端口并开着上一个工程：之后的运行要么连接超时，要么报构建ID不符。换工程或失败后先 `cli quit` 并等进程退出再启动。探针失败时把已测样本另存为 `<out>.failed.json`，只供排查，不是结果。
- **Node里的“热”数字会误导。** 逻辑线程基准每个进程只跑一遍，测到的是首次执行的冷代码（整表更新冷19 ms、热6 ms），与模拟器里每步只执行一次的情形一致；逐组件基准报告的第三轮attach受GC落点影响，各轮在4–13 ms间跳动，惰性props一度被它显示为“变慢2.4 µs”，按首轮看其实更快。比较改动时看首轮或看逻辑线程基准。
- **每实例多分配两个空对象就能让卸载耗时翻倍。** 给属性getter加两张`Object.create(null)`表后，逻辑线程基准的全部删除从约9变成17 ms、创建多2 ms，改为首次使用才分配即恢复。热路径上每个组件实例的常驻分配都要量过。
- **VM测试里从宿主realm传进去的对象不是“普通对象”。** 用宿主侧的数组去resolve一个guest里的Promise，绑定会报“只接受普通对象和数组”，Loading看起来像永远挂起。测试数据要经`g.call`（JSON进guest）传入；断言guest数组前先`JSON.parse(JSON.stringify())`。

**清理证据后要逐条跑一遍入口。** 2026-10-20删除历史数据后，九条`npm run benchmark:*`在三周内一直是坏的而无人发现：四条启动即读已删的归档基线，一条默认输入已删，一条守卫要求源码等于旧提交，一条按字符串向`src/runtime.ts`注入而目标代码已改，一条不认识新报告的截图形状。静态搜索只找到其中五条，其余靠实际运行才暴露。删数据或改被注入/被哈希的源码后，跑全部Node端入口；按源码字符串匹配的诊断必须在匹配数不为1时失败（[profile-node.mjs](../../benchmarks/profile-node.mjs)保留了这一断言）。

**封签脚本把测试文件当输入哈希，删测试会弄坏脚本。** inspector系列的准备/审计脚本在`hashFiles`清单里列出对应的`tests/*.test.mjs`；只删跑不通的测试会让存活脚本ENOENT。删除前按文件名在全部脚本里搜索引用，而不只看import。

