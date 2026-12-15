# Solid Mini benchmarks

三个 Node 基准入口，均需先 `npm ci`：

```sh
npm run benchmark:list
npm run benchmark:tsx
npm run benchmark:scaling
```

- `benchmark:list`（`run-list.mjs`）：公开 `createList` / `bindList` 与 Native、Vue Mini、Solid Mini、Native 路径合并的 Node 对比。
- `benchmark:tsx`（`run-tsx.mjs`）：Node VM 中 native / 公开绑定 / TSX 三组工作负载与应用产物体积。
- `benchmark:scaling`（`compare-scaling.mjs`）：Native / Vue Mini / Solid Mini / Native 单字段路径的 100/1000/5000 条扩展对比。

每个入口写入新的 `benchmarks/results/<kind>-runs/<run>/` 目录（已加入 `.gitignore`），并在测量前后校验源码、adapter 与构建产物的 SHA-256。历史跑批、微信模拟器与设备实验室脚本已删除；需要时从 git 历史取回。详细口径见 [docs/benchmark.md](../docs/benchmark.md)。
