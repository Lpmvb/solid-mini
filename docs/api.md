# API 参考

本文按 `package.json` 的四个导出入口整理全部公开 API、类型与行为约束。

## 1. `solid-mini`

源码入口：`src/index.ts`。

### 1.1 响应式与 Solid 2 核心转出

直接转出 `@solidjs/signals@2.0.5` 与 `solid-js@2.0.5` 的全部公开 API（除下列经适配覆盖的导出外），常用项包括：

- 状态与计算：`createSignal`、`createMemo`、`createEffect`、`createStore`、`createOptimistic`、`createProjection`、`reconcile`、`action`
- 作用域与调度：`createRoot`、`getOwner`、`runWithOwner`、`onCleanup`、`onSettled`、`untrack`、`flush`、`createReaction`、`mapArray`
- 控制流与上下文：`Show`、`For`、`Switch`、`Match`、`Index`、`createContext`、`useContext`、`createComponent`、`merge`、`lazy`、`flatten`
- 类型：`Accessor`、`Setter`、`Signal`、`SolidComponentProps`（上游 `solid-js` 的 `ComponentProps`）

### 1.2 Solid 2 边界适配（`src/solid.ts`）

针对 WXML 不透明模板记录做了读取适配，签名与上游 Solid 2 一致：

- `Loading` / `createLoadingBoundary(read, fallback, options?)`
- `Errored` / `createErrorBoundary(read, fallback)`
- `Reveal` / `createRevealOrder(read, options?)`

### 1.3 页面与组件宿主（`src/runtime.ts`）

> TSX 模式下由编译器自动调用 `mountPage` / `mountComponent`，业务代码通常不需要直接调用 `definePage` / `defineComponent`。

- `definePage(setup: (query: Query) => Bindings | void, config?: PageConfig): void`
  - 注册原生微信 `Page`。`config` 支持 `listenPageScroll?: boolean`、`canShareToOthers?: boolean`、`canShareToTimeline?: boolean`（默认均为 `false`）。
- `defineComponent<P>(options: ComponentOptions<P>): void`
  - 注册原生微信 `Component`。`options` 支持 `properties`、`options`、`behaviors`、`externalClasses`、`relations`、`data`、`onError`、`setup`。

### 1.4 生命周期 Hooks 与宿主访问（`src/runtime.ts`）

全部必须在页面/组件 `setup` 或其同步子 owner 内调用，否则抛错：

- **仅页面**：
  - `onLoad(fn: (query: Query) => unknown): void`
  - `onUnload(fn: () => unknown): void`
  - `onPullDownRefresh(fn: () => unknown): void`
  - `onReachBottom(fn: () => unknown): void`
  - `onPageScroll(fn: (option: PageScrollOption) => unknown): void`
  - `onShareAppMessage(fn: (option: ShareAppMessageOption) => ShareAppMessageContent | void): void`
  - `onShareTimeline(fn: () => ShareTimelineContent | void): void`
  - `onAddToFavorites(fn: (option: AddToFavoritesOption) => AddToFavoritesContent | void): void`
  - `onTabItemTap(fn: (option: TabItemTapOption) => unknown): void`
  - `onSaveExitState(fn: () => SaveExitStateResult | void): void`
- **页面与原生组件通用**：
  - `onReady(fn: () => unknown): void`
  - `onShow(fn: () => unknown): void`
  - `onHide(fn: () => unknown): void`
  - `onResize(fn: (option: ResizeOption) => unknown): void`
  - `onRouteDone(fn: () => unknown): void`
- **仅原生组件**：
  - `onAttached(fn: () => unknown): void`
  - `onDetached(fn: () => unknown): void`
  - `onMove(fn: () => unknown): void`（对应微信 `lifetimes.moved`）
  - `onError(fn: (error: unknown) => unknown): void`（对应微信 `lifetimes.error`）
- **宿主访问**：
  - `useHostContext(): HostContext` — 返回冻结的安全宿主方法集合（不含 `setData`/`groupSetData`，销毁后调用返回 `undefined`）。
  - `useInstance(): MiniInstance` — 返回当前原始微信页面/组件实例。

### 1.5 全局响应式 Context（`src/global-context.ts`）

- `createGlobalContext<T>(defaultValue: T, key?: string): GlobalContext<T>`
  - 创建由 Solid signal 驱动的全局 Context。传入非空字符串 `key` 时会在共享运行时注册表内去重，使多个独立打包入口共享同一 store。
- `useGlobalContext<T>(context: GlobalContext<T>): Accessor<T>`
  - 消费全局 Context，返回细粒度 `Accessor<T>`。
- `useGlobalContext<T>(context: GlobalContext<T>, source: T | Accessor<T>): Accessor<T>`
  - 在当前响应式 owner 内注册为该 Context 的活跃 Provider；`source` 可为静态值或 `Accessor<T>`，owner 清理时自动恢复为 `defaultValue`。

### 1.6 列表状态（`src/list.ts`）

- `createList<T extends object, K extends keyof T & string>(initial: readonly T[], options: ListOptions<T, K>): ListState<T, K>`
  - `options`: `{ key: K }`

`ListState<T, K>` 方法：

| 方法 | 签名 | 说明 |
| --- | --- | --- |
| `rows` | `() => readonly ReadonlyRow<T>[]` | 追踪结构变化；按索引读取行时返回惰性按字段建 signal 的代理 |
| `update` | `(key, patch \| (row => patch)) => boolean` | 按主键更新单行，不存在时返回 `false`；禁止修改主键值 |
| `updateAll` | `(row, index) => patch \| void` | 单次遍历更新多行；返回 `undefined`/`null` 跳过该行 |
| `batchUpdate` | 同 `updateAll` | `updateAll` 的别名 |
| `append` | `(...rows: T[]) => void` | 尾部追加新行（校验唯一主键） |
| `remove` | `(key) => boolean` | 按主键删除行，不存在时返回 `false` |
| `replace` | `(rows: readonly T[]) => void` | 全量替换并按主键复用已有行记录 |
| `peekRows` | `() => readonly ReadonlyRow<T>[]` | 无订阅读取镜像行视图（包含尚未 flush 的写入） |
| `committedRows` | `() => readonly ReadonlyRow<T>[]` | 读取已提交行视图（追踪结构变更，在 tracked 读取时会先排空待提交队列） |
| `subscribeChanges` | `() => () => number[] \| null` | 创建调用方私有变更游标：`null` 表示发生结构变更，否则返回自上次读取以来变更的行下标列表；返回的读取函数附带 `.dispose()` 并在当前 owner 销毁时自动清理 |
| `takeChanges` | `() => number[] \| null` | 与 `subscribeChanges` 相同契约，按当前 `getOwner()` 复用游标 |

### 1.7 虚拟窗口（`src/window.ts`）

- `VirtualFor<T extends object>(props: VirtualForProps<T>): SolidElement`
  - 编译期组件，`props`: `{ each, itemHeight, height, overscan?, children: (row: T) => SolidElement }`。直接运行时调用会抛错。
- `visibleRange(total: number, scrollTop: number, itemHeight: number, viewport: number, overscan = 3): WindowRange`
  - 纯计算函数，返回 `{ start, end, padTop, padBottom }`。
- `bindVirtualWindow<T extends object>(readItems, readChanges, scroll, options, project): VirtualWindow<T>`
  - 根据滚动位置与行变更游标投影可见窗口，返回 `{ rows, padTop, padBottom }` 三个 `Accessor`。

### 1.8 类型工具

- `ComponentProps<T>`：同时支持微信内置标签名（`keyof JSX.IntrinsicElements`）、Solid 逻辑组件（`ValidComponent`）与原生 `properties` 声明对象（`Record<string, PropertyDeclaration>`）。
- 事件与配置类型：`MiniEvent<D>`、`Query`、`Methods`、`Bindings`、`HostContext`、`MiniInstance`、`RuntimeOptions`、`PageConfig`、`PageOptions`、`ComponentRelation`、`PropertyDeclaration`、`ComponentOptions`、`PageScrollOption`、`ShareAppMessageOption`、`ShareAppMessageContent`、`ShareTimelineContent`、`AddToFavoritesOption`、`AddToFavoritesContent`、`ResizeOption`、`TabItemTapOption`、`SaveExitStateResult`、`GlobalContext<T>`、`ListKey`、`ListOptions`、`ListState`、`WindowRange`、`VirtualWindow`、`VirtualForProps`。

---

## 2. `solid-mini/jsx-runtime`

源码入口：`src/jsx-runtime.ts`（纯类型模块，不产出运行时 JSX 工厂）。

- `JSX.Element`：等同 `solid-js` 的 `Element`。
- `JSX.Attributes`：微信标签通用属性（`id`、`class`、`style`、`slot`、`hidden`、`data-*` 与通用 `on*`/`catch*` 事件）。
- `JSX.IntrinsicElements`：32 个内置微信组件 + `block` + `slot` 的基础属性与事件类型。
- `NativeAttributes<Props = {}>`：用于通过 `declare module 'solid-mini/jsx-runtime'` 扩展已注册的原生自定义组件标签类型。

---

## 3. `solid-mini/renderer`

源码入口：`src/renderer.ts`（供编译器生成代码调用的底层渲染接口）。

- `mountPage(component: (props: { query: Query }) => unknown, options?: PageOptions): void`
- `mountComponent<P>(component: (props: ComponentProps<P>) => unknown, options?: Omit<ComponentOptions<P>, 'setup'>, staticRoot?: string, native?: NativeRoot): void`
- `template(name, bindings, events, children, nativeText?, nativeLists?, nativeAttrs?, state?, keyedRows?, scalarLists?, tupleLists?, tupleEvents?): Template | Read<Template>`
- `nativeProps(read, keys): Read<Record<string, unknown>>`
- `projectColumns(previous, dirty, rows, project, width?, textMask?)`
- `projectIndexed(previous, dirty, rows, project)`
- `listRows(source)`、`listChanges(source)`
- `bindVirtualWindow`、`visibleRange`
- 类型：`Template`、`NativeRoot`、`PageOptions`

---

## 4. `solid-mini/compiler`

源码入口：`compiler/index.mjs`（以及 `compiler/app.mjs`、`compiler/config.mjs`）。

- `compileModule(source, options?)`
  - 将单个 `.tsx` 模块源码转换为 ESM 代码与 WXML `<template>` 片段。
  - 返回 `{ code, templates, map, wxml, nativeRoot, nativeState, eager, entryTemplate, typeInputs }`。
- `buildPage(options)`
  - 编译并打包单个页面（`kind: 'page'`）或组件（`kind: 'component'`），生成 `<name>.js`、`<name>.js.map`、`<name>.wxml`、`<name>.json`、按需 `<name>.recursive/` 以及（未传入共享 `runtime` 时）`vendor/solid-mini.js`。
  - 返回 `{ javascript, wxml, runtime, modules, inputs, runtimeInputs }`。
- `buildComponent(options)`
  - 等价于 `buildPage({ ...options, kind: 'component' })`。
- `buildRuntime({ outfile, minify?, development?, observe?, exports? })`
  - 生成 CJS 格式的共享运行时 `vendor/solid-mini.js`，返回 `{ file, inputs }`。
- `buildApp(config)`
  - 校验配置并在临时目录并行构建全部页面、原生组件、`app.js`、裁剪后的共享 `vendor/solid-mini.js`、`app.json` 与样式文件，通过 `.solid-mini-build.json` 校验后原子落盘。
  - 返回 `{ outdir, entries, runtime, runtimeInputs, inputs, files }`。
- `watchApp(configuration, { interval?, onBuild?, onError? }?)`
  - `configuration` 可为静态配置对象或每次重建调用的异步加载函数（如 `() => loadConfig(file)`）。
  - 返回 `{ close(): Promise<void> }`。
- 辅助导出：`CompileError`、`runtimeConditions`、`runtimeModules`、`blockedRuntimeModules`、`blockedRuntimeError`。
