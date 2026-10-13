# 基准证据现状核对

核对于 2026-10-13T16:00:53.216Z，HEAD `eb79ce16ca96e589521a0999c69f901a963546cc`，工作树 有未提交改动。

这是一份哈希与文件可用性的快照，不是复测。输入匹配只覆盖报告记录的文件；没有哈希不等于没有漂移。历史耗时不重新标记为当前结果。

| 报告 | 来源 / 运行状态 | 输入覆盖 | 漂移或缺失输入 | 产物可用性 |
| --- | --- | --- | --- | --- |
| [backpressure-runs/2026-10-13T14-46-57-435Z-9235c134/backpressure.json](../../backpressure-runs/2026-10-13T14-46-57-435Z-9235c134/backpressure.json) | run / complete | 15，recorded inputs drift | `src/runtime.ts`、`package.json`、`benchmarks/shared/evidence.mjs` | 3/3 哈希匹配 |
| [backpressure.json](../../backpressure.json) | archive | 0，not recorded | 未知 | 未记录 |
| [baseline/backpressure.json](../../baseline/backpressure.json) | archive | 0，not recorded | 未知 | 未记录 |
| [baseline/node.json](../../baseline/node.json) | archive | 10，recorded inputs drift | `src/runtime.ts`、`src/index.ts`、`benchmarks/build.mjs`、`benchmarks/run-node.mjs`、`benchmarks/node-worker.mjs` | 未记录 |
| [costs-runs/2026-10-13T14-50-14-226Z-c9a85a25/costs.json](../../costs-runs/2026-10-13T14-50-14-226Z-c9a85a25/costs.json) | run / complete | 11，recorded inputs drift | `src/runtime.ts`、`package.json`、`benchmarks/shared/evidence.mjs` | 2/2 哈希匹配 |
| [costs.json](../../costs.json) | archive | 6，recorded inputs drift | `src/runtime.ts`、`src/index.ts`、`benchmarks/profile-node.mjs` | 未记录 |
| [density-runs/2026-10-13T14-04-28-884Z-1927b395/density.json](../../density-runs/2026-10-13T14-04-28-884Z-1927b395/density.json) | run | 13，recorded inputs drift | `src/runtime.ts`、`package.json`、`benchmarks/run-density.mjs`、`benchmarks/shared/evidence.mjs`、`benchmarks/adapters/solid-list-whole.mjs` | 3/3 哈希匹配 |
| [density.json](../../density.json) | archive | 12，recorded inputs drift | `src/runtime.ts`、`package.json`、`benchmarks/run-density.mjs`、`benchmarks/adapters/solid-list-whole.mjs` | 3/3 哈希匹配 |
| [first-optimization/node.json](../../first-optimization/node.json) | archive | 10，recorded inputs drift | `src/runtime.ts`、`src/index.ts`、`benchmarks/build.mjs`、`benchmarks/run-node.mjs`、`benchmarks/node-worker.mjs` | 未记录 |
| [node-runs/2026-10-13T14-46-31-232Z-8fbd7f04/node.json](../../node-runs/2026-10-13T14-46-31-232Z-8fbd7f04/node.json) | run / complete | 15，recorded inputs drift | `src/runtime.ts`、`package.json`、`benchmarks/shared/evidence.mjs` | 5/5 哈希匹配 |
| [node.json](../../node.json) | archive | 10，recorded inputs drift | `src/runtime.ts`、`src/index.ts`、`benchmarks/build.mjs`、`benchmarks/run-node.mjs`、`benchmarks/node-worker.mjs` | 未记录 |
| [optimization-runs/2026-10-13T14-47-14-354Z-fef179e4/optimization.json](../../optimization-runs/2026-10-13T14-47-14-354Z-fef179e4/optimization.json) | run / complete / 比较摘要 | 0，not recorded | 未知 | 未记录 |
| [optimization.json](../../optimization.json) | archive / 比较摘要 | 0，not recorded | 未知 | 未记录 |
| [projection-runs/2026-10-13T14-01-33-334Z-40318dfc/projection.json](../../projection-runs/2026-10-13T14-01-33-334Z-40318dfc/projection.json) | run | 20，recorded inputs drift | `src/runtime.ts`、`package.json`、`benchmarks/run-projection.mjs`、`benchmarks/shared/evidence.mjs` | 9/9 哈希匹配 |
| [projection.json](../../projection.json) | archive | 16，recorded inputs drift | `src/runtime.ts`、`src/index.ts`、`package.json`、`benchmarks/run-projection.mjs`、`benchmarks/adapters/solid-partitioned.mjs`、`benchmarks/adapters/native-path-batched.mjs` | 9/9 哈希匹配 |
| [public-list-runs/2026-10-13T14-08-32-153Z-011f119b/public-list.json](../../public-list-runs/2026-10-13T14-08-32-153Z-011f119b/public-list.json) | run | 15，recorded inputs drift | `src/runtime.ts`、`package.json`、`benchmarks/run-list.mjs`、`benchmarks/shared/evidence.mjs` | 5/5 哈希匹配 |
| [public-list.json](../../public-list.json) | archive | 14，recorded inputs drift | `src/runtime.ts`、`package.json`、`benchmarks/run-list.mjs` | 5/5 哈希匹配 |
| [scaling-runs/2026-10-13T14-47-14-367Z-0dbed7a9/scaling.json](../../scaling-runs/2026-10-13T14-47-14-367Z-0dbed7a9/scaling.json) | run / complete | 14，recorded inputs drift | `src/runtime.ts`、`package.json`、`benchmarks/shared/evidence.mjs` | 4/4 哈希匹配 |
| [scaling.json](../../scaling.json) | archive | 9，recorded inputs drift | `src/runtime.ts`、`src/index.ts`、`benchmarks/compare-scaling.mjs` | 未记录 |
| [wechat-attempt.json](../../wechat-attempt.json) | archive | 0，not recorded | 未知 | 未记录 |
| [wechat-density-runs/2026-10-13T15-39-51-192Z-80e884c0/results.json](../../wechat-density-runs/2026-10-13T15-39-51-192Z-80e884c0/results.json) | run / failed | 44，recorded inputs drift | `src/runtime.ts`、`package.json` | 15/15 哈希匹配 |
| [wechat-density-runs/2026-10-13T15-41-03-095Z-0ce8479c/results.json](../../wechat-density-runs/2026-10-13T15-41-03-095Z-0ce8479c/results.json) | run / failed | 44，recorded inputs drift | `src/runtime.ts`、`package.json` | 15/15 哈希匹配 |
| [wechat-density-runs/2026-10-13T15-43-08-727Z-a00108d8/results.json](../../wechat-density-runs/2026-10-13T15-43-08-727Z-a00108d8/results.json) | run / failed | 44，recorded inputs drift | `src/runtime.ts`、`package.json` | 15/15 哈希匹配 |
| [wechat-list/results.json](../../wechat-list/results.json) | archive | 18，recorded inputs drift | `src/runtime.ts`、`benchmarks/build-wechat-list.mjs`、`benchmarks/run-wechat-list.mjs` | 16/16 哈希匹配 |
| [wechat-probe-runs/2026-10-13T15-34-45-719Z-15c3cb71/wechat-probe.json](../../wechat-probe-runs/2026-10-13T15-34-45-719Z-15c3cb71/wechat-probe.json) | run / failed | 6，recorded inputs drift | `package.json` | 5/5 哈希匹配 |
| [wechat-probe-runs/2026-10-13T15-36-35-457Z-25f46b70/wechat-probe.json](../../wechat-probe-runs/2026-10-13T15-36-35-457Z-25f46b70/wechat-probe.json) | run / complete | 6，recorded inputs drift | `package.json` | 5/5 哈希匹配 |
| [wechat-probe.json](../../wechat-probe.json) | archive | 0，not recorded | 未知 | 未记录 |
| [wechat-render-first/results.json](../../wechat-render-first/results.json) | archive | 24，recorded inputs drift | `src/runtime.ts`、`src/index.ts`、`benchmarks/build-wechat-render.mjs`、`benchmarks/run-wechat-render.mjs` | 72/72 哈希匹配 |
| [wechat-render/results.json](../../wechat-render/results.json) | archive | 24，recorded inputs drift | `src/runtime.ts`、`src/index.ts`、`benchmarks/build-wechat-render.mjs`、`benchmarks/run-wechat-render.mjs` | 72/72 哈希匹配 |

## 未完成运行

- [2026-10-13T14-47-14-354Z-d6134b33](../../costs-runs/2026-10-13T14-47-14-354Z-d6134b33/run.json)：failed，AssertionError [ERR_ASSERTION]: Runtime changed; update diagnostic injection explicitly。
- [2026-10-13T15-39-51-192Z-80e884c0](../../wechat-density-runs/2026-10-13T15-39-51-192Z-80e884c0/run.json)：failed，TypeError: Cannot read properties of undefined (reading 'split')。
- [2026-10-13T15-41-03-095Z-0ce8479c](../../wechat-density-runs/2026-10-13T15-41-03-095Z-0ce8479c/run.json)：failed，Error: Verify live project build timed out after 20000 ms。
- [2026-10-13T15-43-08-727Z-a00108d8](../../wechat-density-runs/2026-10-13T15-43-08-727Z-a00108d8/run.json)：failed，Error: Verify live project build timed out after 20000 ms。
- [2026-10-13T15-34-45-719Z-15c3cb71](../../wechat-probe-runs/2026-10-13T15-34-45-719Z-15c3cb71/run.json)：failed，Error: TypeError: Cannot read properties of undefined (reading 'split')。

原始数据、当前哈希、输入分类、产物与截图状态、比较引用及失败运行元数据见 [audit.json](audit.json)。
复跑：`npm run benchmark:audit`。每次另建运行目录，不改写测量、旧摘要或旧核对。
