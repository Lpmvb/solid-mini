# Solid Mini TSX 基准

Node 逻辑层对比：生产构建，真实 JSON 编码/解析与模拟 `setData` callback，不含微信跨线程、WXML 渲染、真机、内存与完整首屏。当前仓库仅保留 TSX benchmark 入口 `benchmarks/run-tsx.mjs`；旧的手写 WXML `definePage({ data })`、`bindList` 与适配器对比基准已随手写模式一起移除。

历史跑批归档已清理；以下口径描述当前入口，不代表当前源码的复测结果。复跑只写新的运行目录 `benchmarks/results/tsx-runs/<run>/`（已加入 `.gitignore`，不进入版本库）。

## 运行方式

```sh
npm ci
npm run benchmark:tsx
```

- `benchmark:tsx`：`benchmarks/run-tsx.mjs`，Node VM 中比较手写原生路径与 TSX `For` + `createList` 模板元数据的工作负载，并统计应用产物体积。

入口在测量前后校验输入源码、benchmark 文件与构建产物的 SHA-256。运行 id 不复用，结果目录不存在时才会写入。

## TSX 性能与体积

`npm run benchmark:tsx` 在 Node VM 中比较 native 手写路径与 TSX `For` + 模板元数据，并统计应用产物与 gzip。计时含模块求值、初始化、编码与同步 mock callback，不代表微信 WXML 首屏或设备冷启动。TSX 保留模板元数据；更新按变化的属性/文本叶字段提交，模板路径的额外字节如实保留。

## 边界与验证

Node 测试包含响应式调度、JSON 桥接和通用回调栅栏，未执行 WXML 树构建或渲染；固定 fixture 的初始化、重置和最终状态校验在计时之外，数据生成与 concat 在计时内。`npm run check` 覆盖运行时、TSX 与所有示例构建回归。
