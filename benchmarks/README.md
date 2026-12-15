# Solid Mini benchmarks

当前保留一个 TSX Node 基准入口，均需先 `npm ci`：

```sh
npm run benchmark:tsx
```

- `benchmark:tsx`（`run-tsx.mjs`）：Node VM 中 native 手写路径与 TSX `For` + `createList` 模板元数据的工作负载对比，并统计应用产物体积。

每个入口写入新的 `benchmarks/results/tsx-runs/<run>/` 目录（已加入 `.gitignore`），并在测量前后校验源码、benchmark 文件与构建产物的 SHA-256。手写 WXML 模式及依赖它的 Vue Mini / 公开 `bindList` 对比基准已移除；需要时从 git 历史取回。详细口径见 [docs/benchmark.md](../docs/benchmark.md)。
