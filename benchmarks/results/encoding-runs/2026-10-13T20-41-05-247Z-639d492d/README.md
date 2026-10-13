# 提交前编码 vs 提交时编码

运行 2026-10-13T20-41-05-247Z-639d492d。同一 harness、同一夹具，唯一差异是被测运行时代码：`eager` 用 da2403ab3b6a487348ce6ba8247231092dd257d2 的 `src/runtime.ts`（每次快照都算 JSON 指纹），`deferred` 用当前源码（只为真正提交的那一帧编码）。每格 3 个独立进程 × 5 次采样，各 3 轮预热，无剔除；两个臂的其余输入哈希逐项相同，通过 `validateComparison`。

每格：writes / 模式 / deferred 总耗时中位数 (p10-p90) ms / eager 总耗时中位数 (p10-p90) ms / 编码耗时中位数 deferred / eager ms / 编码次数 deferred / eager / 提交次数 deferred / eager。

| 场景 | 写入 | 背压 | deferred 总耗时 | eager 总耗时 | 编码耗时 | 编码次数 | 提交数 |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: |
| scalar-held-100 | 100 | held | 1.64 (0.57-1.78) | 1.82 (1.70-2.04) | 0.00 / 0.03 | 0 / 100 | 2 / 2 |
| rows1000-held-20 | 20 | held | 39.07 (37.11-40.87) | 45.92 (43.88-48.31) | 0.74 / 7.36 | 2 / 20 | 2 / 2 |
| rows5000-held-20 | 20 | held | 212.24 (207.50-226.48) | 246.58 (241.01-252.44) | 3.61 / 37.96 | 2 / 20 | 2 / 2 |
| nested2000-held-10 | 10 | held | 85.21 (83.03-94.68) | 95.17 (91.15-103.84) | 2.73 / 13.31 | 2 / 10 | 2 / 2 |
| rows5000-steady-20 | 20 | steady | 325.09 (322.91-330.09) | 333.48 (323.47-370.82) | 36.18 / 38.59 | 20 / 20 | 20 / 20 |
| rows5000-held-1 | 1 | held | 14.89 (14.67-20.44) | 15.05 (14.68-20.09) | 1.78 / 1.83 | 1 / 1 | 1 / 1 |

背压模式把原生 callback 扣住后再释放，所以中间值只有最后一帧会被提交；steady 模式每次写入都等到 callback 再写下一次，作为“没有背压时不该变慢”的对照。所有样本都断言：计时区域内追踪读取次数仍等于写入次数（订阅与严格校验未被减少）、在途请求不超过 1、最终数据与独立补丁重放都与夹具一致。

结论以本次运行的 `summary` 为准：`encodings` 显示 deferred 只编码被提交的帧，eager 为每次快照都编码；编码次数差在背压链上直接乘以单帧 JSON 成本，steady 对照用于判断这个改动是否在其他路径上引入额外成本。耗时含调度与 mock JSON，不含 WXML 渲染、设备内存或真机；V8 抖动未隔离，不据此推断模拟器或设备排名。原始样本与两个 bundle 见 [encoding.json](encoding.json)。

复跑：`npm run benchmark:encoding`，写入 `results/encoding-runs/<run>/`。`eager` 一侧来自 benchmarks/fixtures/encoding-eager-runtime.ts，其哈希在 `benchmarks/fixtures/encoding-eager-provenance.json` 中与提交绑定，改动即拒绝构建。
