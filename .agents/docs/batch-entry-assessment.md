# 批量入口公开化评估

2026-10-14 AI 核对；这是兼容性评估与建议，不是人工已接受的 API 设计。

## 当前结论

实验 `createBatchList` 的收益依赖“显式写入口、标量展示字段、在行投影前掌握变化元数据”。它不能直接替换或加入当前 `createList` / `bindList` / `lists`。原型的性能与行为证据成立，但公开化的兼容、类型和生命周期门槛仍未满足；当前保持在 `benchmarks/experimental/`。

## 已核对的能力差异

| 契约 | 当前公开 API | 批量原型 | 公开化需要补齐 |
| --- | --- | --- | --- |
| 数据与读取 | `createList.rows` 是响应式 accessor，保留按 key 的行 store；`bindList` 可投影外部响应式来源 | `rows()` 每次组装值快照，无行 store 或外部来源订阅 | 明确是扩展现有响应式能力，还是新增独立标量 API；不能把快照读取当作等价 accessor |
| 字段 | 展示字段可为嵌套 JSON，深层变化会追踪，未展示字段也可保留在模型中 | 只保存声明字段的有限数值、字符串、布尔与 null；对象/数组被拒绝 | 接受范围、未展示字段和嵌套修改必须有明确契约及类型 |
| 初始提交 | `lists` 在宿主初次绑定时通过共享 bridge 提交，并与其他绑定协调 | 构造函数预置确认值，不发送初始视图；benchmark adapter 另行安装 | 不能要求业务手工搬运首次视图；需要 bridge 集成及首次在途更新测试 |
| 宿主协调 | 同一宿主的 `data` 与多个列表共享一个在途请求栅栏 | 原型直接持有 `host.setData`，仅保证自身单请求 | 多列表、标量和批量同时变化仍须保持宿主级栅栏及独立确认 |
| 生命周期 | owner 与宿主卸载自动释放；晚到 callback、保留方法引用失效 | 调用者显式 `dispose()`；`rows()` 在释放后抛错 | 接入页面/组件生命周期，固定释放后读写的契约，不能把手工清理转嫁给业务 |
| 写入 | `update` 的未知 key 返回 false；单次 patch 原子校验；功能 patch 看到尚未 flush 的写入 | 未知 key 抛错；整个 batch 先暂存再验证，全部成功才落地 | 批量的返回值、失败范围、重复 key 的组合与旧方法兼容性须明确 |
| 结构 | 公开 `replace` 可复用同 key 的 store；外部列表也可触发结构回退 | 结构替换重建内部标量记录并整表提交 | 行身份与订阅语义不能被性能路径破坏 |
| 类型与声明 | 泛型 `ListState`、只读行、key 类型限制、`ListBinding` 品牌；能进入 `definePage` / `defineComponent` 的 `lists` | benchmark JS 对象，不属于公开声明品牌，没有发布类型 | 泛型、推断、非法字段拒绝、声明注册、组件属性与包体积都需验收 |
| 策略 | 公开接口当前没有自动密度阈值 | 默认 sparse；显式注入成本或决策函数才选 whole | 保留显式策略；跨 schema/设备校准前不能固化百分比 |

来源：

- [公开列表实现](../../src/list.ts)，尤其 `ListState` / `createList` / `checkList` / `connectList`。
- [原型实现](../../benchmarks/experimental/batch-list.mjs)，尤其 `primitive` / `write` / `rows` / `dispose`。
- [公开列表回归](../../tests/list.test.mjs)：深层字段、共享首次提交、同 key 替换、错误恢复、组件与卸载。
- [公开类型验证](../../tests/list-types.ts)：嵌套字段、只读行、key 与声明边界。
- [原型 21 项回归](../../benchmarks/tests/batch-list.test.mjs)：行投影前选策略、批量原子性、背压、反向更新、结构与释放。
- [Node 720 样本](../../benchmarks/results/batch-list-runs/2026-10-13T15-55-42-562Z-84940274/README.md) 与 [微信密度样本](../../benchmarks/results/wechat-density-runs/2026-10-13T16-52-30-231Z-a36a8998/README.md)。这些是各自能力范围的测量，不是等功能替换证明。

## 可复现的兼容性检查

在仓库根目录先执行 `npm run build`，再执行以下命令。检查的是嵌套 JSON、初始提交、保留的读取结果、未知 key 和声明品牌；不产生性能测量。

```sh
node --conditions=development --input-type=module <<'JS'
import assert from 'node:assert/strict';
import { flush } from '@solidjs/signals';
import { createBatchList } from './benchmarks/experimental/batch-list.mjs';
import { createList } from './dist/index.js';
import { checkList } from './dist/list.js';
const host = { calls: [], setData(patch, callback) { this.calls.push(patch); callback?.(); } };
assert.throws(() => createBatchList(host, {
  rows: [{ id: 1, info: { label: 'A' } }], key: 'id', fields: ['info'],
}), /JSON scalar/);
const prototype = createBatchList(host, {
  rows: [{ id: 1, amount: 10 }], key: 'id', fields: ['amount'],
});
assert.equal(host.calls.length, 0);
assert.throws(() => checkList(prototype), /must come from/);
const saved = prototype.rows();
prototype.update(1, { amount: 11 }); flush();
assert.equal(saved[0].amount, 10);
assert.equal(prototype.rows()[0].amount, 11);
assert.throws(() => prototype.update(2, { amount: 20 }), /Unknown list key/);
const existing = createList([{ id: 1, amount: 10, info: { label: 'A' } }], {
  key: 'id', fields: ['amount', 'info'],
});
checkList(existing);
assert.equal(existing.update(2, { amount: 20 }), false);
assert.equal(existing.update(1, { info: { label: 'B' } }), true);
prototype.dispose();
console.log('Batch prototype compatibility gaps verified.');
JS
```

## 实现路径与验收

以下是 AI 比较的候选路径，未经人工选定：

- 在 `createList` 上增加批量写方法，可保留现有行 store，但单纯循环调用 `update()` 仍会付逐行追踪与投影成本，不能直接承诺原型收益。必须把显式变化元数据带入投影前的策略选择，同时覆盖旧写入口与嵌套字段。
- 新增独立标量批量声明，较接近原型的成本模型，但会扩大公开概念，并保留与现有行 accessor 的能力差异。必须接入共享 bridge、首次绑定、owner 清理和品牌/类型检查。
- 在现有绑定内部自动截获任意变化，兼容面最宽，却不能从“显式写入的元数据”推导任意外部响应式修改的成本；需要另行验证变化收集成本，不能用原型结果代替。

无论选择哪条路径，都需要：明确能力与返回值契约；公开类型和声明验证；共享首次提交/多 channel/背压/错误恢复/卸载测试；同能力 Node 与真实 WXML 对照；业务与保留导出包体积；文档示例。真实输入、设备与自动阈值仍遵循 [工作清单](work-plan.md) 的独立门槛。
