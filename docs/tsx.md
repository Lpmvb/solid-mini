# Solid 风格 TSX

入门与编码注意事项见 [solid-mini 使用指南](usage.md)，本文保留编译接口、能力边界与验证证据。

已实现页面/原生组件 TSX → JS/WXML/JSON、多页共享 runtime 与 watch，业务默认导出函数组件，响应式 API 从真正的 `solid-js@2.0.5` 导入。编译器不使用 Solid Web renderer；逻辑组件通过同一页面 bridge 更新微信命名模板。

## 运行与写法

```sh
npm ci
npm run build:tsx-example
```

微信开发者工具导入 `examples/tsx/`，游客 AppID 可替换为自己的。完整的中文“点滴”计数器包含可调步长、派生组数、重置与收起重建，运行说明见 [示例项目 README](../examples/tsx/README.md)。构建脚本同时复制源码中的应用配置和 WXSS；单页示例修改源码后需重新构建；多页面与 watch 使用下方应用示例。

组合功能可运行 `npm run build:tsx-workbench`，导入 [项目工作台](../examples/tsx-workbench/README.md)。它覆盖表单编辑、派生筛选、keyed 重排、递归子任务、Context、原生组件/插槽、异步竞态与跨页会话；验收结果 包含双引擎原生渲染核对与输入限制。

入口 [index.tsx](../examples/tsx/src/index.tsx) 默认导出页面，子组件 [Counter.tsx](../examples/tsx/src/Counter.tsx) 是普通函数：

```tsx
import { createSignal, Show } from 'solid-js';
import Counter from './Counter.js';

export default function Home() {
  const [visible, setVisible] = createSignal(true);
  const [step, setStep] = createSignal(1);
  return <view>
    <button onTap={() => setStep(n => n + 1)}>Change step</button>
    <button onTap={() => setVisible(v => !v)}>Toggle</button>
    <Show when={visible()} fallback={<text>Hidden</text>}>
      <Counter step={step()} />
    </Show>
  </view>;
}
```

组件只在挂载时执行；展示表达式持续订阅。不要在组件顶层解构响应式 `props`，在 JSX、accessor 或 memo 中读 `props.step`。函数组件共享页面宿主，但分别保留 Solid owner 和清理作用域；`Show` 删除分支时释放订阅、事件和该分支注册的页面 hooks，重建时初始化新的本地状态。Context 与多 children/Fragment 已有回归。不要把函数组件当成原生 `Component`：它没有独立 properties、样式隔离或 attached/detached。

页面与原生组件 hooks（`onLoad`/`onReady`/`onShow`/`onHide`/`onUnload`、`onPullDownRefresh`/`onReachBottom`/`onPageScroll`/`onShareAppMessage`/`onShareTimeline`/`onAddToFavorites`/`onResize`/`onTabItemTap`/`onSaveExitState`/`onRouteDone`、以及组件专用的 `onAttached`/`onDetached`/`onMove`/`onError`）从 `solid-mini` 导入，在组件执行时同步注册；动态挂载组件不会补发已发生的 `onShow`。其中 `onPageScroll`、`onShareAppMessage`、`onShareTimeline` 默认不挂载，需通过页面配置的 `listenPageScroll` / `canShareToOthers` / `canShareToTimeline` 按需开启；返回值类钩子取首个注册回调的返回值，未注册时回退微信默认值。Solid 2 资源清理可用 `onSettled(() => () => dispose())`，示例包含这一写法。

类型配置使用 `jsx: "preserve"` 和 `jsxImportSource: "solid-mini"`，见 [tsconfig.tsx.json](../tsconfig.tsx.json)。`solid-mini/jsx-runtime` 只提供 JSX 类型；不能让 TypeScript 的自动 JSX 转换先生成 `jsx/jsxs` 调用。

## 列表与身份

运行 `npm run build:tsx-tasks` 后，导入 `examples/tsx-tasks/`。示例包含输入、增删、完成统计、倒序和收起重建；[操作步骤](../examples/tsx-tasks/README.md) 可用于真实输入验收。

```tsx
import { For } from 'solid-js';
import { createList } from 'solid-mini';

export default function Home() {
  const tasks = createList([{ id: 'a', title: 'Read' }],
    { key: 'id' });
  return <For each={tasks.rows()} fallback={<text>Empty</text>}>
    {(task, index) => <text data-index={index()}>{task.title}</text>}
  </For>;
}
```

这里使用上游 Solid 2 的 `For`，没有自制同名组件。默认按对象身份保留子组件，回调接收行对象和 index accessor；`createList` 在同 key 的 `replace` 中保留行 store，因此倒序或更新不重建本地状态。普通不可变数组若替换了对象，应写 `keyed={task => task.id}`，回调中的行改为 accessor：`(task, index) => <Task task={task()} index={index()} />`。`keyed={false}` 按位置保留，回调接收行 accessor 和数字 index。此处是锁定的 Solid 2 RC 语义，不套用 Solid 1 的组件签名；身份 key 应保持唯一。

把整行交给一个原生组件的列表有专用的快路径：`<For each={rows} keyed={row => row.id}>{row => <coupon-card info={row()} />}</For>`。`For` 只写 `each` 和取单个字段的 `keyed`，行体是只有一个属性且值为 `row()` 的原生自闭合标签时，编译结果是 `wx:key="id"` 加 `info="{{item}}"`，行数据就是原对象，不带内部包装，也不为每行创建 Solid owner。运行时每次变化读一遍列表，只发送内容变了的行（保留行原位时按下标，否则整表）。行必须是带文字或数字 key 的普通对象且 key 唯一，否则报告错误并保留上次有效列表。多一个属性、加事件或换成逻辑组件都会回到下面的通用路径。

只显示一列文本的列表同样收成一条数组：`<For each={rows}>{row => <text class="n">{row.amount}</text>}</For>`。`For` 没有 `fallback`，`keyed` 缺省或为 `true`，`text` 上只有静态属性时，编译结果是 `wx:for` 加 `{{item}}`，不为每行创建 Solid owner。改一个值按下标发送；这一列全部变化则一次发送整段数组。带事件、`fallback`、`keyed` 函数或行内状态的列表仍走通用 `For`。

数组结果映射为原生 `wx:for`，renderer 给保留的结果分配稳定内部 key。业务用 `createList` 管理行时，renderer 已知每个绑定的确切路径，直接把变化叶字段交给共享 bridge，不再把序列化行 node 接入第二层列表通道。纯尾部追加（宿主已确认的行及其 node 原位不变）只按索引发新行；重排、删除、行 node 替换或祖先重发仍回退整个 items，提交失败后先整表重发；嵌套路径随父行移动。prepare 先排除被祖先覆盖的路径，再对实际提交值做严格快照，首屏只快照完整根一次；失败路径保留到下一次更新重试。删除释放事件、订阅与 hooks；`Show` 重建重置行本地状态，页面持有的数据保留。

## 构建接口

```js
import { buildPage } from 'solid-mini/compiler';

await buildPage({
  entry: './src/index.tsx',
  outdir: './miniprogram/pages/index',
  minify: false,
  development: false,
});
```

产物为 `index.js`、`index.js.map`、`index.wxml`、`index.json`、`vendor/solid-mini.js`，以及 `index.recursive/index.js`、`index.recursive/index.json`、`index.recursive/index.wxml`。递归helper目录必须随入口一起部署；当前逐入口复制模板定义，helper JS尚未随minify压缩。导入的 TSX 模块共同生成 WXML；一页内 `solid-js`、`solid-mini` 与 renderer 引用同一 vendor。构建显式选择上游 browser/client 条件，避免 Node 默认的 server 入口；这里的 browser 条件不引入 DOM。vendor 的 signals 与 bridge 去重，并在宿主没有 `queueMicrotask` 或 `performance` 时提供回退。development/observe 构建会调用 `performance.now`。

这是单页入口，多页应使用 `buildApp`，不能分别调用 `buildPage` 后声称 runtime 已去重。`esbuild` 与 `typescript-compiler` 是包的 dependencies，编译器从 `src` 打包运行时；包仍为 private，尚未发布。`buildApp` 已支持 `app.subPackages` 分包；HMR 不做，当前也没有业务公共 chunk。`index.js.map` 已合成转换链并保留原始 TSX sourcesContent，生成表达式与业务方法均有原行号回归；编译错误通过 esbuild location 指向原 TSX 行/列。

## 递归组件的原生边界

普通逻辑函数组件保留Solid的owner和状态。当前renderer遇到实际命名模板重入时，会在传输层使用生成的内部原生组件，避免默认exparser漏显；相邻数组组继续展平。重排后叶更新、事件经原生绑定和多层relay、隐藏重建与完整卸载已通过双引擎及两种默认引擎对照。这是具体用例验收，不是任意递归深度证明。

内部组件即使使用virtualHost/shared，仍有原生作用域：节点id可能带组件前缀，页面侧查询需使用深层选择器，例如`#tree >>> .leaf`。递归路径的slot转发、复杂样式选择器和原生查询等价性没有另做验收；2026-11-26 起不再等待这项验证，现有作用域就是当前边界。

后补默认exparser/glass-easel各8步的具体深层递归审计通过：b/c额外16/8层包装，对应17/9个实际传输边界，仍保留状态、原生合成事件、重排叶更新与卸载。不外推任意深度。这几步不证明 slot、样式或查询等价。

## 支持范围

| 项目 | 当前支持 |
| --- | --- |
| 原生标签 | 33 个内置微信标签（view、text、button、input、textarea、image、scroll-view、block、form、picker/picker-view/picker-view-column、swiper/swiper-item、navigator、switch、checkbox/checkbox-group、radio/radio-group、slider、progress、label、rich-text、canvas、video、web-view、cover-view/cover-image、movable-area/movable-view、page-container、root-portal）、组件内 slot 及 Fragment |
| 展示绑定 | 动态文本、JSON 属性、静态字符串；动态值严格快照校验 |
| 事件 | 34 个内置事件均支持 `on*`（`bind*`）与 `catch*`（阻止冒泡 `catch*`）：Tap、LongPress、Input/Change/Confirm/Focus/Blur、TouchStart/Move/End/Cancel、Scroll/ScrollToUpper/ScrollToLower、Submit/Reset、Cancel、Load/Error、Transition/AnimationFinish、Changing、Play/Pause/Ended/TimeUpdate、Message、Success/Fail/Complete、Enter/Leave/AfterEnter/AfterLeave；自定义组件支持 `on*`/`catch*`（含连字符事件如 `onItem-select`） |
| 逻辑组件 | 函数组件与成员表达式、getter props、spread、多 children、Fragment、Context、Show/For/Switch/Match/Repeat |
| Solid 2 异步与状态 | Loading/Errored/Reveal、lazy、async memo/iterable、action、optimistic、projection；使用上游引擎 |
| 列表 | 默认对象身份、显式 keyed 函数、位置模式；增删/重排/空态、嵌套路径与单行补丁 |
| 原生组件 | 显式 usingComponents、properties、behaviors/externalClasses/relations、useHostContext 安全宿主能力、跨原生组件 createGlobalContext/useGlobalContext、静态具名/默认 slot、完整原生生命周期、WXSS 隔离 |
| 应用构建 | 多页与组件声明、app/page/component JSON、WXSS、原生 App 入口、单份共享引擎 |
| 开发体验 | root 内内容 watch、编译失败保留产物、错误恢复、原始 TSX map、原文件行列诊断 |
| 事件生命周期 | 每次挂载分配新 ID（原生组件的固定根直接使用槽位名）；卸载后旧 ID 无效，handler 保留原生 MiniEvent 参数 |
| 提交 | 页面至多一个在途请求；同轮合并、背压保留最新树；失败等下次更新修复 |

属性使用微信小写/连字符形式，`class` 和 `style` 当前只提供字符串类型。JSX 类型只覆盖上述标签的基础属性，并非完整微信 typings。事件回调在事件触发时读取当前值，支持替换/移除回调；挂载期间 ID 稳定。原生 spread 支持有限、可推导的属性集合，运行时额外键会报错。`__sm_` 标识符与 `data-sm-*` dataset 为内部保留。

完整版本范围与示例见 [Solid 2 支持说明](solid2-compatibility.md)。SSR/hydration、DOM ref、Web renderer，以及直接手写原生 `wx:` / `bind*` / `catch*` / `capture-*` 指令不在支持范围（阻止冒泡请使用 JSX `catchTap` 等 `catch*` 事件属性）。不要导入 `@solidjs/web` 的 DOM 能力，也不要自行再打包一份响应式引擎。常见 XML 实体及数字字符实体可用；其他命名实体请写成 JavaScript 字符串表达式，编译器会明确拒绝。列投影与 `<VirtualFor>` 窗口化已接入 TSX；早期实验页的性能数字不能直接套用到 TSX 产物。

## 验证证据与下一步

`npm run check` 包括开发/默认条件回归、实际生成产物/应用/开发体验、原生文字、动态分组及递归边界 TSX 测试，以及 props/事件/标签/For/自定义组件和 Solid 2 能力的正负类型检查。VM 故意没有 DOM、原生 queueMicrotask 或 Node process；测试覆盖 props、Context、条件清理、旧 setter/旧事件、延迟/重复 callback、卸载和原生失败恢复。新增 Solid 2 组合契约覆盖异步边界、Reveal 顺序、乐观提交/回滚、流式数据与投影；运行时契约核对上游公开 API、子路径共享引擎、裁剪及 observe 构建。列表回归另覆盖同 key 替换、重排、嵌套路径、单行补丁、空态重建与 hooks 清理；应用回归覆盖原生组件隔离、共享引擎、watch 错误恢复、原始 source map、源路径别名和产物保护。工作台的 5 项组合契约覆盖表单、递归重排、异步竞态、背压及原生组件独立卸载。

首轮微信模拟器运行〔已清理〕 在同一 9573 端口完成 7 次原生 WXML dataset/节点/正尺寸核对，验证初始值、计数、props 与事件闭包、Show 移除/重建和旧事件失效；输入与实际/归档产物哈希核对通过，SDK exception 0，之后恢复原工程并验证构建身份。事件是用真实节点 dataset 显式调用 `__sm_event`，不算物理输入或原生事件绑定触发验收。该历史运行不含性能测量、设备验收或旧编译故障根因结论。

首轮验证脚本因误读未请求的 width/height 失败，失败归档〔已清理〕 保留；修正为 right-left/bottom-top 后连接原封签窗口，未重新编译或重开 TSX 工程。后补实体处理有 Node 编译回归；模拟器归档的输入哈希保留当时版本。

中文示例在 后续模拟器验证〔已清理〕 中通过 9 次原生核对，新增派生组数与重置断言；界面截图〔已清理〕 已检查，配置、WXSS 与截图均保留哈希。SDK exception 为 0，完成后恢复原工程并核对身份。与首轮相同，事件为显式派发，不代表物理点击验收。示例独立类型配置及开发/默认条件各 6 项 TSX 测试通过。

任务清单最终版本〔已清理〕 通过 14 次原生核对，覆盖统计、单行补丁、增删、倒序保留状态、旧事件失效、Show 重建和空态重新添加；SDK exception 0，完成后恢复原工程并核对身份。截图与产物已封签。首轮标签选择器错误的失败归档保留，修正 verifier 后先重连原封签工程通过；owner 隔离改动后再独立构建上述最终运行。

P1 列表保留现有行数据语义，传输已改为精确叶路径。后续工作台已有双引擎与安卓验收；安卓报告保留快速输入失败，排查已经结束。已有性能数字不能改写成 2.0.4 之后的新测量。

## 多页面、原生组件与 watch

运行 `npm run build:tsx-app`，在微信工具导入 [examples/tsx-app/](../examples/tsx-app/README.md)；`npm run dev:tsx-app` 开启本地内容 watch。此示例有两个页面、两个独立组件实例、父子属性/事件、具名/默认插槽、挂卸与隔离样式。

页面和原生组件源码都默认导出普通函数。原生边界由构建声明指定，业务不写 setup/defineComponent：

```tsx
import { onAttached, useHostContext } from 'solid-mini';

export default function Counter(props: { value: number }) {
  const host = useHostContext();
  onAttached(() => console.log('attached'));
  return <view>
    <slot name="heading" />
    <button onTap={() => host.triggerEvent?.('change', { value: props.value + 1 })}>
      {props.value}
    </button>
    <slot />
  </view>;
}
```

使用 `buildApp` 的最小配置（root 为源码项目绝对路径或当前目录）：

```js
import { buildApp } from 'solid-mini/compiler';

await buildApp({
  root: process.cwd(),
  outdir: 'miniprogram',
  app: { window: { navigationBarTitleText: 'Demo' } },
  pages: {
    'pages/home/index': {
      entry: 'src/home.tsx',
      listenPageScroll: true,
      canShareToOthers: true,
      canShareToTimeline: false,
      config: {
        usingComponents: { 'native-counter': '/components/counter/index' },
      },
    },
    'pages/about/index': { entry: 'src/about.tsx' },
  },
  components: {
    'components/counter/index': {
      entry: 'src/counter.tsx',
      properties: { value: Number },
      options: { multipleSlots: true, styleIsolation: 'isolated' },
      behaviors: ['wx://form-field'],
      externalClasses: ['custom-class'],
      relations: { '../group/index': { type: 'parent' } },
    },
  },
});
```

页面项中的 `listenPageScroll` / `canShareToOthers` / `canShareToTimeline`（默认均为 `false`）会编译到 `mountPage(...)` 的参数中而不会泄漏到页面 `.json`；组件项中的 `behaviors`（字符串数组）、`externalClasses`（字符串数组）与 `relations`（纯 JSON 对象）会在配置加载与构建阶段校验类型并透传至原生 `Component(...)`。业务代码建议通过 `useHostContext()` 访问绑定到宿主的安全原生方法（屏蔽 `setData` / `groupSetData`），跨原生组件共享响应式状态请使用 `createGlobalContext` / `useGlobalContext`。

页面中的 `<native-counter value={count()} onChange={...}>` 必须同时有 usingComponents 和显式 JSX 类型扩展，参见 [native.d.ts](../examples/tsx-app/src/native.d.ts)。`NativeAttributes<Props>` 提供基础属性和 MiniEvent handler 类型，业务可进一步收窄 detail。未知标签不会因通配而被接受。`slot="heading"` 和 `<slot name="heading" />` 当前为静态名称；原生 multipleSlots/styleIsolation 的约定见 [微信组件文档](https://developers.weixin.qq.com/miniprogram/dev/framework/custom-component/wxml-wxss.html)。

每个原生组件有独立 props、owner、bridge 和本地状态，导入的逻辑函数组件仍共享它的宿主。用户 onAttached 成功后提交组件首帧；onAttached 中的普通业务 signal 写入在随后 Solid settle 可见。抛错取消首帧，detached 清理订阅与 handler；不使用全局 flush。

根元素只用到原生属性和字面量初值的 signal 时，组件没有首帧：WXML 直接读属性绘制，例如 ``class={`coupon ${selected() ? 'selected' : ''} ${props.info.valid ? '' : 'invalid'}`}`` 会编译成 WXML 表达式，`selected` 的值作为宿主数据发送。可下沉的写法是字面量、模板字符串、三元、`!`、`===`/`!==`/`&&`/`||`/`+`/`-`/`*`、`props.a.b` 成员链，以及入口函数顶层 `const [x] = createSignal(字面量)` 的 `x()`（仅根元素所在模板）；其它表达式照常由 JS 计算并发送。这类组件在 JS 运行前就已显示，setup 或 onAttached 抛错时骨架仍可见；属性文字位只接受文字或文字数组（数组显示为拼接文字）。属性内容相等的重复更新不会触发依赖 props 的计算。子组件 triggerEvent 经过微信原生事件绑定到父 JSX handler。

buildApp 支持 appEntry、应用/入口 style 和 JSON config；只有一份 vendor，普通业务模块仍按入口打包。编译完所有入口后，按最终 CJS 中实际保留的 runtime 引用构建导出集合，包含 App 入口；按符号解析，避免同名局部变量污染。namespace 逃逸或动态索引无法静态确定时保留全量导出，flush 始终保留给宿主集成。直接 buildRuntime 默认全量；两个独立应用构建必须字节一致。路由、引用与输出范围被检查，真实路径统一后才判断注册。编译在临时目录完成，失败保留旧产物；所有权清单拒绝覆盖手改文件，仅删除自身旧产物，不承诺磁盘复制失败的多文件事务。

CLI 为 `node compiler/cli.mjs build|watch <config.mjs>`。也可调用 `watchApp(configOrResolver, { onBuild, onError, interval })`，返回句柄的 `close()` 等待当前构建结束。root 内按文件指纹（路径、mtime、大小）监听 TS/TSX、JS/MJS/CJS、JSON、WXSS，包括新增导入、rename-save 和配置 helper；配置每次在新 Worker 中加载，支持普通值及 properties 的 String/Number/Boolean/Array/Object 构造器。错误后继续监听并保留旧产物。改变 root/outdir 需重启；root 外依赖、node_modules、npm/plugin 原生组件路径、HMR 和任意配置函数不支持（多页构建支持 `app.subPackages` 分包）。watch 不自动运行类型检查或控制微信工具，类型检查另用 tsc。

原始 TSX map 保留 sourcesContent，测试同时核对 JSX 表达式与普通方法的原文件行号。编译诊断返回原文件/行/列和源码行；不把 TypeScript 语义检查混同于转译。

组件/应用最新 完整封签运行〔已清理〕 十项全部通过，覆盖两实例、属性、原生 triggerEvent、插槽、样式、挂卸、返航与状态保留，exception 0，恢复原工程身份。旧流程只看到目标路由就继续，未等待 handler 返回的原生导航 Promise，可能在前进动画结束前触发返回；verifier 现在返回并等待 __sm_event 的 Promise，再核对路由和节点。此次前进 RPC 1159 ms、返回 16 ms，路由均首轮匹配；没有加长等待或改应用。历史 九项后失败〔已清理〕 与 独立恢复〔已清理〕 保持原样，不改作成功。事件仍显式派发，不等于物理点击。

## 当前性能与体积

最新源码的基准文章已通过原生文字与58元素几何验收。这不改变普通JSX空白规则，也不承诺PNG逐像素相同。

2026-10-18当前源码保留标量短路、空值/错误恢复和复杂子树回退；相邻动态组共享平坦原生投影，跨命名模板重入则由内部原生组件承接，限制见上文。最新四组数据与完整计时/体积约定统一见正式报告，诊断与未采用候选见当前调查。公开检查开发/默认各105项、兼容回归各444项通过；具体原生验收与任意递归深度、slot/样式、物理输入和设备验收分开。基准静态文章转换已修复边界空格，innerText及58元素几何相同，未声明像素一致。下面是10月14日原始输入与原始边界，不能作为当前源码已复测的证明。

受控交错对照 使用前后封存产物、相同 WXML、业务夹具与依赖、同一当前 worker；六对进程交替先后，每侧 96 个正式新 VM、每 VM 30 次更新。1000 行 TSX 首帧中位数 **33.708 → 21.917 ms（约减少 35%）**，p10–p90 从 28.043–39.803 变为 20.091–27.747 ms。旧代码此次也未重现 95.217 ms，因此不能把旧单次高波动数据作加速基准。计时含模块求值、初始化、编码与同步 mock callback，不含微信绘制。

实现移除 renderer 中重复的行投影、revision 订阅和第二层列表快照/确认；已知绑定路径直接进入 bridge。prepare 在快照前排除祖先覆盖的叶路径，首屏只提交完整根一次；单行变化只提交动态属性和文本叶字段。共享 bridge 的在途上限、失败待后续更新重试、重复/迟到回调与卸载保护不变，列表身份、重排、Context 和生命周期回归均通过。

当前 Node 三方运行 1000 行 native / 公开绑定 / TSX 首帧为 0.238 / 11.895 / 27.588 ms；这是另一轮分组样本，与上面的交错对照不混算。微信模拟器 同工具/基础库交错采样，一轮预热、三轮正式，共 24 次挂载/72 次更新，校验全部真实行节点与补丁重放，exception 0，恢复原工程身份：

| 1000 行 | 安装到 callback ms | 初次 JSON B / 次数 | 单行 callback ms / JSON B |
| --- | ---: | ---: | ---: |
| 原生路径 | 52 | 22790 / 1 | 9 / 25 |
| 公开列表绑定 | 48 | 22790 / 1 | 10 / 25 |
| TSX | 117 | 91628 / 1 | 24 / 73 |

上一轮 TSX 为 124 ms 首次 callback、26 ms / 104 B 单行更新；当前叶补丁字节减少约 30%，这两轮小幅 callback 变化不能排除环境波动。更早首屏重复整表问题的 204 ms / 183210 B / 2 次 仍保留；当前首屏为一次完整根快照。首帧模板元数据尚未扁平化，TSX 仍比手写原生数据更大。WXML 见证含 RPC 查询等待；暖页面安装不覆盖完整应用冷加载、真机或设备内存。

两页一组件生产示例总计 **64257 B**（排除 map），共享 runtime **121649 → 54667 B（约减少 55%）**，gzip 20343 B。按最终入口实际使用集合裁剪，未知 namespace 使用回退全量，不靠删除公开能力压体积。分项见 tsx.json〔已清理〕，两次独立应用构建字节一致；gzip 只是参考，不是微信上传包。当前四项处理与旧编译问题边界见 汇总。
