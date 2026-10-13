# 坑

草稿：AI 从仓库现有证据与已发生的失败整理，未经人工确认。每条都是已经付过学费的。

## 微信开发者工具自动化

**端口在监听 ≠ AppService 可用。** 工具窗口若卡住，`evaluate` / `callWxMethod` / `currentPage` 会全部超时，但端口仍然接受连接，看起来像 SDK 或代码问题。

- 恢复：先 `cli close --project <项目路径>`，再 `cli auto --project <项目路径> --auto-port 9442 --trust-project`，等约 20 秒，然后用 `automator.connect` 连接同一端口。
- 复跑时用 `WECHAT_CONNECT=1 WECHAT_SKIP_BUILD=1` 连接已有窗口，避免重复构建。
- 细节见 [../solid-mini/benchmarks/README.md](../../benchmarks/README.md)。

**这个工具构建下 SDK 的页面辅助接口不可靠。** `page.data` 为空，`page.$$` 会挂住，拿不到真实节点。渲染校验必须走 AppService 内的 `mini.evaluate(...)`，节点用组件自己的原生 `createSelectorQuery`（`benchmarks/wechat-render-driver.mjs` 就是这么做的）。

**渲染 tracker 统计的是页面 + 组件两边的提交。** 想证明“框架发了哪条补丁”时，不要拿 tracker 的计数当索引去配对页面级提交——分支挂载时组件会额外提交，索引对不上，症状是“找不到补丁见证”。页面级见证要单独在 `page.setData` 上包一层，两者分开记录。

## 基准与证据

**期望值必须在夹具变动前取。** 断言块里读 `expected.listData.length`，此时前面的步骤已经把夹具清空，比较对象变成 0；这类失败看起来像框架 bug，其实是 harness bug。把行数之类的快照在对应步骤当场存下来。

**归档证据只增不改。** `benchmarks/results/` 下已有的 `wechat-render*`、`node*`、`scaling`、`projection` 都绑定各自的源码哈希，不能覆盖或重新标记。新的 harness 另建 `.generated/<name>` 与 `results/<name>/`；例如声明列表的模拟器验证就独立在 [wechat-list](../../benchmarks/results/wechat-list/README.md)。

**改 `package.json` 会让旧报告哈希对不上。** 报告记录的是测量那一刻的源码哈希；新增一个 npm script 就会让 `package.json` 那一条失配（已经发生过一次）。正确做法是在报告里写明漂移范围，而不是偷偷重算哈希；被测源码与 bundle 没变时，结论仍然成立。

**归档哈希守卫会因为后续运行时变更而必然失败。** `benchmarks/run-projection.mjs` 在测量前断言 `src/runtime.ts`、`src/index.ts` 等文件与 `results/node.json` 记录的哈希一致；`lists` API 落地后这两个文件已变，该守卫现在必然在断言处抛错（2026-10-13 复现：实际 `4aa88f6b…` 对记录 `b93bc878…`）。同一次检查里，`public-list.json` 的 `package.json` 哈希也因只改脚本而漂移（`f728392e` → `d47e79e7`），其余 13 个键不变。

- 处理只有两种：明确重跑该报告并当作新证据，或在报告里写明漂移范围。不要只把哈希改成新值。
- 仅脚本、注释这类改动（被测源码与 bundle 未变）不动结论；`src/` 变了，旧报告的结论就不再自动继承。

## 运行时约定

**`update(key, patch)` 不能改 key。** 补丁里出现 key 字段会被同步抛错，提示改用 `replace`；列表的结构变化一律走 `replace` / `append` / `remove`。

**`replace()` 不是“发一张整表”。** key 稳定时 `createList.replace()` 复用已有行 store，只有真正变化的行进入补丁——字节数与逐行 `update()` 完全相同，却要多付“把每行快照重新写回 store”的校验与赋值成本。5000 条改全部：`update` 循环 46.670 ms，`replace` 61.852 ms，两者都发 132641 B 稀疏路径。想发真正的整表补丁，目前只能靠 `bindList` 的行身份变化回退（同一场景 14.137 ms / 538047 B）。证据见 [密集更新交叉点](../../benchmarks/results/density.md)。

- 这个行为由回归测试固定：`tests/list.test.mjs` 的 "same-key replacement reuses subscriptions and new objects stay input-isolated" 断言 `replace()` 之后只发变化的行路径。

**声明名会冲突。** `data`、`lists`、methods 与宿主已有的属性、以及 `setData` / `onLoad` 这类保留名不能重名，运行时在 setup 阶段直接抛错（保留名列表在 `src/runtime.ts`）。重复 key 在 `createList` 中同样直接抛错。

**非法输入同步抛错，之后仍能恢复。** 非法行、非法 key、非法补丁值当场抛出，后续合法更新照常提交——写业务代码时不要用 try/catch 把它当成致命状态。

**声明列表强于稀疏修改，不等于密集更新也快。** 改全部仍要逐行跑 effect 并读取声明字段，实测慢于原生整列表；模拟器里挂载组件另有组件级提交。要评估密集场景，见 [../solid-mini/benchmarks/results/public-list.md](../../benchmarks/results/public-list.md) 与 [wechat-list](../../benchmarks/results/wechat-list/README.md)。
