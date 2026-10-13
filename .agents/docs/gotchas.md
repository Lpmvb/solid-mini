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

**复跑型 harness 写 `<kind>-runs/<run>/`，不写回归档。** `benchmarks/shared/evidence.mjs` 的 `runPaths()` 给每次运行分配时间戳 + 随机后缀的 id，`reserveRun()` 直接 `mkdir` 而不带 `recursive`，已存在的运行目录会让它抛错——故意如此，运行目录即使是半截的也算证据，绝不复用。`run-projection.mjs` / `run-density.mjs` 现在都按这个约定把 `README.md` + 结果 JSON 写进 `results/<kind>-runs/<id>/`，而不是覆盖 `results/projection.md` / `results/density.*`；`writeFile` 一律带 `{ flag: 'wx' }`。

**报告正文里的数字必须由同一次的数据算出。** 第一版 density runner 把 `0.133 ms` / `10.206 ms` / `20–40 倍` 写死在模板字符串里，和它自己输出的 JSON 对不上（实际约 `0.18` / `10.34 ms`，字节比随密度在 `4.1×` 到 `21515×` 之间）。错误只留在归档报告里，不会有人自动发现。现在结论段一律从 `summary` 现算。

**复跑入口的收尾还没做完（Open，2026-10-13）。** 已改成写 `results/<kind>-runs/<run>/` 的是 `run-projection.mjs`、`run-density.mjs`、`run-list.mjs`（后两个还各自记录 `baselines` 漂移）。仍会直接覆盖归档结果的：

- `compare-scaling.mjs` → 覆盖 `results/scaling.*`，并在测量前对 `results/node.json` 断言运行时哈希——和 projection 原来那个坑同源，现在同样会因为 `src/runtime.ts` 已变而必然抛错；`npm run benchmark:scaling` 目前跑不出一份结果。
- `compare-node.mjs` → 覆盖 `results/optimization.*`，并把 `results/node.json` 记录的哈希与当前工作树逐条比对。它的语义是“刚跑完 `benchmark:node` 才有意义”，不是复跑型 harness。
- `profile-node.mjs` → `results/costs.*`；`probe-wechat.mjs` → `results/wechat-probe.json`（保留 `.previous`）。

“复跑该与冻结的基线对比，还是该把漂移记下来继续出结果”是方向性判断，需要人定，所以本轮只记录、不改。

**改 `package.json` 会让旧报告哈希对不上。** 报告记录的是测量那一刻的源码哈希；新增一个 npm script 就会让 `package.json` 那一条失配（`public-list.json` 与 `projection.json` 都各中过一次，`package.json` 已从 `f728392e…` 走到 `3163c854…`）。正确做法是在报告里写明漂移范围，而不是偷偷重算哈希；被测源码与 bundle 没变时，结论仍然成立。

**不要拿旧报告当断言的锚。** `benchmarks/run-projection.mjs` 原来在测量前断言当前 `src/runtime.ts`、`src/index.ts` 等文件与 `results/node.json` 记录的哈希一致；`lists` API 落地后这两个文件已变，该断言必然抛错（2026-10-13 复现：实际 `4aa88f6b…` 对记录 `b93bc878…`）。现在改成把旧报告当对照：记录它们当前的文件哈希与逐键漂移（JSON 的 `baselines`），报告正文只列出漂移文件名，然后写进新的 `results/projection-runs/<run>/`。断言只保留“本次测量期间输入与产物没变”这一段。

- 处理只有两种：明确重跑该报告并当作新证据，或在报告里写明漂移范围。不要只把哈希改成新值。
- 仅脚本、注释这类改动（被测源码与 bundle 未变）不动结论；`src/` 变了，旧报告的结论就不再自动继承。
- 漂移方向不统一，要逐报告看：`node.json` / `projection.json` 是 `src/runtime.ts`（`b93bc878…` → `4aa88f6b…`）与 `src/index.ts`（`55eebe41…` → `3fbe141e…`）变了；`public-list.json` 反而是被测源码与 bundle 都在当前，只有 `package.json` 一条失配。

## 运行时约定

**`update(key, patch)` 不能改 key。** 补丁里出现 key 字段会被同步抛错，提示改用 `replace`；列表的结构变化一律走 `replace` / `append` / `remove`。

**`replace()` 不是“发一张整表”。** key 稳定时 `createList.replace()` 复用已有行 store，只有真正变化的行进入补丁——字节数与逐行 `update()` 完全相同，却要多付“把每行快照重新写回 store”的校验与赋值成本。5000 条改全部：`update` 循环 46.670 ms，`replace` 61.852 ms，两者都发 132641 B 稀疏路径。想发真正的整表补丁，目前只能靠 `bindList` 的行身份变化回退（同一场景 14.137 ms / 538047 B）。证据见 [密集更新交叉点](../../benchmarks/results/density.md)。

- 这个行为由回归测试固定：`tests/list.test.mjs` 的 "same-key replacement reuses subscriptions and new objects stay input-isolated" 断言 `replace()` 之后只发变化的行路径。

**声明名会冲突。** `data`、`lists`、methods 与宿主已有的属性、以及 `setData` / `onLoad` 这类保留名不能重名，运行时在 setup 阶段直接抛错（保留名列表在 `src/runtime.ts`）。重复 key 在 `createList` 中同样直接抛错。

**非法输入同步抛错，之后仍能恢复。** 非法行、非法 key、非法补丁值当场抛出，后续合法更新照常提交——写业务代码时不要用 try/catch 把它当成致命状态。

**声明列表强于稀疏修改，不等于密集更新也快。** 改全部仍要逐行跑 effect 并读取声明字段，实测慢于原生整列表；模拟器里挂载组件另有组件级提交。要评估密集场景，见 [../solid-mini/benchmarks/results/public-list.md](../../benchmarks/results/public-list.md) 与 [wechat-list](../../benchmarks/results/wechat-list/README.md)。
