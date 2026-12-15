# Solid Mini 与 Vue Mini 基准对比

Node 逻辑层对比：生产构建，真实 JSON 编码/解析与模拟 `setData` callback，不含微信跨线程、WXML 渲染、真机、内存与完整首屏。对照 `@vue-mini/core@1.2.16` 与上游风格的 Native 全列表更新。

历史跑批归档已清理；以下数值仅保留当时的测量结论，不代表当前源码的复测结果。复跑只写新的运行目录 `benchmarks/results/<kind>-runs/<run>/`（已加入 `.gitignore`，不进入版本库）。

## 运行方式

```sh
npm ci
npm run benchmark:list
npm run benchmark:tsx
npm run benchmark:scaling
```

- `benchmark:list`：`benchmarks/run-list.mjs`，公开 `createList` / `bindList` 与 Native、Vue Mini、Solid Mini、Native 路径合并对照。
- `benchmark:tsx`：`benchmarks/run-tsx.mjs`，Node VM 中 native / 公开绑定 / TSX 三组工作负载与应用产物体积。
- `benchmark:scaling`：`benchmarks/compare-scaling.mjs`，Native / Vue Mini / Solid Mini / Native 单字段路径的扩展规模对比。

每个入口在测量前后校验输入源码、adapter 与构建产物的 SHA-256。运行 id 不复用，结果目录不存在时才会写入。

## 扩展三方对比与原生路径基线

生产构建，每项 15 个样本（3 个独立进程，各预热 3 轮、采样 5 轮，顺序轮转）；Node + JSON mock，单位 ms。

| 场景 | Native 全列表 | Vue Mini | Solid Mini | Native 单字段路径 |
|---|---:|---:|---:|---:|
| 100 条改单项 | 0.084 | 0.629 | 0.303 | 0.018 |
| 1000 条改单项 | 0.679 | 6.703 | 2.680 | 0.022 |
| 5000 条改单项 | 3.358 | 42.116 | 15.886 | 0.037 |
| 1000 条改全部 | 0.717 | 7.968 | 5.379 | — |
| 1000 条删第一项 | 0.689 | 7.902 | 3.620 | — |
| 新增 100 × 10，后台 1000 | 4.408 | 42.842 | 20.029 | — |
| 仅改标记，两份 5000 条 | 0.061 | 0.091 | 0.100 | — |

正常更新中，Native、Vue、Solid 的调用次数和字节完全相同。Solid 单项修改走字段路径，字节可小于整表；Native 路径组只实现明确位置的单项修改（100/1000/5000 条分别发送 25/24/25 B，前三方为 10600/106772/537882 B），不是通用 diff 或已有运行时。

扣住回调的 20 次单项修改（1000 条）：Native/Vue 各 20 次 setData、2135459 B、最多 20 个在途；Solid 2 次、213545 B、最多 1 个在途。按提交量与最终状态比较，不按人为延迟的时间排名。

所有采样的 host 最终状态与仅重放 setData JSON 的独立 view 校验通过。亚毫秒差距受调度与 GC 影响，不能作普遍排名。

## 公开列表 API 的 Node 对比

`npm run benchmark:list` 用相同场景和采样方法单独测量公开 `createList` / `bindList`。当时每格为中位数 `ms / UTF-8 字节 / setData 次数`，结论：稀疏行修改把补丁从 106772 B 降到 24 B；密集改全部、结构操作与初始化仍整表回退，成本高于 Native 整列表。全部为 Node 逻辑层数据。

## TSX 性能与体积

`npm run benchmark:tsx` 在 Node VM 中比较 native 手写路径、公开 `createList` + 原生 WXML 与 TSX `For` + 模板元数据，并统计应用产物与 gzip。计时含模块求值、初始化、编码与同步 mock callback，不代表微信 WXML 首屏或设备冷启动。

## 边界与验证

Node 测试包含响应式调度、JSON 桥接和通用回调栅栏，未执行 WXML 树构建或渲染；固定 fixture 的初始化、重置和最终状态校验在计时之外，数据生成与 concat 在计时内。`npm run check` 覆盖运行时、列表、TSX 与示例构建回归。
