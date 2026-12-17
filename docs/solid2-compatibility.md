# Solid 2 支持与平台边界

以仓库精确锁定的 **`solid-js` / `@solidjs/signals@2.0.5`** 为准。目标是支持该版本除 SSR、hydration 和 DOM 外的公开核心能力；不承诺此后版本的 API。实现直接使用上游引擎，只为 WXML 的不透明模板记录适配异步和错误边界。桥接继续通过 `trackDeep` 包装 `deep`（`2.0.5` 已在重写后的 Store 引擎中原地修复 `deep(undefined)`），`undefined` 仍按 JSON 编码成 `null`。

可运行示例：[Solid 2交互实验室](../examples/solid2-lab/README.md)。执行 `npm run build:solid2-lab` 后导入 `examples/solid2-lab`，交互体验异步重试、乐观回滚、列表身份、Reveal和lazy。

## 支持矩阵

| 能力 | 实现与验证 |
| --- | --- |
| signal、memo、effect、store | 上游实现；支持函数形式的派生可写状态、draft setter、异步 memo 与 async iterable |
| action、optimistic signal/store | 上游实现；已验证立即显示、成功提交、失败回滚与原生绑定联动 |
| projection、reconcile、deep、snapshot | 上游实现；投影与深层状态可进入现有 JSON 绑定 |
| owner、root、cleanup、settled、reaction、外部 source | 直接转出上游公开 API；沿用同一响应式引擎；不重写调度器。`createRoot`/`createOwner`/`runWithOwner`/`isDisposed`、`createRenderEffect`/`createTrackedEffect`/`createReaction`、`untrack`、`mapArray`、`flatten` 已在页面里验证行为；`@solidjs/signals` 独有的公开导出（`ContextNotFoundError`、`NoOwnerError`、`getContext`、`setContext`、`storePath` 等）亦纳入共享 vendor；`enableExternalSource`、`affects`、`markRaw` 等其余转出项只核对了导出存在 |
| props 与 Context | getter props、`merge`、`omit`、`children().toArray()`、`<Context value={...}>`、`useContext` |
| 函数组件与 JSX | 成员组件 `<UI.Label />`、多 children、Fragment、组件 props 展开；Fragment 表达式保持惰性 |
| 控制流 | Show、For 三种身份模式、Switch/Match、Repeat；使用上游实现 |
| Loading、Errored、Reveal | 对不透明 WXML 记录预读就绪状态，复用上游边界；包含 reset、`Loading on`、保留旧内容与三种 reveal order/collapsed |
| lazy | Promise 模块、命名导出、preload；静态动态导入会被当前 bundler 打入包内，不代表微信分包加载 |
| refresh、until、resolve、latest、isPending | 使用上游异步协议；已验证刷新、等待、流式结果和过期结果丢弃 |
| 原生组件的属性 | 每个属性在第一次被追踪读取时才建立自己的 signal：只读某个属性的 memo/effect 不随其他属性变化重跑，内容相同的重复更新不触发；未追踪的读取（事件回调、setup 顶层）直接取当前值。已验证 memo、effect、`createOptimistic` + `action`、`Loading` 在原生组件内联动 |
| keyed 原生行列表 | `keyed={row => row.id}` 的单属性原生行编译为列表绑定；数据源可以是 signal、store（draft、`reconcile`）、projection、异步 memo。未就绪时走 `Loading`，非数组、缺 key、key 重复在 `Errored` 内进入 fallback 并可恢复，边界外报告错误并保留上次列表 |
| 原生属性展开与事件 | 有限静态属性集合的响应式展开；支持 `on*`（`bind*`）与 `catch*`（`catch*` 阻止冒泡）；回调替换/移除保持事件 ID，卸载后旧 ID 失效 |
| DEV、OBSERVE、attribution | development / observe 构建条件；诊断子路径共享 vendor，编译器向 `createComponent` 注入组件名与源码位置，事件派发包裹 `OBSERVE.attribution.withInteraction`；普通生产构建零开销 |
| refresh runtime | 支持 `solid-js/refresh` 子路径共享运行时；生产下遵循上游惰性空实现。watch 尚未自动注入 HMR wrapper 或连接热更新传输 |

公开导出清单由[运行时契约测试](../tests/tsx-runtime-usage.test.mjs)读取已锁定包的 `.d.ts` 自动核对，同时核对包根类型和实际 vendor 导出。清单核对证明可用入口；[组合行为测试](../tests/solid2.test.mjs)验证渲染联动，不能把所有导出存在理解为所有排列组合都已真机验收。

推荐从 `solid-js` 导入标准 API，从 `solid-mini` 导入微信 hooks（从 `solid-mini` 导入 `For`/`Show` 同样享有编译器快路径下沉）。包根也转出非 DOM 核心 API；`ComponentProps<T>` 同时支持提取内置原生标签属性（如 `ComponentProps<'button'>`）、Solid 函数组件参数（`ComponentProps<typeof Child>`）以及原生属性声明（`ComponentProps<{ value: NumberConstructor }>`）。标准类型别名 `SolidComponentProps` 亦可使用。JSX 原生类型从 `solid-mini/jsx-runtime` 导入。

## 异步、错误与重新加载

```tsx
import { createMemo, createSignal, Errored, Loading } from 'solid-js';

export default function RemotePage() {
  const [version, setVersion] = createSignal(0);
  const message = createMemo(async () => {
    const current = version();
    // 替换为自己的 Promise 数据请求；计算保持无副作用。
    return `响应 ${current}`;
  });
  return <view>
    <button onTap={() => setVersion(n => n + 1)}>重新请求</button>
    <Errored fallback={(error, reset) => <view>
      <text>{String(error())}</text>
      <button onTap={reset}>重试渲染</button>
    </view>}>
      <Loading on={version()} fallback={<text>加载中</text>}>
        <text>{message()}</text>
      </Loading>
    </Errored>
  </view>;
}
```

`Errored` 的 error 参数是 accessor，读取 `error()`。reset 重试边界，不会自动重新请求一个已拒绝且未失效的 Promise；需要改变请求依赖或 `refresh(resource)`。事件回调、网络回调和 action 返回的 Promise 拒绝仍需调用者处理，渲染边界不负责捕获任意异步回调。

`Loading` 默认在后续请求期间保留已显示内容；设置 `on` 可在指定依赖变化时重新显示 fallback。`isPending(resource)` 的初始未就绪读取会参与挂起，应放在 `Loading` 内；初始 loading 和已有值后的 pending 是两种状态。`until` 等待 truthy 值，`resolve` 等待就绪值，二者不是同一条件。

边界内读取的 getter/JSX 表达式应是纯计算。适配器会在提交原生视图前检查绑定和子树是否就绪；业务副作用放在 effect/apply、onSettled 或事件中。边界外继续保留原有绑定错误隔离，不把某个 JSON 字段错误升级成整个应用停止。

## 乐观提交

```tsx
import { action, createOptimistic, createSignal } from 'solid-js';

// 在组件作用域内建立状态。
const [saved, setSaved] = createSignal('原值');
const [visible, setVisible] = createOptimistic(() => saved());
const save = action(function* (value: string) {
  setVisible(value);
  yield persist(value); // 自己的异步接口，失败时不提交 canonical 状态。
  setSaved(value);
});
// <text>{visible()}</text>
// <button onTap={() => { void save('新值').catch(reportError); }}>保存</button>
```

generator action 的 yield 保留上游 action 事务语义；成功时更新 canonical 状态，失败由上游回滚 optimistic 覆盖层。`persist`、`reportError` 是业务提供的函数。不要通过 effect 把乐观值反向同步回 canonical 状态。

## JSX 展开需要知道的事

逻辑组件 props 展开使用上游 `merge`，保留 getter 和源顺序；后面的已定义值覆盖前面的值，`undefined` 遵循上游 merge 的回退语义。多个 children 以独立子项传入，JSX 注释不计作 children。

WXML 的属性名必须在构建时存在，原生展开需要**可推导的有限属性集合**：

```tsx
import type { MiniEvent } from 'solid-mini';

type ButtonProps = {
  id?: string;
  disabled?: boolean;
  onTap?: (event: MiniEvent) => unknown;
};
const Button = (props: ButtonProps) => <button {...props}>确定</button>;
```

可用对象字面量、函数返回类型、可选属性、联合类型以及导入的具体类型。`any`、`unknown`、`Record<string, ...>`、字符串索引签名无法生成确定的 WXML 属性名，编译报错。若从 `ComponentProps<'button'>` 这类内置标签类型衍生展开对象，需用 `Pick<ComponentProps<'button'>, 'disabled' | 'catchTap'>` 收缩为有限属性集合（去掉 `data-*` 索引签名与 `children`，且同一事件在展开类型中至多保留 `on*` 或 `catch*` 其一；若需要在展开后切换冒泡语义，可在展开后显式写 `<button {...props} catchTap={fn} />` 覆盖）。构建时能确定的集合之外，运行时若出现额外可枚举属性也会报错，不静默丢弃。`children` 用嵌套 JSX 转发；不要将它混入原生属性展开，可先用 `omit(props, 'children')`。`<VirtualFor>` 属于纯编译期窗口语法：`itemHeight`/`height`/`overscan` 须为数字字面量，行体须为嵌套单参数箭头表达式，不支持 props 展开或行内事件。

原生 `class` / `style` 仍是字符串；原生属性遵循微信的小写和连字符命名。DOM 的 style 对象、classList、ref、directive、Portal、网页元素和 DOM 事件语义不适用于 WXML。逻辑组件上的 ref 是普通业务 prop，并非 DOM 引用。

## 诊断构建

```js
export default {
  root: import.meta.dirname,
  outdir: 'miniprogram',
  observe: true,
  // development: true, // 与 observe 二选一；默认两者均 false。
  pages: { 'pages/home/index': { entry: 'src/home.tsx' } },
};
```

`buildRuntime`、`buildPage`、`buildApp` 和 watch 配置接受 `observe`。`solid-js/attribution`、`@solidjs/signals/attribution`、`solid-js/refresh` 与 App/页面/bridge 共享引擎。不要自行打包第二份 Solid；原始 Node 导入遵循上游 server 条件，微信构建明确选择 browser client。

## 排除项与验收状态

- SSR、流式 HTML、hydration、服务端函数/请求上下文、Web renderer 及其 DOM API 不在目标范围。
- 微信分包和自动 HMR 不做。`lazy` 和 refresh API 的存在不代表这两项已经实现。业务公共 chunk 和正式发布也没有。
- JSON 数据、setData 大小、原生标签/属性和生命周期继续受[使用指南](usage.md)约束。`onSettled`、`flush` 不等于微信视图完成。
- 2026-11-10 性能改造（固定根由 WXML 绘制、keyed 行列表绑定、惰性属性 signal）后的检查是 Node VM。2026-11-26 升到 2.0.4 后 `npm run check` 为开发/默认各 152 项。正式性能封签和真机复测的排期已经结束，旧测量不能改写成这次的结果。
- 历史安卓快速输入丢字和旧 INPUT LAB 闪退的排查已经结束。原报告里的失败保留。eager 根、文字位、相等属性和 keyed 行坏数据维持当前实现。

复现：`npm run check`。主要证据：[组合契约](../tests/solid2.test.mjs)、[API/共享引擎/诊断构建](../tests/tsx-runtime-usage.test.mjs)、[JSX 类型正反例](../tests/tsx-types.tsx)、[编译约束](../tests/tsx.test.mjs)。
