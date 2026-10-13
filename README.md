# Solid Mini

使用 **Solid 2 响应式 + 原生 WXML/WXSS** 开发微信小程序的第一阶段原型，参考 [Vue Mini](https://github.com/vue-mini/vue-mini) 的逻辑层桥接方式。

当前固定 `@solidjs/signals@2.0.0-rc.14`，这是 Solid 2 的 RC 响应式核心。没有引入 DOM renderer；没有实现 JSX/TSX 编译器；包尚未发布。版本和源码调研见 [docs/research.md](docs/research.md)。

## 运行示例

构建环境 Node >=22.12.0；已在 Node 24.21.0 验证。

```sh
npm ci
npm run check
```

在微信开发者工具中导入 `examples/counter/`。`project.config.json` 的 `miniprogramRoot` 指向生成的 `miniprogram/`，AppID 默认游客模式，可替换为自己的 AppID。后续修改源码后运行 `npm run build:example`。

示例包含计数器、派生值、页面 hooks、组件 properties 更新、嵌套 store 和声明列表（`createList`）。

示例构建将运行时打包为一份 `vendor/solid-mini.js`，页面和组件使用相对 CommonJS 引用共享它。打包文件提供 Promise 微任务回退；自建打包链时同样要保证 `queueMicrotask` 可用。这个脚本是示例构建器，没有 watch、分包、业务共享模块提取等完整应用构建功能。

## 页面

`pages/index/index.ts`：

```ts
import { definePage, createSignal, createMemo, onShow, onCleanup } from 'solid-mini';

definePage(query => {
  const [count, setCount] = createSignal(0);
  const double = createMemo(() => count() * 2);

  onShow(() => { console.log('页面显示'); });
  // 在 setup 注册资源清理；定时器回调内写 signal。
  const timer = setInterval(() => { setCount(n => n + 1); }, 1000);
  onCleanup(() => { clearInterval(timer); });

  return {
    data: { count, double },
    methods: { increment() { setCount(n => n + 1); } },
  };
});
```

同目录的 `index.wxml`：

```xml
<view>计数：{{count}}；两倍：{{double}}</view>
<button bindtap="increment">增加</button>
```

- `data` 的每个值必须是 accessor，包括常量：`title: () => '标题'`。
- `methods` 是原生事件方法，接收微信原始事件参数，普通函数的 `this` 指向当前实例。
- setup 每次页面 `onLoad` 执行一次，query 是原生页面参数。页面实例各自拥有独立 root。
- `useInstance()` 可在 setup 内获取原生实例。生命周期 hooks 必须在 setup 中同步注册。
- WXML、WXSS、页面 JSON 保留微信原生写法。

## 组件

```ts
import { defineComponent, createSignal, createMemo } from 'solid-mini';

defineComponent({
  properties: { step: { type: Number, value: 1 } },
  setup(props) {
    const [count, setCount] = createSignal(0);
    const hint = createMemo(() => `步长 ${props.step}`);
    return {
      data: { count, hint },
      methods: { increment() { setCount(n => n + props.step); } },
    };
  },
});
```

组件 JSON 仍需 `{ "component": true }`，引用方配置 `usingComponents`。`properties` 支持微信的构造器简写或 `{ type, value, optionalTypes }`；其他组件配置通过 `options` 传入。

`props` 的顶层属性是只读响应式 getter，更新 properties 不会重跑 setup。**不要在 setup 顶层解构 `props`**，需要在 accessor/memo 中读取 `props.step`。嵌套对象不会深度冻结，不要在组件中修改传入对象；Object/Array 属性的类型在这个原型中为通用对象/数组。

## 列表

业务只声明稳定 key 和需要展示的字段，行状态、订阅、字段补丁、确认缓存和清理都由框架维护：

```ts
import { definePage, createList } from 'solid-mini';

definePage(() => {
  const todos = createList(
    [{ id: 1, text: '用 Solid 2 写逻辑', done: false }],
    { key: 'id', fields: ['text', 'done'] },
  );
  let nextId = 2;

  return {
    lists: { items: todos },
    methods: {
      add() {
        const id = nextId++;
        todos.append({ id, text: `任务 ${id}`, done: false });
      },
      toggle(event: MiniEvent) {
        todos.update(Number(event.currentTarget.dataset.id), todo => ({ done: !todo.done }));
      },
      remove(event: MiniEvent) {
        todos.remove(Number(event.currentTarget.dataset.id));
      },
    },
  };
});
```

`lists` 的键就是 WXML 中的数据名，按普通数组使用：

```xml
<view wx:for="{{items}}" wx:key="id">
  <text>{{item.text}}</text>
</view>
```

- `createList(initial, { key, fields })` 由框架持有每行独立 store 与 key 索引。业务不再维护平行数组、下标映射、setter 和每行 effect。
- `bindList(source, { key, fields })` 用于已有的响应式列表，例如 `bindList(() => store.rows, { key: 'id', fields: ['text', 'done'] })`。状态结构仍归业务，框架只接管订阅与输出。
- `update(key, patch)` 接受对象或函数补丁，返回该 key 是否存在。函数补丁在同一 flush 内可见 pending 写入；返回的补丁先整体校验再应用，校验失败不会留下半个写入。key 不能通过 `update` 修改，改 key 用 `replace`。
- `fields` 之外的字段不会进入 WXML。只有 key 与字段能表示为微信路径时才走行级补丁；重复 key 或非法字段名按整列表提交。
- 追加、删除、清空、重排、替换先整列表回退，后续单行修改重新回到字段补丁。结构提交会让旧子路径的确认缓存失效，避免用过期下标确认新列表。
- 行 effect 报错时停止参与补丁并上报 `onError`；原生提交失败会失效子路径确认缓存，下一次用整列表修复。反向更新、迟到 callback、卸载清理与普通 `data` 共用同一个桥接，一次最多一个在途请求。

`data` 与 `lists` 可以同时使用，同一轮 flush 的初始数据合并为一次 `setData`。绑定名、`lists` 名、方法名和组件 property 之间不允许重名。

## 响应式和生命周期约定

导出 `createSignal`、`createMemo`、`createEffect`、`createStore`、`createRoot`、`onCleanup`、`onSettled`、`getOwner`、`runWithOwner`、`untrack`、`flush`，以及相应 accessor/setter 类型。

这套 API 遵循 Solid **2**：

```ts
createEffect(
  () => count(),                    // compute：收集依赖
  value => { console.log(value); }, // apply：副作用，返回 void 或 cleanup
);
setCount(n => n + 1);
// 默认等待微任务提交；此处 count() 仍是已提交旧值。
```

`createStore` 使用 draft setter：`setStore(draft => { draft.user.name = '新名字'; })`。传递 `data: { user: () => store.user }` 即可跟踪深层变化；各 binding 独立追踪，store 使用 Solid 的 `deep()` 获取追踪式快照，再完成 JSON 校验和复制。没有共同依赖的 binding 不会因其他字段更新而重读。

可用 hooks：

| Hook | 页面 | 组件 |
| --- | --- | --- |
| `onLoad(query)` | onLoad | — |
| `onReady()` | onReady | lifetimes.ready |
| `onShow()` / `onHide()` | onShow / onHide | pageLifetimes.show / hide |
| `onUnload()` | onUnload | — |
| `onAttached()` / `onDetached()` | — | lifetimes.attached / detached |

页面卸载、组件 detached 后，root、effects 和 setup 注册的 cleanup 一并清理。事件和普通生命周期 hooks 在 unowned 环境执行，可以写 signal；这些回调不是创建长期订阅的作用域。`onSettled` 表示 Solid 图稳定，**不表示微信视图已渲染完成**。`flush()` 同样不会等待微信的 setData callback。

首屏 data 在 Solid 首次 effect 的微任务提交后同步，不保证在 `onLoad` 返回前就可读取。直接修改 `this.data` / 调用原生 setData 改写已绑定的字段会绕过桥接缓存；这些字段由 `data` 中的 accessor 管理。

## 数据同步与边界

普通 `data` 绑定按顶层 binding 比较 JSON 快照，只发送变化的字段；声明的列表在此之上做行级字段路径补丁（`items[2].text`）。两条路径共用同一个桥接队列，同一 Solid flush 中变化的 binding 与列表合并提交。一次最多保留一个进行中的 `setData`，等待 callback 时为各变化字段保留最新快照，包括恢复原值的更新。卸载会丢弃待发送状态，迟到 callback 不会继续发送。

单个 binding 的数据错误进入 `onError`，其他有效 binding 仍能更新。原生提交失败后保留未确认字段，等后续更新再尝试；不会立即循环重试。重复 callback 或抛错提交的迟到 callback 不会确认后续请求。

数据仅接受普通 JSON 对象、数组、字符串、布尔值、有限数值和 null；undefined 转为 null。函数、BigInt、Date、类实例、循环引用会报错。顶层 binding 必须是合法标识符；方法不得覆盖原生成员，禁止危险原型键。异步同步错误进入可选 `onError`，默认使用 `console.error`；初次 setup 或配置错误同步抛出。微信单次 setData 大小限制仍适用，目前没有自动拆包。

当前未实现 App 组合式 API、分享/滚动等全部页面 hooks、provide/inject、微信视图完成后的 nextTick、跨模块业务代码拆包、JSX/TSX。这些都不影响本示例覆盖的页面和组件桥接，但完整框架需要继续扩展。

## 验证

`npm run check` 包含：

1. 严格 TypeScript 类型检查、声明文件生成，以及 `tests/list-types.ts` 的列表 API 正向与负向类型用例。
2. 45 个使用真实 Solid 2 开发构建的 Node 测试：25 项运行时回归（批处理、memo、深层 store、properties、实例隔离、owner、卸载、错误恢复、setData 延迟与反向更新、独立绑定、相同 JSON、迟到失败回调）加 20 项声明列表测试（初始合并提交、单行字段读取与补丁、结构提交覆盖旧路径、迟到与失败 callback、行替换、重复 key 回退、非法输入、卸载清理、确定性随机操作重放）。同一测试集在生产构建下也通过。
3. 示例类型检查与原生 JS/WXML/JSON/WXSS 构建；示例首页使用 `createList` 与 `lists` 声明。
4. 无 DOM、无原生 queueMicrotask 的 VM 冒烟测试，加载实际 CommonJS 产物并操作页面、组件和声明列表。

**微信 benchmark 的功能渲染和真实点击验证通过，稳定性尚未验收。** 两轮九组各通过 264 次模型/实际 WXML 节点检查、75 次更新；10 次鼠标点击验证选中、取消和失效券不可选。覆盖金额 properties 更新、条件挂载、页面重开及原生 callback 完成。首轮有控制台错误；复跑抽查没有新增错误，但采样完成后工具 AppService 非正常退出并重载，原因未定位。详见 [渲染报告](benchmarks/results/wechat-render/README.md)。环境为 Stable 2.01.2510290 / 基础库 3.16.2，未做真机或多基础库验收；共享模板仍有金额与日期重叠的排版问题。这轮验证针对当时的生产运行时和两个固定形状实验 adapter。

**公开声明列表 API 另有独立模拟器验证。** `native` 全量对照与 `solid-list` 两页逐步对照业务模型、查询真实 WXML 节点，并逐字记录每次页面级 `setData` 的 key：12 行夹具的单项更新是 `listData[0].amount` / 25 B，1000 行单项更新 17 (17–18) ms / 24 B，对 native 整列表 80 (67–132) ms / 106772 B；1000 行改全部 99 (85–108) ms / 25639 B（1000 条行路径、1 次提交），慢于 native 的 84 (67–88) ms。每格 3 个样本，只覆盖模拟器，详见 [模拟器报告](benchmarks/results/wechat-list/README.md)。

## 与 Vue Mini 的性能对比

已实现 Native / Vue Mini / Solid Mini 同场景 benchmark，包含双列表、深层更新、局部组件和背压验证。归档优化后的 12 个列表操作场景中，Solid Mini 的 Node 中位数均低于同轮 Vue Mini；标记切换仍略慢。新增 [微信模拟器实测](benchmarks/results/wechat-render/README.md) 单独记录端到端 callback 时间，每场景 3 个样本，不能把 Node 优势直接推广为微信或真机排名。见 [对比结论](docs/benchmark.md)、[优化前后](benchmarks/results/optimization.md)、[完整实测表](benchmarks/results/node.md) 与 [复跑方法](benchmarks/README.md)。

本页表格保留所链接测量的原始数值；运行时、入口与归档的当前关系见 [性能证据现状](.agents/docs/evidence-status.md)。复跑另开运行目录；`npm run benchmark:audit` 可核对输入覆盖与漂移，哈希匹配也不等于重新测量。

后续优化从局部变化的必要工作量出发，独立测量订阅/快照、复制、编码与模拟传输；诊断与建议见 [性能模型](docs/performance-model.md)，可用 `npm run benchmark:profile` 复跑。

补测的 [扩展三方对比](benchmarks/results/scaling.md) 包含 100/1000/5000 条单项修改及原生路径补丁参照，使用 `npm run benchmark:scaling` 复跑。路径组仅实现明确位置的单项修改，与三方整列表策略分开记录。

进一步的 [性能边界与框架设计](docs/performance-frontier.md) 用独立实验对比行投影、独立行状态、数值列和具有合并能力的原生基线，并说明哪些优化可由框架封装、哪些需要业务约定。885 个 Node 采样通过最终状态与补丁重放校验；数值列对应微信模板已补齐并验证。这些实验自身仍只支持固定列表，不作为公开 API；不能据此宣称全面超过 Vue Mini 或最佳原生。复跑：`npm run benchmark:projection:verify`、`npm run benchmark:projection`、`npm run benchmark:render`。

其中固定列表的行投影已经收进公开运行时，成为 `createList` / `bindList`：业务声明 key 与展示字段，框架维护行订阅、字段路径补丁、确认缓存、结构回退与清理。紧凑数值列仍是实验原型，密集批量入口与 TSX 编译器尚未实现。

## 声明列表 API 的 Node 对比

[public-list.md](benchmarks/results/public-list.md)（`npm run benchmark:list`）用与前述三方对比相同的场景和采样方法，单独测量公开 API。每格为中位数 `ms / UTF-8 字节 / setData 次数`：

| 场景 | Native 整列表 | Vue Mini | Solid 通用 data（归档） | `solid-list` | Native 路径合并 |
|---|---:|---:|---:|---:|---:|
| 100 条改单项 | 0.093 / 10600 / 1 | 0.702 / 10600 / 1 | 0.332 / 10600 / 1 | 0.049 / 25 / 1 | 0.021 / 25 / 1 |
| 1000 条改单项 | 0.694 / 106772 / 1 | 7.425 / 106772 / 1 | 3.012 / 106772 / 1 | 0.095 / 24 / 1 | 0.028 / 24 / 1 |
| 5000 条改单项 | 3.625 / 537882 / 1 | 46.396 / 537882 / 1 | 18.071 / 537882 / 1 | 0.149 / 25 / 1 | 0.054 / 25 / 1 |
| 1000 条改全部 | 0.752 / 106806 / 1 | 9.001 / 106806 / 1 | 6.423 / 106806 / 1 | 10.593 / 25639 / 1 | — |
| 追加 100 条到 1000 | 0.877 / 117532 / 1 | 10.112 / 117532 / 1 | 4.257 / 117532 / 1 | 2.710 / 117532 / 1 | — |
| 1000 条删一项 | 0.713 / 106669 / 1 | 9.912 / 106669 / 1 | 4.171 / 106669 / 1 | 2.096 / 106669 / 1 | — |
| 1000 条清空 | 0.028 / 15 / 1 | 0.916 / 15 / 1 | 0.235 / 15 / 1 | 0.556 / 15 / 1 | — |
| 5000 条两份只改标记 | 0.062 / 14 / 1 | 0.137 / 14 / 1 | 0.147 / 14 / 1 | 0.119 / 14 / 1 | — |
| 同一 flush 改 20 行 | 15.103 / 2135459 / 20 | 7.731 / 106773 / 1 | 3.213 / 106773 / 1 | 0.216 / 25 / 1 | 0.042 / 25 / 1 |
| 分轮改 20 行，暂扣 callback | 15.631 / 2135459 / 20 | 179.242 / 2135459 / 20 | 42.049 / 213545 / 2 | 0.850 / 49 / 2 | 0.380 / 49 / 2 |

初始化列表并安装订阅的中位数（含 JSON mock 和调度栅栏，不是冷启动）：1000 行为 Native 0.784 / Vue 8.283 / Solid 2.976 / `solid-list` 5.367 / Native 路径合并 0.798；5000 行为 3.905 / 43.303 / 16.598 / 33.878 / 4.022。

结论要分场景读：稀疏行修改把补丁从 106772 B 降到 24 B，100/1000/5000 行的 `solid-list` 都快于同轮 Native 整列表、Vue Mini 和 Solid 通用 data；Native 路径合并参照仍更快（分别为 0.021/0.028/0.054 ms，对 `solid-list` 的 0.049/0.095/0.149 ms）。密集改全部、结构操作和初始化仍是 Native 整列表更快，`solid-list` 在 1000 行改全部时 10.593 ms，慢于 Native 的 0.752 ms。原因是声明列表保留行对象视图契约，密集更新仍要运行每一行的 effect 并读取每个声明字段；紧凑数值列和跳过逐行计算的批量入口尚未进入公开运行时。这些数字全部来自 Node 逻辑层、真实 JSON 编码解析和模拟 callback，不含微信跨线程、WXML 渲染、真机、内存与完整首屏。同一 API 已在 [微信模拟器](benchmarks/results/wechat-list/README.md) 独立复核：补丁形态与上表一致（1000 行改单项 24 B、改全部 25639 B 且为 1 次提交），1000 行改单项中位数 17 ms，改全部 99 ms 慢于 native 84 ms；真机仍未测。

## 第二阶段 TSX

两条路线共用 signal → binding → setData 的逻辑层。后续编译器可以把：

```tsx
<text>{count()}</text>
<button onTap={increment}>增加</button>
```

生成 `data` accessor、`methods` 及相应 WXML，让业务方免写桥接声明。

但完整 Solid TSX 还要处理组件 owner、响应式 props、children/slot、条件挂载、列表身份与资源清理；这些可能需要扩展当前运行时。先冻结上述公共绑定接口，再依次实现原生标签/表达式/事件、受限条件与列表、函数组件语义。默认 Solid Web JSX 编译产物不能直接用于小程序。
