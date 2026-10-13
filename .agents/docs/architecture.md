# 结构

草稿：AI 从仓库现有证据整理，未经人工确认。

## 一句话

把 Solid 的响应式图映射到微信的 `setData`：框架拥有“变更怎么送到原生层”，业务只声明数据形状并在需要时调用列表 API。

## 单元与边界

| 文件 | 负责 | 不负责 |
| --- | --- | --- |
| [src/runtime.ts](../../src/runtime.ts) | `definePage` / `defineComponent`、`data` 与 `lists` 声明、方法安装、生命周期与 owner 作用域、保留名与冲突校验 | 具体的补丁形状、JSON 编码细节 |
| [src/json.ts](../../src/json.ts) | 快照、严格 JSON / 普通对象校验、路径与不安全键判定 | 何时提交、提交几次 |
| [src/bridge.ts](../../src/bridge.ts) | 每个宿主一个桥：同一时刻只有一个在途原生请求，一个 settle 边界，各 channel 独立确认 | 每个绑定内部的状态与依赖 |
| [src/list.ts](../../src/list.ts) | 声明列表：按 key 的行 store、稀疏字段路径补丁、结构改动整表回退、行订阅随宿主销毁 | 业务的行索引、setter、effect 映射、待处理状态 |
| [src/index.ts](../../src/index.ts) | 公开导出与类型导出 | — |

## 关键判断，以及为什么在那里

- **业务只声明，不搬运状态。** 业务给出 `key` 与展示 `fields`，其余（行订阅、字段路径、确认缓存、批处理、结构回退、失败恢复、清理）都在 `list.ts`。这是“框架处理、业务声明”这条线的落点：见 [../solid-mini/docs/performance-frontier.md](../../docs/performance-frontier.md) 的职责表。
- **确认必须绑定到真正发出去的那个值。** 桥在提交时记录每 channel 的帧，只有对应的原生 callback 才能确认它；迟到或重复的回调不能确认更新的请求。这条规则由测试固定，见 [tests/runtime.test.mjs](../../tests/runtime.test.mjs)。
- **编码只属于即将提交的帧。** 通用 `data` 绑定在 tracked phase 深拷贝并校验快照，但 JSON 指纹延迟到 `prepare()` 才计算并挂在帧上；标量直接比较。这样背压期间的中间值不付编码代价，也不会因为缓存被改而误确认。语义边界（`null` / `undefined` / `-0` / 对象与标量切换、非法值报错后恢复、反回旧值仍提交）由 [tests/encoding.test.mjs](../../tests/encoding.test.mjs) 固定。列表绑定走 `list.ts` 自己的字段编码与确认缓存，不经过这条路径。[同输入编码对比](../../benchmarks/results/encoding-runs/2026-10-13T20-41-05-247Z-639d492d/README.md) 量化背压收益；严格快照成本仍存在，不据此推断 WXML 或设备性能。
- **结构改动故意整表回退。** 追加、删除、清空、以及 `bindList` 遇到重复 key 或非路径字段名时，都发整表或全列表，而不是尝试尾部索引补丁；尾部补丁尚未实现，这是有意的正确性优先取舍。
- **一次只飞一个请求。** 桥不排队、不轮询：失败的帧留在 channel 上，只有下一次更新到来才会重试，避免在原生命中失败时自旋。
- **实验不能变成事实上的公开 API。** 行投影之外的紧凑数值列、批量列、TSX 仍留在 `benchmarks/`；公开面只有 `createList` / `bindList` / `lists` 与既有 `data`。
- **列模型先验证自己的数据契约。** [column-list.mjs](../../benchmarks/experimental/column-list.mjs) 将元数据行与热字段列分开，自己维护 key 与索引一致性；结构变化重发完整视图，提交与确认复用私有 bridge。原型已有行为、Node 更新、GC 后堆、模拟器 WXML/callback 与条件矩阵证据，真实点击与真机尚未验收；模拟器上整列更新字节减少但 callback 慢于公开逐行。[同模板原生对照](../../benchmarks/results/wechat-column-cost-runs/2026-10-13T21-01-09-058Z-0b78e1a1/README.md) 将主要差异定位到可见列模板的原生更新链路：直接 `setData` 与框架组同补丁耗时接近，隐藏行节点或删除条件节点显著降低耗时。[七组局部对照](../../benchmarks/results/wechat-column-layout-runs/2026-10-13T21-34-27-530Z-1d5c3430/README.md) 保持平铺数据与 25 B 补丁不变，仅改热字段为动态下标表达式，5000 行单项 callback 中位数从 79 ms 升到 1934 ms；标量分列改命名模板从 1963 ms 降到 728 ms，仍慢于平铺。表达式组织已是隔离出的贡献因素，但内部求值/依赖分析/diff/传输尚未独立计时，不证明内部算法。命名模板不是自定义组件，组件边界与框架集成仍待验证。原型不具备公开行 store/accessor 的全部能力，进度见 [work-plan.md 第 6 项](work-plan.md#6-通用模式与后续优化进行中)。

## 生命周期

- 页面/组件 setup 在一个 owner 作用域内运行；`onCleanup` 与列表行订阅都挂在这个 owner 上，宿主卸载即取消。
- 同 key 的外部行对象被替换时，旧行订阅销毁、新行订阅建立——即使这会产生一次短暂的重新订阅与回退。

## 证据

- 当前公开运行时、声明列表、编码与资源释放共 49 项回归：`npm test`（先构建，再用 `--conditions=development` 与默认条件各跑一遍同一批测试文件）。
- 公开 API 的补丁形态与耗时：Node 见 [../solid-mini/benchmarks/results/public-list.md](../../benchmarks/results/public-list.md)，微信模拟器见 [wechat-list](../../benchmarks/results/wechat-list/README.md)。
