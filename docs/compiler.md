# 编译器与构建

`solid-mini/compiler` 将 TSX 页面和原生组件编译为微信原生 WXML、JSON 与 CJS 脚本，通过 `esbuild` 打包并在应用级构建中裁剪出单份共享运行时 `vendor/solid-mini.js`。

## 1. CLI 用法

业务项目通过 `solid-mini` 命令调用（仓库内部开发可直接运行 `node compiler/cli.mjs`）：

```sh
npx solid-mini build [config.mjs]
npx solid-mini watch [config.mjs]
```

`config.mjs` 默认为当前目录下的 `solid-mini.config.mjs`。

- `build`：加载配置并执行一次完整构建，完成后输出入口数与输出目录。
- `watch`：首次构建后持续监听源码与配置变更，收到 `SIGINT` 或 `SIGTERM` 时关闭 watcher 并退出进程（退出码 `0`）。

## 2. 配置文件 `solid-mini.config.mjs`

配置文件通过独立 `Worker` 线程加载（`compiler/config-worker.mjs`），因此 `watch` 模式下修改配置及其依赖的辅助模块会自动重新加载。配置只接受普通 JSON 值与原生属性构造函数（`String`、`Number`、`Boolean`、`Array`、`Object`），拒绝 `__proto__`、`prototype`、`constructor` 键和循环引用。

### 完整配置结构

```js
export default {
  root: '.',                  // 可选，默认配置文件所在目录
  outdir: 'miniprogram',      // 可选，默认 'miniprogram'（不能包含 root）
  appEntry: 'src/app.ts',     // 可选，不填时自动生成 'App({});'
  style: 'src/app.wxss',      // 可选，复制到 <outdir>/app.wxss
  minify: false,              // 可选，是否压缩 JS（默认 false）
  development: false,         // 可选，启用 Solid development 条件与组件源码位置诊断
  observe: false,             // 可选，启用 Solid observe 条件与交互归因（与 development 互斥）

  app: {
    // 直接输出为 <outdir>/app.json 的字段
    pages: ['pages/home/index', 'pages/about/index'], // 可选，省略时按 pages 对象键顺序生成
    subPackages: [            // 可选（也兼容小写的 subpackages，输出统一规范为 subPackages）
      { root: 'pkgA', pages: ['detail/index'] },
    ],
    usingComponents: {},      // 可选，全局原生组件映射（仅支持项目内相对路径或 '/' 开头路径）
    window: {
      navigationBarTitleText: '示例应用',
    },
  },

  pages: {
    'pages/home/index': {
      entry: 'src/home.tsx',           // 必填，必须为 .tsx 文件
      style: 'src/home.wxss',          // 可选，复制到对应路由的 .wxss
      listenPageScroll: false,         // 可选，布尔值，开启 Page.onPageScroll
      canShareToOthers: false,         // 可选，布尔值，开启 Page.onShareAppMessage
      canShareToTimeline: false,       // 可选，布尔值，开启 Page.onShareTimeline
      config: {                        // 可选，输出到 <route>.json（上述三个开关若写在这里也会被提取）
        navigationBarTitleText: '首页',
        usingComponents: {
          'native-counter': '/components/counter/index',
        },
      },
    },
  },

  components: {
    'components/counter/index': {
      entry: 'src/counter.tsx',        // 必填，必须为 .tsx 文件
      style: 'src/counter.wxss',       // 可选
      properties: {                    // 可选，微信 Component.properties
        value: Number,
        settings: { type: Object, value: { step: 1 } },
      },
      options: {                       // 可选，微信 Component.options
        multipleSlots: true,
        styleIsolation: 'isolated',
      },
      behaviors: [],                   // 可选，string[]
      externalClasses: [],             // 可选，string[]
      relations: {},                   // 可选，纯 JSON 对象字典
      config: {                        // 可选，合并输出到 <route>.json（自动加 component: true）
        usingComponents: {},
      },
    },
  },
};
```

### 路由与配置校验规则

1. 至少声明一个 `pages` 入口；`pages` 与 `components` 的路由不能重名。
2. 所有路由必须匹配 `/^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)+$/`（至少两段），且不能以 `vendor/` 开头。
3. 使用 `subPackages` 时，每个子包的 `root` 与 `pages` 拼接后的完整路由必须都声明在顶层 `pages` 中；主包 `app.pages` 与所有子包 `pages` 的并集必须不重不漏覆盖全部声明的页面。
4. `usingComponents` 仅支持项目内路径（以 `/` 或 `.` 开头），且解析后的路由必须已在 `components` 中声明；组件标签名必须匹配 `/^[a-z][a-z0-9]*-[a-z0-9-]+$/`，禁止使用保留标签名 `sm-internal-node`。

## 3. 共享运行时与自动裁剪

`buildApp`（以及独立调用的 `buildPage`）会将以下模块导入全部外部化，重定向到单份 `vendor/solid-mini.js`：

- `solid-js`、`solid-js/attribution`、`solid-js/refresh`
- `@solidjs/signals`、`@solidjs/signals/attribution`
- `solid-mini`、`solid-mini/renderer`

重定向外部模块使所有页面、组件和 `app.js` 共享同一个响应式调度器与全局上下文注册表；构建器同时禁止导入 `solid-js/internal`，遇到该导入直接报错。

打包完所有业务入口后，`compiler/runtime-usage.mjs` 使用 `typescript-compiler` 扫描生成的 CJS AST：

- 收集每个入口实际从 `vendor/solid-mini.js` 读取的导出名并求并集（始终保留 `flush`），仅将这些符号打包进 `vendor/solid-mini.js`。
- 如果任一入口以动态方式访问或向外传递整个运行时命名空间对象，则自动回退为保留 `compiler/runtime-entry.ts` 的全量导出。

`buildRuntime` 还会注入顶部 banner，为缺少全局 `queueMicrotask` 或 `performance.now` 的小程序基础库或测试 VM 提供兜底实现（分别回退到 `Promise.resolve().then` 和 `Date.now`）。

## 4. `development` 与 `observe` 条件

`runtimeConditions({ development, observe })` 决定打包条件（两者互斥，不能同时为 `true`）：

| 模式 | esbuild `conditions` | 额外行为 |
| --- | --- | --- |
| 默认（生产） | `['browser']` | 开启语法压缩，`__SM_OBSERVE__ = false` |
| `development: true` | `['browser', 'development']` | 开启开发态警告、`__SM_OBSERVE__ = true`，并向逻辑组件 `createComponent` 注入 `filename:line:col` 诊断信息 |
| `observe: true` | `['browser', 'observe']` | 启用 Solid `OBSERVE` 归因追踪，`__SM_OBSERVE__ = true`，事件派发包裹在 `OBSERVE.attribution.withInteraction` 中，并注入组件诊断位置 |

## 5. 隔离构建、所有权清单与 Watch

### 隔离构建与 `.solid-mini-build.json`

`buildApp` 先在 `<outdir>` 同级的临时目录 `.solid-mini-build-*` 中完成所有页面、组件、runtime 和配置文件编译：

- 编译出错时，构建器清理临时目录，上一次成功构建的 `<outdir>` 保持不变。
- 写入前比对 `<outdir>/.solid-mini-build.json` 中记录的 SHA-256 哈希；若目标文件与记录不一致（说明经过人工修改），构建器中止写入并报错，避免覆盖手改内容。
- 写入时删除上次清单中存在但本次不再生成的旧产物，并更新 `.solid-mini-build.json`。

### `watchApp`

- 同时使用 `fs.watch(root, { recursive: true })` 和定时元数据轮询（默认 `interval: 250` ms，最小 `25` ms）计算 `.ts`/`.tsx`/`.js`/`.mjs`/`.cjs`/`.json`/`.wxss` 文件的路径、`mtimeMs` 与 `size` 指纹。
- 自动忽略 `outdir`、`node_modules`、`.git`、`.agents` 和 `.solid-mini-build-*`。
- 不支持在 watch 期间热切换 `root` 或 `outdir`（修改后需重启 watch）。

## 6. 编译期降级优化

编译器按 JSX 结构选择更轻量的 WXML 输出路径，只在无法静态降级时回退到通用动态模板。

### 6.1 静态 `<Show>` 降级为原生 `wx:if` / `wx:else`

当 `when` 分支和可选 `fallback` 仅由静态原生标签与静态字符串属性构成时，编译器只生成单个布尔值槽位 `vN` 和原生 `<block wx:if>` / `<block wx:else>` 块。

### 6.2 纯文本 `<For>` 降级为 `scalarLists` 单列数组

形如 `<For each={rows}>{row => <text class="...">{expr}</text>}</For>`（可选 `keyed={true}`）的列表，直接映射为单个文本数组绑定 `<text wx:for="{{vN}}">{{item}}</text>`，不创建行级 Solid owner。

### 6.3 固定原生行 `<For>` 降级为 SoA 列投影（`projectColumns`）

满足以下条件时，编译器将每列拆为平行数组 `vN`、`vN+1`...，事件通过模板级委托配合 `data-sm-idx="{{index}}"` 派发：

- 不带 `keyed` / `fallback`；
- 行体为固定原生标签树；
- 所有动态表达式只依赖行参数，且为纯表达式（无副作用、无嵌套 JSX 或函数）。

若 `each` 为 `list.rows()`（来自 `createList`），运行时利用增量变更游标仅提交变动单元格路径 `vK[index]`。若投影了 `row.id`，编译器自动以 `wx:key="*this"` 作为主键列；否则使用 `wx:key="index"`。

### 6.4 无状态 Keyed 原生组件 `<For>` 降级为 `keyedRows`

形如 `<For each={rows()} keyed={row => row.id}>{row => <my-card info={row()} />}</For>`（自闭合标签且仅有一个属性接收 `row()`）的列表，编译为 `<block wx:for="{{vN}}" wx:key="id"><my-card info="{{item}}"/></block>`。运行时按 key 复用未变化行的快照。

### 6.5 `<VirtualFor>` 降级为原生 `scroll-view` 窗口

编译为固定高度的 `<scroll-view scroll-y="true">`、`padding-top`/`padding-bottom` 占位与 `bindVirtualWindow`，只向视图层发送可见窗口及 `overscan` 范围内的行元组。

### 6.6 原生组件固定根（`nativeRoot` 与 `eager`）

当原生组件默认导出函数末尾只有单个顶层 JSX 返回且不含属性展开时，编译器将根模板直接内联到组件 WXML 根部。对 `props.xxx` 路径与顶层字面量初始化的 `createSignal(literal)`，简单表达式（字面量、模板字符串、三元、`!`、`===`/`!==`/`&&`/`||`/`+`/`-`/`*`）直接下沉给 WXML 求值。

如果组件根部没有其他动态绑定和动态子节点，编译器会标记 `eager: true`，首帧直接由微信 WXML 绘制，无需等待 JS `setData`。

### 6.7 按需递归边界（`<name>.recursive/`）

仅当生成的 WXML 含有动态 `<template is="{{...">` 或缺少固定入口模板时，编译器才输出 `<name>.recursive/`（内部注册 `sm-internal-node` 虚拟宿主组件，`virtualHost: true, styleIsolation: 'shared'`）以及通用 `sm_text`、`sm_list`、`sm_recursive` 模板，用来绕过微信 WXML `<template>` 不能自递归的限制，并通过 `bindsmrelay` 转发事件。

## 7. 编译期保留字与报错

以下写法会在编译阶段抛出 `CompileError`（带 `file:line:column` 位置信息）：

- 使用以 `__sm_` 开头的标识符。

- 页面或原生组件入口缺少默认导出的函数组件。

- 在原生标签上使用未支持的标签名（或在非组件中使用 `<slot>`）、非小写连字符属性名、`ref`/`key`/`children`/未注册的 `on*` 事件，或 `wx:`/`bind*`/`catch*`/`capture-*`/`data-sm-*`。

- 原生事件属性未传表达式，或同一标签对同一事件名重复绑定（包括展开中混用 `on*` 与 `catch*`）。

- 原生标签展开使用了 `any`、`unknown`、索引签名或调用签名类型。

- `VirtualFor` 缺少 `each`/`itemHeight`/`height`，参数不是数字字面量，或行体包含组件、事件、展开或非纯表达式。

- JSX 文本或字面量属性中直接出现 `{{`，或使用了除 `&amp;`、`&lt;`、`&gt;`、`&quot;`、`&apos;`、`&nbsp;` 及合法数字实体之外的 HTML 命名实体。
