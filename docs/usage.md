# solid-mini 使用指南

适用于当前仓库的 `solid-mini@0.1.0` 原型，响应式版本锁定为 `solid-js` / `@solidjs/signals@2.0.5`。用法与限制核对于 2026-10-19，版本已同步至 `2.0.5`。

solid-mini 用 Solid 管理逻辑与状态，编译出微信原生 WXML/WXSS；没有浏览器 DOM。本文使用 **TSX + 普通函数组件**：业务不写 `setup`、`data`、`methods` 或手写 WXML。

**当前包是私有、未发布的原型。以下命令在本仓库内执行，不是已经可用的 npm 初始化流程。** 安卓快速输入的失败记录留在原报告，这项排查已经结束。TSX 大列表的已有测量仍只代表当时的运行；详见[当前限制](#当前限制与验收)。

## 先记住这些编码约定

| 场景 | 应该怎么写 | 原因与注意事项 |
| --- | --- | --- |
| 页面入口 | `export default function Home() { ... }` | 函数在挂载时执行，不会像 React 那样随状态更新重跑整段函数 |
| 读取状态 | `count()`；派生值用 accessor 或 `createMemo` | `const n = count()` 只是当时的值，不会自动变成响应式变量 |
| 更新状态 | `setCount(n => n + 1)` | Solid 2 默认异步提交；写后立刻读可能仍是旧值 |
| 子组件参数 | 在 JSX / memo / handler 内读 `props.value` | 顶层解构或复制会丢失后续更新 |
| 不可变数组 | `<For each={rows()} keyed={row => row.id}>` | 按业务 id 保留行；该模式的行参数是 accessor，要写 `row().title` |
| `createList` 行 | `tasks.update(id, task => ({ done: !task.done }))` | 行是只读视图；框架维护行 store，按 key 更新，不直接修改行对象 |
| 输入事件 | 读 `event.detail.value`，不需要返回值时使用语句块 | 不是 DOM 事件；`target.value` 不适用。安卓快速输入的失败留在原报告，排查已经结束 |
| 生命周期与清理 | 在组件函数中同步注册 hooks / `onCleanup` | 不要在 `await`、定时器或点击回调里才注册长期订阅和生命周期 |
| 标签与样式 | `<view class="card">` + WXSS | 不是 `<div className="card">`；当前 `class` / `style` 为字符串 |
| 构建 | 多页统一使用一次 `buildApp` / CLI build | 共享同一响应式引擎；不要逐页独立打包出多份 runtime |

## 运行已有项目

需要 Node **>=22.12.0**，微信开发者工具。先在仓库根目录执行：

```sh
npm ci
npm run build:tsx-app
```

在微信开发者工具中导入 `examples/tsx-app/`。这个例子包含多页面、原生自定义组件和插槽；源码在 `src/`，`project.config.json` 的 `miniprogramRoot` 指向生成的 `miniprogram/`。

继续开发时运行：

```sh
npm run dev:tsx-app
```

watch 会重新构建，但**不做类型检查**。另开终端运行：

```sh
npx tsc -p examples/tsx-app/tsconfig.json --watch
```

需要复杂功能参考时，运行 `npm run build:tsx-workbench`，导入 `examples/tsx-workbench/`，见[工作台说明](../examples/tsx-workbench/README.md)。它包含表单、筛选、递归子任务、Context、跨页状态和异步竞态处理。

**AppID：** 示例使用游客 AppID；真机预览需按自己的小程序权限配置有效 AppID。工具的「服务端口」仅在使用 CLI/自动化控制工具时需要开启，普通源码构建不依赖它。

## 在仓库内建一个最小 TSX 项目

以下文件放在仓库内的 `examples/my-app/`。这样可以复用根目录的锁定依赖和编译器；独立仓库的依赖发布与安装流程尚未完成。

```text
examples/my-app/
  solid-mini.config.mjs
  project.config.json
  tsconfig.json
  src/
    home.tsx
    home.wxss
  miniprogram/              # 构建生成，不手改
```

`examples/my-app/src/home.tsx`：

```tsx
import { createMemo, createSignal, Show } from 'solid-js';
import { onShow } from 'solid-mini';

export default function Home() {
  const [count, setCount] = createSignal(0);
  const double = createMemo(() => count() * 2);
  onShow(() => { console.log('页面显示'); });

  return <view class="page">
    <text class="title">我的第一个 solid-mini 页面</text>
    <text>计数：{count()}；两倍：{double()}</text>
    <button onTap={() => { setCount(n => n + 1); }}>加一</button>
    <Show when={count() > 0} fallback={<text>还没有点击</text>}>
      <button onTap={() => { setCount(0); }}>重置</button>
    </Show>
  </view>;
}
```

`examples/my-app/src/home.wxss`：

```css
.page { padding: 32rpx; }
.title { display: block; margin-bottom: 24rpx; font-size: 36rpx; }
```

`examples/my-app/solid-mini.config.mjs`：

```js
export default {
  outdir: 'miniprogram',
  app: {
    window: { navigationBarTitleText: '我的小程序' },
  },
  pages: {
    'pages/home/index': { entry: 'src/home.tsx', style: 'src/home.wxss' },
  },
};
```

CLI 默认以配置文件所在目录为 root，配置内的路径相对于 root。输出路由 `pages/home/index` 会生成对应的 JS/WXML/JSON/WXSS。未提供 `appEntry` 时自动生成 `App({})`；需要应用逻辑时指定 `appEntry: 'src/app.ts'`，其中使用原生 `App(...)`。

`examples/my-app/tsconfig.json`：

```json
{
  "extends": "../../tsconfig.tsx.json",
  "include": ["src/**/*.ts", "src/**/*.tsx"]
}
```

这里继承 `jsx: "preserve"`、`jsxImportSource: "solid-mini"` 与 `noEmit: true`。**不要改成 `react-jsx` 自动转换**：`solid-mini/jsx-runtime` 当前只提供类型，实际 JSX 必须交给 solid-mini 编译器。

`examples/my-app/project.config.json`：

```json
{
  "appid": "touristappid",
  "projectname": "solid-mini-my-app",
  "compileType": "miniprogram",
  "miniprogramRoot": "miniprogram/",
  "setting": { "es6": true }
}
```

构建并检查类型，再将 `examples/my-app/` 导入微信工具：

```sh
npm run build
npx tsc -p examples/my-app/tsconfig.json
node compiler/cli.mjs build examples/my-app/solid-mini.config.mjs
node compiler/cli.mjs watch examples/my-app/solid-mini.config.mjs
```

最后一条是持续监听命令；停止用 Ctrl+C。所有命令仍从仓库根目录执行。

## 状态、派生值和副作用

TSX 的 Solid API 从 `solid-js` 导入，平台 hooks 和声明列表从 `solid-mini` 导入。两包使用锁定的同一响应式核心，**不要单独升级其中一个版本，也不要引入 `solid-js/web`**。

组件里使用这些模式：

```ts
import { createEffect, createMemo, createSignal, createStore } from 'solid-js';

const [count, setCount] = createSignal(0);
const double = createMemo(() => count() * 2);
const [user, setUser] = createStore({ name: '小明' });

setCount(n => n + 1);
setCount(n => n + 1);
setUser(draft => { draft.name = '小红'; });

createEffect(
  () => double(),
  value => { console.log('两倍值', value); },
);
```

**这是 Solid 2 的 API：** `createEffect(compute, apply)` 将依赖计算与副作用分开；`createStore` 使用 draft setter。不要直接照搬 Solid 1 或 React 的 effect/store 写法。上面的代码应放在组件或其同步调用的状态工厂里，不是在点击回调中重复创建 effect。

多次累加用函数 setter，避免连续两次 `setCount(count() + 1)` 都读取同一个已提交旧值。状态写入、Solid settle、原生 `setData` callback、最终显示是不同阶段：`onSettled` 和 `flush()` 都**不是微信视图完成后的 nextTick**。业务通常不需要 `flush()` 强制刷新。

展示派生值用 `const label = () => ...` 或 `createMemo(() => ...)`，不要用一次性的 `const label = ...` 期望它自动更新，也不必创建另一个 signal 再用 effect 同步。

## 函数组件与 props

例如 `src/Counter.tsx`：

```tsx
import { createSignal } from 'solid-js';

export default function Counter(props: { step: number }) {
  const [count, setCount] = createSignal(0);
  return <view>
    <text>{count()}，步长 {props.step}</text>
    <button onTap={() => { setCount(n => n + props.step); }}>增加</button>
  </view>;
}
```

父组件先 `import Counter from './Counter.js'`，再写 `<Counter step={step()} />`。当前 NodeNext 工程用 `.js` 导入扩展名，编译器能解析到相应 `.ts` / `.tsx` 源文件。

**不要在函数顶层写 `const { step } = props` 或 `const step = props.step`。** 此时得到的只是快照；在 JSX、memo、accessor、事件执行时读取 `props.step` 才能获取后续值。也不要修改 props 或传入的嵌套对象，用回调向父级发出业务意图。

事件 getter 保持响应式。`onTap={props.onAction}` 会随 props 替换回调，设为 `undefined` / `null` 时移除回调；事件 ID 在当前挂载期间保持不变，卸载后旧 ID 无效。

支持组件成员表达式、组件 props 展开、多 children 与 Fragment。原生标签展开要求有限、可推导的属性名集合，不能使用 `any` 或开放索引签名，见 [Solid 2 支持与平台边界](solid2-compatibility.md#jsx-展开需要知道的事)。

普通 `<Counter />` 是逻辑函数组件，共享页面/所属原生组件的宿主；有自己的 Solid owner 与清理作用域，但**没有独立微信 properties、WXSS 隔离或 attached/detached**。需要这些能力时使用[原生自定义组件](#原生自定义组件)。

## 列表与行身份：最容易影响正确性和性能的地方

### 普通不可变数组：显式按业务 id 保留行

```tsx
import { createSignal, For } from 'solid-js';

type Row = { id: string; title: string };

export default function TaskList() {
  const [rows, setRows] = createSignal<Row[]>([
    { id: 'a', title: '设计' },
    { id: 'b', title: '开发' },
  ]);
  const rename = (id: string) => {
    setRows(previous => previous.map(row =>
      row.id === id ? { ...row, title: `${row.title}!` } : row));
  };

  return <For each={rows()} keyed={row => row.id} fallback={<text>暂无任务</text>}>
    {(row, index) => <view>
      <text>{index() + 1}. {row().title}</text>
      <button onTap={() => { rename(row().id); }}>改名</button>
    </view>}
  </For>;
}
```

**显式 `keyed` 函数模式要写 `row()`，不能写 `row.title`。** 当前锁定的 Solid 2 签名如下：

| `For` 模式 | 行参数 | 下标参数 | 保留依据 |
| --- | --- | --- | --- |
| 默认 / `keyed={true}` | 对象 `row` | accessor `index()` | 对象身份 |
| `keyed={row => row.id}` | accessor `row()` | accessor `index()` | key 函数结果 |
| `keyed={false}` | accessor `row()` | 数字 `index` | 位置 |

原生组件列表优先写成 `keyed={row => row.id}` 加 `<my-card info={row()} />`（行体只有这一个属性）：这种形状会编译成 `wx:key="id"` 的原生列表，行数据不带内部包装，是当前最快的列表写法；细节见 [TSX 文档](tsx.md)。

默认 `For` **不会自动按 `id` 保留行**。如果每次更新都 `map` 出全部新对象，默认模式会重建行的本地状态、订阅和事件。key 必须稳定且唯一；有编辑状态的可重排行不要用下标充当业务身份。React 的 `key` 属性不能代替这里的 `keyed` 规则。

### 框架持有行状态：使用 createList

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
      <text>{task.title}：{task.done ? '已完成' : '待办'}</text>
      <button onTap={() => {
        tasks.update(task.id, current => ({ done: !current.done }));
      }}>切换</button>
      <button onTap={() => { tasks.remove(task.id); }}>删除</button>
    </view>}
  </For>;
}
```

`createList` 保持同 key 的行 store 身份，所以此例默认 `For` 直接接收 `task` 对象即可。不要把两种例子的参数写法混用。

| API | 用途与约束 |
| --- | --- |
| `rows()` | 只读行列表，不直接改行或数组 |
| `update(id, patch)` | 对象或函数返回的部分补丁；找不到返回 `false`，不能更改 key |
| `append(...rows)` | 添加新行；key 不能与现有行或本批其他行重复 |
| `remove(id)` | 删除，找不到返回 `false` |
| `replace(rows)` | 替换成员/内容，空数组清空；同 key 行保留 store |

`key` 必须是字符串或有限数值。

**同轮修改后立即读取 rows 再整表 replace 排序，可能用旧快照覆盖尚未提交的修改。** 推荐单独维护排序 signal，用 memo 生成展示顺序，不为排序重写业务源；完整写法见 [workspace.ts](../examples/tsx-workbench/src/workspace.ts)。

**增删、清空、重排目前仍可能整列表提交**，不是所有操作都变成单行 patch。固定行高的长列表可使用 `<VirtualFor each={...} itemHeight={40} height={200} overscan={2}>` 仅发送可视窗口行并跳过离屏更新；普通列表仍建议先减少显示行数与字段，避免为不可见行维护大量本地 effect。

### Show 与局部状态

`<Show when={visible()} fallback={<text>已收起</text>}>...</Show>` 会卸载隐藏分支，重新显示时重新初始化分支内部状态。筛选移除的列表行再次出现也会重新挂载。需跨收起/筛选保留的草稿、勾选等业务状态放在分支外，并按业务 id 保存。

## 原生事件与输入

`onTap`、`onInput` 等被编译为微信原生事件绑定。handler 接收 `MiniEvent`，**不是浏览器 Event**，不要使用 `event.target.value`、DOM ref、`document` 或 `window`。

例如一个最小输入组件：

```tsx
import { createSignal } from 'solid-js';

export default function DraftInput() {
  const [draft, setDraft] = createSignal('');
  return <input value={draft()} placeholder="输入名称" onInput={event => {
    const detail = event.detail as { value: string };
    setDraft(detail.value);
  }} />;
}
```

事件 detail 默认是 `unknown`，按实际事件收窄类型。行 id 可用闭包读取，或从 `event.currentTarget.dataset.id` 获取；dataset 是未知类型，需要自行校验，数值 id 再做转换。

**不需要原生输入返回值时，handler 使用语句块，不返回 setter 的结果。** `onInput={event => setDraft(...)}` 会将 setter 返回值交给原生事件链；微信 input 对返回字符串有特殊处理语义。这是编写意图的约定，**并不证明它修复了当前丢字问题**。

**当前已知失败：安卓快速输入 `24680` 曾变成 `260`，根因未定，输入排查按用户要求暂停。** 上面的示例只说明 API，不能当成输入可靠性保证。实际应用必须验证快速连续输入、删除、粘贴与中文输入法组合过程；不建议每个 input 事件都 trim/格式化回写，可在确认/提交时校验。详细失败边界见安卓输入报告。

## 生命周期、清理与异步任务

支持 Solid 2 的异步 memo/async iterable、Loading、Errored、Reveal、lazy、action、optimistic 与 projection；具体语义和示例见 [Solid 2 支持说明](solid2-compatibility.md)。以下手动竞态取消示例仍适用于不使用异步边界的业务。

hooks 从 `solid-mini` 导入，在页面/组件函数执行期间同步注册：

| Hook | 页面 | 原生组件 |
| --- | --- | --- |
| `onLoad(query)` | 加载，读取路由参数 | 不适用 |
| `onReady()` | ready | `lifetimes.ready` |
| `onShow()` / `onHide()` | 显示/隐藏 | `pageLifetimes.show` / `hide` |
| `onUnload()` | 卸载 | 不适用 |
| `onPullDownRefresh()` | 下拉刷新 | 不适用 |
| `onReachBottom()` | 上拉触底 | 不适用 |
| `onPageScroll(option)` | 页面滚动（需开启 `listenPageScroll`） | 不适用 |
| `onShareAppMessage(option)` | 转发给好友（需开启 `canShareToOthers`，返回值钩子） | 不适用 |
| `onShareTimeline()` | 分享到朋友圈（需开启 `canShareToTimeline`，返回值钩子） | 不适用 |
| `onAddToFavorites(option)` | 收藏（返回值钩子） | 不适用 |
| `onResize(option)` | 窗口尺寸变化 | `pageLifetimes.resize` |
| `onTabItemTap(option)` | 点击 Tab | 不适用 |
| `onSaveExitState()` | 退出前保存状态（返回值钩子） | 不适用 |
| `onRouteDone()` | 路由动画完成 | `pageLifetimes.routeDone` |
| `onAttached()` / `onDetached()` | 不适用 | `lifetimes.attached` / `detached` |
| `onMove()` / `onError(error)` | 不适用 | `lifetimes.moved` / `error` |

普通逻辑子组件可注册所属宿主允许的 hooks，但动态出现时不会补发已经发生的 `onShow`。

#### 高开销/副作用页面钩子按需开关（`PageConfig`）

`onPageScroll`（高频跨线程派发）以及 `onShareAppMessage` / `onShareTimeline`（只要在 `Page(...)` 上声明就会默认点亮分享菜单）默认**不会挂载**到原生 `Page(...)` 定义上。需要时在 `solid-mini.config.mjs` 的页面项（或 `buildPage` / `mountPage` / `definePage` 参数）中显式开启：

```js
pages: {
  'pages/home/index': {
    entry: 'src/home.tsx',
    listenPageScroll: true,
    canShareToOthers: true,
    canShareToTimeline: true,
    config: { navigationBarTitleText: '首页' },
  },
}
```

- **返回值类钩子**（`onShareAppMessage`、`onShareTimeline`、`onAddToFavorites`、`onSaveExitState`）触发时只返回**首个**注册回调的结果；未注册回调（或返回 `undefined`）时自动回退到微信期望的默认值（`{}`，其中 `onSaveExitState` 为 `{ data: undefined }`）。
- **开发态告警**：在 `development` 条件下，如果在未开启对应开关时调用 `onPageScroll` / `onShareAppMessage` / `onShareTimeline`，或在同一页面重复注册返回值类钩子，会通过 `console.warn` 输出提示。

#### 安全宿主上下文：`useHostContext()` 与 `useInstance()`

日常业务优先使用 `useHostContext()` 同步获取只暴露安全原生能力的宿主上下文对象，所有宿主实际存在的方法（`triggerEvent`、`createSelectorQuery`、`createIntersectionObserver`、`createMediaQueryObserver`、`selectComponent`、`selectAllComponents`、`selectOwnerComponent`、`getRelationNodes`、`getTabBar`、`getPageId`、`animate`、`clearAnimation`、`getOpenerEventChannel`）均已绑定到当前宿主，**在类型和运行时上都屏蔽了 `setData` 与 `groupSetData`**，防止绕过框架 bridge 直接写状态破坏快照一致性。

```tsx
import { useHostContext } from 'solid-mini';

export default function Card() {
  const host = useHostContext();
  return <button onTap={() => { host.triggerEvent?.('select', { id: 1 }); }}>选择</button>;
}
```

`useInstance()` 仍保留为底层/逃生舱入口，返回当前**原生宿主**原始实例（非逻辑函数组件的独立微信实例）。

在组件内创建定时器等资源时同步注册清理：

```ts
import { createSignal, onCleanup } from 'solid-js';

const [seconds, setSeconds] = createSignal(0);
const timer = setInterval(() => { setSeconds(value => value + 1); }, 1000);
onCleanup(() => { clearInterval(timer); });
```

卸载页面、原生组件 detached、Show/For 删除分支会清理各自 owner。页面隐藏不等于卸载；需要后台暂停的业务使用 `onHide` / `onShow` 管理。

异步请求还需处理**后发先回**和**卸载后回写**。下面的工厂在组件内同步调用，`refresh()` 可绑定按钮：

```ts
import { createSignal, onCleanup } from 'solid-js';

export function createRemoteText(load: () => Promise<string>) {
  const [text, setText] = createSignal('');
  const [error, setError] = createSignal('');
  let request = 0;
  let active = true;
  onCleanup(() => { active = false; request++; });

  async function refresh() {
    const current = ++request;
    setError('');
    try {
      const value = await load();
      if (active && current === request) setText(value);
    } catch {
      if (active && current === request) setError('加载失败');
    }
  }
  return { text, error, refresh };
}
```

这里阻止过期结果发布，**不会自动取消网络请求**。需要取消时另在清理中调用实际请求任务的 `abort()`。不要在 `await` 后才调用 `onCleanup`、`useInstance` 或注册平台 hooks。

## 原生自定义组件

当需要独立 properties、`triggerEvent`、插槽或微信样式隔离时，使用原生组件入口。需要同时对齐 **构建声明、usingComponents、properties 和 JSX 类型**。

例如 `src/native-counter.tsx`：

```tsx
import { useInstance } from 'solid-mini';

export default function NativeCounter(props: { value: number }) {
  const host = useInstance();
  return <view>
    <slot name="heading" />
    <text>当前值：{props.value}</text>
    <button onTap={() => {
      host.triggerEvent?.('change', { value: props.value + 1 });
    }}>增加</button>
    <slot />
  </view>;
}
```

在 `solid-mini.config.mjs` 的页面及 components 声明中加入：

```js
export default {
  outdir: 'miniprogram',
  pages: {
    'pages/home/index': {
      entry: 'src/home.tsx',
      config: {
        usingComponents: { 'native-counter': '/components/counter/index' },
      },
    },
  },
  components: {
    'components/counter/index': {
      entry: 'src/native-counter.tsx',
      properties: { value: Number },
      options: { multipleSlots: true, styleIsolation: 'isolated' },
      behaviors: ['wx://form-field'],
      externalClasses: ['custom-class'],
      relations: { '../group/index': { type: 'parent' } },
    },
  },
};
```

`src/native.d.ts` 显式扩展标签类型：

```ts
import type { NativeAttributes } from 'solid-mini/jsx-runtime';

declare module 'solid-mini/jsx-runtime' {
  namespace JSX {
    interface IntrinsicElements {
      'native-counter': NativeAttributes<{ value: number }>;
    }
  }
}
```

页面可写如下内容，不需要 import 原生组件函数：

```tsx
import { createSignal } from 'solid-js';

export default function NativeDemo() {
  const [count, setCount] = createSignal(0);
  return <native-counter value={count()} onChange={event => {
    setCount((event.detail as { value: number }).value);
  }}>
    <text slot="heading">原生组件</text>
    <text>默认插槽</text>
  </native-counter>;
}
```

每个实例有独立 owner、props 和 bridge；导入后写 `<NativeCounter />` 只会成为普通逻辑组件，不能获得上述原生边界。原生 props 更新不会重跑函数；仍不能顶层解构 props。当前 slot 名称是静态的，WXSS 隔离遵循配置。

原生组件配置支持透传 `behaviors`、`externalClasses` 与 `relations` 到微信 `Component(...)`。因为配置文件通过 Worker 序列化加载，配置层会校验：
- `behaviors` 必须为字符串数组（如 `['wx://form-field']`）；
- `externalClasses` 必须为字符串数组；
- `relations` 必须为纯 JSON 对象（每个目标路径对应纯对象，不支持函数回调）。

### 跨原生组件共享状态：`createGlobalContext` / `useGlobalContext`

微信原生自定义组件之间拥有独立的 `createRoot` 作用域，Solid 标准的 `createContext` 无法跨越原生组件边界传播。需要跨原生组件/页面共享细粒度响应式状态时，使用 `createGlobalContext` 与 `useGlobalContext`：

```ts
// src/theme.ts
import { createGlobalContext } from 'solid-mini';
// 跨独立打包入口（页面与原生组件）共享时传入唯一 key，由共享 runtime 复用同一实例；
// 或在 appEntry 中无 key 创建后挂载到 App({...}) 并通过 getApp() 读取。
export const ThemeContext = createGlobalContext<'light' | 'dark'>('light', 'app:theme');
```

```tsx
// 页面（Provider）
import { createSignal } from 'solid-js';
import { useGlobalContext } from 'solid-mini';
import { ThemeContext } from './theme.js';

export default function Home() {
  const [theme, setTheme] = createSignal<'light' | 'dark'>('dark');
  useGlobalContext(ThemeContext, theme); // 支持传入 Accessor<T> 或静态值
  return <button onTap={() => { setTheme(t => (t === 'dark' ? 'light' : 'dark')); }}>切换主题</button>;
}
```

```tsx
// 原生自定义组件（Consumer）
import { useGlobalContext } from 'solid-mini';
import { ThemeContext } from './theme.js';

export default function NativeBadge() {
  const theme = useGlobalContext(ThemeContext); // 返回 Accessor<'light' | 'dark'>
  return <text>当前主题：{theme()}</text>;
}
```

- 消费者读取 `theme()` 走细粒度订阅，状态变更不会重跑组件函数。
- 提供者所在 owner 清理（页面 `onUnload`、组件 `detached` 或 `<Show>` 卸载）时，会自动释放 provider 身份并回退到 `defaultValue`。
- 同一时刻只允许一个活跃 provider；出现多 provider 冲突时，开发态会输出 `console.warn` 并忽略后续冲突写入。

**递归逻辑组件还可能跨越编译器生成的内部原生边界。** 因而页面查询、节点 id、复杂选择器与 slot 转发不保证完全透明；已验证的递归例子不能外推任意深度或所有样式/插槽组合。参见[递归边界说明](tsx.md#递归组件的原生边界)。

## 构建、数据与调试边界

- **只改源文件。** 不手改输出 JS/WXML/JSON、`__sm_` 字段或 `data-sm-*`；生成文件的所有权检查可能拒绝覆盖手改产物。输出中的 vendor、`index.recursive/` 等 helper 要一起部署，不要当作多余文件删除。
- **共享引擎。** 多页面使用一次应用构建；不要分别 `buildPage` 后拼成应用，也不要自行再打包一份 Solid。`buildApp` / `watchApp` 的程序化接口见 [TSX 构建说明](tsx.md#多页面原生组件与-watch)。
- **类型检查单独执行。** 编译转译成功不代表 TypeScript 语义正确；watch 不是 HMR，不控制微信工具。修改 root/outdir 后重启 watch；root 外依赖不在监听承诺内。
- **绑定值必须可序列化。** 原生数据支持普通对象、数组、字符串、布尔值、有限数值、null；undefined 转为 null。Date/Map/Set/类实例/函数/BigInt/循环引用及危险原型键被拒绝；需要时先显式转换。回调可作为逻辑组件 props/事件使用，但不能当作原生数据传输。
- **不要绕过 bridge。** 不对已绑定字段手动 `setData` 或直接改 `host.data`；否则框架确认缓存和实际视图可能不一致。微信单次 setData 大小限制仍适用，目前没有自动拆包。
- **错误不要吞掉。** 默认异步绑定错误打印到 console；原生提交失败等后续更新再重试，不是无限立即重试。TSX 构建错误包含源文件行列，产物包含原始 TSX source map。

## 当前限制与验收

当前 JSX 基础类型包含 33 个常用微信内置标签（`view`、`text`、`button`、`input`、`textarea`、`image`、`scroll-view`、`block`、`form`、`picker`/`picker-view`/`picker-view-column`、`swiper`/`swiper-item`、`navigator`、`switch`、`checkbox`/`checkbox-group`、`radio`/`radio-group`、`slider`、`progress`、`label`、`rich-text`、`canvas`、`video`、`web-view`、`cover-view`/`cover-image`、`movable-area`/`movable-view`、`page-container`、`root-portal`）、`slot` 及 Fragment，并非完整微信标签/属性表。自定义原生标签需显式类型扩展与构建注册，不能只用类型断言跳过运行时能力检查。

事件支持 34 个内置微信事件（基础交互、表单/滑块/选择器、媒体/画布/web-view、swiper/navigator/page-container），均对应 `on...`（`bind*`）与 `catch...`（阻止冒泡 `catch*`）写法；自定义组件也支持 `on*`/`catch*`（含连字符事件如 `onItem-select`）。属性使用微信小写/连字符形式，如 `scroll-y`。

当前不做，也没有剩余排期：

- SSR/hydration、DOM ref、Solid Web/DOM API，直接手写原生 `wx:` / `bind*` / `catch*` / `capture-*` 指令（阻止冒泡用 JSX `catch*`）；原生 spread 的属性名必须在构建时确定。
- npm/plugin 原生组件路径、业务公共 chunk、任意配置函数、正式包发布。watch 配置支持普通值与 properties 所需的 String/Number/Boolean/Array/Object 构造器。应用配置已支持 `app.subPackages` 分包；HMR 与完整微信 JSX 类型不做。
- 框架级微信渲染完成 nextTick。列投影与 `<VirtualFor>` 窗口化已接入 TSX。公开组件剩余成本和 TSX 体积不再排期优化。
- 安卓快速输入和旧 INPUT LAB 预览闪退的排查已经结束。失败记录留在原报告，没有新的修复运行。开发者工具鼠标/键盘绑定不再排期；显式派发不是真实输入。
- 正式四组性能封签、发布环境冷启动、FPS 和独立 JS heap 的排期已经结束。已有数字仍只代表原来的测量。节点身份的后续归因不再排期，旧缺 ID 反例保留。递归插槽、样式选择器、原生查询和更深层级不再另做验收。

具体设备环境与测量范围见安卓性能与内存报告。已有 debug 预览数据不能等同发布环境结论，也不能把微信整个小程序进程内存算作 Solid 独占内存。

改业务时至少检查：类型检查 → 重新构建 → 微信实际编译 → 原生页面行为。涉及 For 身份、异步竞态、挂卸与输入时，额外检查重排后的编辑状态、旧事件失效、请求乱序与真机快速输入。改框架时运行 `npm run check`；自动事件派发通过不能替代物理点击、键盘和输入法验收。

进一步阅读：[Solid 2 支持与编码差异](solid2-compatibility.md)、[TSX 能力与构建细节](tsx.md)、[多页面示例](../examples/tsx-app/README.md)、[复杂工作台](../examples/tsx-workbench/README.md)（2026-11-26 起没有剩余排期）。
