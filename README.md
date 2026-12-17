# Solid Mini

使用 **Solid 2 响应式 + 原生 WXML/WXSS** 开发微信小程序的原型，参考 [Vue Mini](https://github.com/vue-mini/vue-mini) 的逻辑层桥接方式。仓库只保留 **TSX 模式**：业务编写函数组件，编译器生成原生 WXML/WXSS，运行时通过一个共享 bridge 提交 `setData`。手写 WXML 与手动 `data` 绑定模式已移除。

当前固定 `solid-js` / `@solidjs/signals@2.0.5`，使用同一响应式核心，没有引入 DOM renderer；包尚未发布。TSX 已覆盖函数组件、响应式 props、事件、`<Show>`、`<For>`、原生组件和多页共享引擎；提供 watch、原始 TSX source map 与行列诊断。手机列表性能与进程内存已有历史实测；其余排期已结束，历史报告保持原测量。TSX 用法与边界见 [docs/tsx.md](docs/tsx.md)。

**从这里开始：[solid-mini 中文使用指南](docs/usage.md)**，包含可构建的最小 TSX 项目、状态/组件/列表/输入/生命周期/原生组件写法，特别注明 Solid 2 签名、行身份和当前限制。

## 运行示例

构建环境 Node >=22.12.0；已在 Node 24.21.0 与 26.13.0 验证。

```sh
npm ci
npm run check
```

可构建的 TSX 示例：

- [examples/tsx/](examples/tsx/README.md)：最小页面、组件与 `<Show>` 交互，`npm run build:tsx-example`。
- [examples/tsx-tasks/](examples/tsx-tasks/README.md)：`For` 与 `createList` 任务清单，`npm run build:tsx-tasks`。
- [examples/tsx-app/](examples/tsx-app/README.md)：多页面、原生自定义组件、插槽与 watch，`npm run build:tsx-app`。
- [examples/tsx-workbench/](examples/tsx-workbench/README.md)：表单、筛选、递归子任务、Context、异步竞态与跨页会话，`npm run build:tsx-workbench`。
- [examples/solid2-lab/](examples/solid2-lab/README.md)：异步加载、错误重试、乐观提交、列表身份与 Reveal，`npm run build:solid2-lab`。

在微信开发者工具中导入对应示例目录，`project.config.json` 的 `miniprogramRoot` 指向生成的 `miniprogram/`，AppID 默认游客模式，可替换为自己的 AppID。多页面应用与 watch 使用 `solid-mini/compiler`，入口配置见 [docs/tsx.md](docs/tsx.md)。

## 最小 TSX 页面

```tsx
import { createMemo, createSignal, Show } from 'solid-js';
import { onShow } from 'solid-mini';

export default function Counter() {
  const [count, setCount] = createSignal(0);
  const double = createMemo(() => count() * 2);
  onShow(() => { console.log('页面显示'); });
  return <view>
    <text>计数：{count()}；两倍：{double()}</text>
    <button onTap={() => setCount(n => n + 1)}>加一</button>
    <Show when={count() > 0} fallback={<text>还没有点击</text>}>
      <button onTap={() => setCount(0)}>重置</button>
    </Show>
  </view>;
}
```

- 页面和组件入口默认导出普通函数；函数在挂载时执行一次，状态更新不重跑整段函数。
- 标准响应式 API 从 `solid-js` 导入，微信 hooks 与 `createList` 从 `solid-mini` 导入。
- 不要在函数顶层解构 `props`；在 JSX、memo、accessor 或事件回调内读取 `props.value`。
- 编译器生成命名 WXML 模板与惰性绑定、事件槽；业务不写 `setup`、`data`、`methods` 或手写 WXML。逻辑函数组件不会自动生成微信自定义组件。

## 列表与 `createList`

```tsx
import { For } from 'solid-js';
import { createList } from 'solid-mini';

export default function Tasks() {
  const tasks = createList(
    [{ id: 'a', title: '完成文档', done: false }],
    { key: 'id' },
  );
  return <For each={tasks.rows()} fallback={<text>暂无任务</text>}>
    {task => <view>
      <text>{task.title}</text>
      <button onTap={() => tasks.update(task.id, row => ({ done: !row.done }))}>切换</button>
    </view>}
  </For>;
}
```

`createList` 由框架持有每行状态与 key 索引，`update` / `append` / `remove` / `replace` 维护行内容与身份；同 key 替换保留行 store。`rows()` 返回只读视图，`committedRows()` 提供已提交行，`subscribeChanges()` / `takeChanges()` 暴露结构变更与脏索引游标；窗口绑定可用 `bindVirtualWindow` / `visibleRange`。完整 API 与边界见 [docs/usage.md](docs/usage.md#列表与行身份最容易影响正确性和性能的地方) 与 [docs/tsx.md](docs/tsx.md#列表与身份)。

原生组件或窗口列表优先使用 `keyed={row => row.id}` 的 `For` 或 `<VirtualFor>` 写作，编译为更紧凑的原生 `wx:for`；细节见 [docs/tsx.md](docs/tsx.md#列表与身份)。

## 响应式和生命周期约定

包根转出锁定的 Solid 2.0.5 核心 API，包括响应式状态、异步边界、控制流、action/optimistic、projection 与相应类型；SSR/hydration 和 DOM 不在支持范围。范围、示例与原生限制见 [Solid 2 支持说明](docs/solid2-compatibility.md)。

这套 API 遵循 Solid **2**：

```ts
createEffect(
  () => count(),                    // compute：收集依赖
  value => { console.log(value); }, // apply：副作用，返回 void 或 cleanup
);
setCount(n => n + 1);
// 默认等待微任务提交；此处 count() 仍是已提交旧值。
```

`createStore` 使用 draft setter：`setStore(draft => { draft.user.name = '新名字'; })`。

可用 hooks：

| Hook | 页面 | 组件 |
| --- | --- | --- |
| `onLoad(query)` | onLoad | — |
| `onReady()` | onReady | lifetimes.ready |
| `onShow()` / `onHide()` | onShow / onHide | pageLifetimes.show / hide |
| `onUnload()` | onUnload | — |
| `onAttached()` / `onDetached()` | — | lifetimes.attached / detached |

页面卸载、组件 detached 后，root、effects 和 setup 注册的 cleanup 一并清理。事件和普通生命周期 hooks 在 unowned 环境执行，可以写 signal；这些回调不是创建长期订阅的作用域。`onSettled` 表示 Solid 图稳定，**不表示微信视图已渲染完成**；`flush()` 同样不会等待微信的 `setData` callback。

`definePage` / `defineComponent` 仅作为 TSX 渲染器（`mountPage` / `mountComponent`）的原生宿主包装保留：负责生命周期、原生 properties 信号同步、宿主方法挂载（`__sm_event` / `__sm_relay`）以及 `useInstance` 等作用域能力；业务不直接手写 `data` 绑定。

## 数据同步与边界

TSX renderer 把命名模板与惰性绑定交给共享 bridge。同一 Solid flush 中变化的字段合并提交，一次最多保留一个进行中的 `setData`；等待 callback 时为各变化字段保留最新快照，包括恢复原值的更新。卸载会丢弃待发送状态，迟到 callback 不会继续发送。组件首帧在 `attached` 内局部提交，组件 `onAttached` 中的 signal/store 写入仍遵循 Solid 的微任务提交规则；挂起的数据等就绪后提交，绑定错误通过 `onError` 报告。

同页多个组件在自然 settle 后有待发送数据时，支持 `groupSetData` / `getPageId` 的宿主共享原生绘制批次。每个组件仍独立提交、确认和背压；能力缺失时分别提交，不推进 Solid 全局队列。组件首帧仍局部初始化。

单个绑定或子树的错误进入 `onError`，其他有效绑定仍能更新；原生提交失败后保留未确认字段，等后续更新再尝试，不会立即循环重试；重复 callback 或抛错提交的迟到 callback 不会确认后续请求。

数据仅接受普通 JSON 对象、数组、字符串、布尔值、有限数值和 null；undefined 转为 null。函数、BigInt、Date、类实例、循环引用会报错。方法不得覆盖原生成员，禁止危险原型键。异步同步错误进入可选 `onError`，默认使用 `console.error`；初次 setup 或配置错误同步抛出。微信单次 setData 大小限制仍适用，目前没有自动拆包。

当前未实现 App 组合式 API、Vue 风格 provide/inject、微信视图完成后的 nextTick、跨模块业务代码拆包。页面生命周期 hooks 见 [docs/usage.md](docs/usage.md)；列投影与 `<VirtualFor>` 窗口化已接入 TSX，TSX 中已验证上游 Solid Context。

## 验证

`npm run check` 包含：

1. 严格 TypeScript 类型检查、声明文件生成，以及 `tests/list-types.ts` / `tests/window-types.ts` / `tests/tsx-types.tsx` 的正向与负向类型用例。
2. 全量 Node 测试在开发与默认构建各跑一遍：运行时宿主包装、hooks/方法挂载、组件首帧与 props observer、TSX 编译、props/Context、条件/列表挂卸、keyed 行、原生组件、Solid 2 边界与异步、应用/watch/source map、事件与背压回归、createList 状态与脏索引、VirtualFor/窗口绑定，以及 `groupSetData` 合批。
3. 所有 TSX 示例的类型检查与原生 JS/WXML/JSON/WXSS 构建。
4. 无 DOM、无原生 queueMicrotask 的 VM 回归，加载实际生成产物并操作页面、组件和列表。

Node 基准保留一个 TSX 入口，见下方与 [docs/benchmark.md](docs/benchmark.md)。

## TSX 性能

`npm run benchmark:tsx` 在 Node VM 中比较手写原生路径与 TSX `For` + `createList` 模板元数据，并统计应用产物与 gzip。计时含模块求值、初始化、编码与同步 mock callback，不代表微信 WXML 首屏或设备冷启动。历史数据与口径见 [docs/benchmark.md](docs/benchmark.md)。

多页面与原生组件运行 `npm run build:tsx-app` 后导入 [examples/tsx-app/](examples/tsx-app/README.md)，`npm run dev:tsx-app` 持续重建。原生组件仍默认导出函数，通过配置声明 properties/usingComponents，支持 triggerEvent、具名/默认 slot、生命周期与样式隔离；全应用共用一个 vendor。支持 development / observe 诊断构建、watch 与原始 TSX source map。分包和自动 HMR 不做；包仍未发布。
