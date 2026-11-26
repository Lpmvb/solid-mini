# Solid Mini 第一阶段调研

核验日期：2026-10-13。第一阶段采用 **Solid 2 响应式 + 原生 WXML/WXSS**；TSX 编译列入第二阶段。

当前仓库钉 `solid-js` / `@solidjs/signals@2.0.4`（2026-11-26）。下文是当时对 RC.14 的调查，不是 2.0.4 的行为说明。

## 版本与来源

- 固定 `@solidjs/signals@2.0.0-rc.14`。官方发布页列为预发布版本；npm 元数据 `gitHead` 为 `8d23a5a13b23f8bfd5f01ceca5d2a73305d11fd7`。它是 Solid 2 的 RC 响应式核心，仍未正式稳定发布。不要用浮动 `next` 标签保证可复现性。[官方发布](https://github.com/solidjs/solid/releases/tag/solid-js%402.0.0-rc.14)、[固定 npm 发布包](https://registry.npmjs.org/@solidjs/signals/-/signals-2.0.0-rc.14.tgz)
- `@solidjs/signals` 提供 signal、memo、effect、store、owner 与 cleanup，可直接用于小程序逻辑层。`solid-js` 是上层组件核心，DOM 运行时另在 `@solidjs/web`；第一阶段不需要 DOM 包。[官方包源码](https://github.com/solidjs/solid/blob/next/packages/signals/src/index.ts)、[Solid 2 包布局](https://github.com/solidjs/solid/tree/next)
- Vue Mini 对照版本为 `@vue-mini/core@1.2.16`，实际检查了该版本 npm 发布包中的 `dist/vue-mini.esm-bundler.js`，而非只依赖旧版网页缓存。[固定发布包](https://registry.npmjs.org/@vue-mini/core/-/core-1.2.16.tgz)、[源码仓库](https://github.com/vue-mini/vue-mini)

## Vue Mini 值得复用的桥接方式

页面 `onLoad`、组件 `attached` 为每个实例创建 `EffectScope` 并执行一次 setup。setup 返回函数时动态赋值 `this[key] = value`；其他 binding 通过 `deepToRaw` 得到初始 data，再注册 `deepWatch`。卸载 `onUnload`、`detached` 时停止 scope。生命周期 wrapper 会执行组合式 hooks 与原有 options callback。[页面源码](https://github.com/vue-mini/vue-mini/blob/master/packages/core/src/page.ts)、[组件源码](https://github.com/vue-mini/vue-mini/blob/master/packages/core/src/component.ts)

发布包 `deepWatch` 使用 `deep: true` 的 watch，变化后执行 `setData({ [key]: deepToRaw(value) }, flushPostFlushCbs)`：按顶层 binding 更新，并非通用数据路径 diff。初始 `setData` 在清除当前实例上下文之后调用，源码注明它可能同步触发子组件 setup。后置 watcher 队列与 setData callback 连接。[固定发布包](https://registry.npmjs.org/@vue-mini/core/-/core-1.2.16.tgz)、[调度器源码](https://github.com/vue-mini/vue-mini/blob/master/packages/core/src/scheduler.ts)

## Solid 2 的实际 API 与约束

以下已对照 RC.14 发布包的 `dist/types/signals.d.ts`、`dist/types/core/owner.d.ts` 与实际运行时：

| API | 第一阶段的使用方式 |
| --- | --- |
| `createSignal(value, options?)` | 返回 getter/setter；getter 是函数 |
| `createMemo(compute, options?)` | 返回只读 accessor；没有 Solid 1 的第二参数 initialValue |
| `createEffect(compute, apply, options?)` | compute 跟踪读取并返回快照，apply 调用 setData；apply 可返回 cleanup |
| `createRoot(init)` | init 接收 disposer；实例卸载时执行 disposer |
| `runWithOwner(null, fn)` | 创建与当前 owner 分离的实例 root；避免同步子组件挂载绑定到错误父 owner |
| `onCleanup(fn)` | setup/root 内注册资源清理；effect apply 内应返回 cleanup |
| `deep(store)` | 跟踪深层变化并获取快照；适合 compute 序列化 store |
| `snapshot(store)` | 非跟踪快照，不应单独承担桥接依赖收集 |
| `flush()` | 同步提交 Solid 队列；不代表微信视图渲染完成 |

[固定发布包](https://registry.npmjs.org/@solidjs/signals/-/signals-2.0.0-rc.14.tgz)、[effect 与 signal 源码](https://github.com/solidjs/solid/blob/next/packages/signals/src/signals.ts)、[owner 源码](https://github.com/solidjs/solid/blob/next/packages/signals/src/core/owner.ts)、[迁移指南](https://github.com/solidjs/solid/blob/next/documentation/solid-2.0/MIGRATION.md)

实现时需要注意：

1. Solid accessor 与事件 handler 都是函数，不能照搬 Vue Mini 的“函数即 methods”判定。setup 返回 `{ data: { count }, methods: { increment } }` 可明确区分。
2. 默认微任务批处理：setter 后立即读取仍是已提交旧值；functional updater 能合并连续递增。桥接等待 effect apply，首屏可显式 flush 后提交初始 data。
3. compute 内完成嵌套数据读取与纯数据复制；apply 不跟踪依赖，且 `getOwner()` 为 null。应在 apply 使用传入快照。
4. effect apply 只能返回函数或 undefined。不要用隐式返回 number/Promise 的表达式箭头；RC.14 dev 构建会判为非法 cleanup，未处理时会停止整个响应式系统。
5. 事件、observer、原生生命周期的普通状态写入在 unowned 环境运行；只有创建新订阅/注册清理时才恢复捕获的 owner。`untrack` 本身不解除 owner 写入限制。
6. queued setData 与 callback 都需检查实例是否已销毁；卸载用 finally 释放 root。多个页面实例独立保存状态。

[RC.14 类型与运行时](https://registry.npmjs.org/@solidjs/signals/-/signals-2.0.0-rc.14.tgz)、[官方速查表](https://github.com/solidjs/solid/blob/next/packages/solid/CHEATSHEET.md)

## 已验证与待验证

在 Node 24.18.0 中直接运行官方 RC.14 prod/dev 包，确认：初始 effect apply 在 flush 后运行；setter 后 getter 仍旧值；两次 functional updater 提交结果为 2；deep store 嵌套变化触发 effect；apply cleanup 在重跑前与 dispose 时运行；root cleanup 在 dispose 时运行；apply 内 owner 为 null。这是响应式语义验证，不等于微信真机验证。

第一阶段还需微信开发者工具/真机验收 WXML 动态方法解析、properties observers 顺序、setData callback 及平台 JS 兼容性。Vue Mini 发布包确实动态赋值实例事件函数，但 mock 只能证明桥接逻辑。

第二阶段 TSX 需要专门编译为 WXML、事件绑定与数据槽位。默认 Solid DOM JSX 编译器输出 DOM 操作，不能直接用于微信小程序；`@solidjs/universal` 也不能自动生成 WXML。这是基于官方 renderer 拆分与编译目标的架构判断。[Solid 2 renderer 布局](https://github.com/solidjs/solid/tree/next)
