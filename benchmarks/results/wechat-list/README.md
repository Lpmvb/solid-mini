# 声明列表 API 的微信模拟器验证

> 历史测量归档：正文数值绑定当次输入与环境，不随复跑更新。源码漂移、覆盖面和新入口见 [性能证据现状](../../../.agents/docs/evidence-status.md)；复跑另开运行目录。

**功能渲染、补丁形态与真实节点查询全部通过；只覆盖开发者工具模拟器，未做真机。**

2026-10-13：为公开的声明列表 API（`createList` + `lists` 绑定）单独建立渲染工程 `.generated/wechat-list`，只含 `native` 全量对照页和 `solid-list` 页，与归档的九组渲染工程互不影响，旧证据未被覆盖。

环境：Apple M2 / macOS；微信开发者工具 Stable 2.01.2510290、基础库 3.16.2，iPhone 12/13 Pro 模拟器，390 × 753 逻辑像素；测试 AppID。生产 bundle；此结果不代表真机。

## 功能与证据

两页各跑同一套固定列表操作：初始列表、单项金额更新、全量金额更新、组件选中、切换到失效券、禁止选中失效券、切回前台重建、新增 3 行、删除首行、清空。

每一步独立对照业务模型，并在真实组件里用原生 selector query 校验：七个业务字段、金额节点、选中状态、组件数量、条件分支、卡片与金额节点正宽高，且确认页面与组件上被跟踪的原生 callback 全部完成。保存 8 张自动截图，人工核对初始、选中（橙色选中条）、失效券与空列表。

补丁见证：在 AppService 内包装 `page.setData`，逐字记录每次页面级提交的 key。共享 tracker 另外统计页面加组件的提交总数，两者分别记录，不混用。

## 补丁形态（12 行夹具，每次操作 1 次页面级提交）

| 操作 | native key / 字节 | solid-list key / 字节 |
| --- | --- | --- |
| 改单项 | `listData` / 1273 | `listData[0].amount` / 25 |
| 改全部 | `listData` / 1273 | 12 条 `listData[i].amount` / 286 |
| 切换条件分支 | `show2` / 14–15 | `show2` / 140、231（另含组件挂载提交） |
| 新增 3 行 | `listData` / 1583 | `listData` / 1637 |
| 删除首行 | `listData` / 1478 | `listData` / 1478 |
| 清空 | `listData` / 15 | `listData` / 15 |

稀疏更新是逐字段路径，密集更新仍是每行一条路径的整表回退，结构操作（新增、删除、清空）回退为顶层 `listData`，与 Node 对比中的设计一致。

## 耗时

单位 ms，3 个样本的中位数（最小值–最大值）。每格 1 次预热 + 3 轮采样，框架顺序轮转，保留全部样本。计时从业务 mutation 到最后一个被跟踪的原生 callback；夹具安装与节点查询在计时外。两个框架同一轮内可比，**不能与归档的九组渲染表直接比较**：工程、adapter 集合与计时窗口都不同。

| 实现 | 100 行改单项 | 1000 行改单项 | 1000 行改全部 |
|---|---:|---:|---:|
| native 全量 | 20 (17–21) | 80 (67–132) | 84 (67–88) |
| solid-list | 5 (4–7) | 17 (17–18) | 99 (85–108) |

提交量同一轮验证：1000 行改单项 native 106772 B / 1 次，solid-list 24 B / 1 次；1000 行改全部 native 106806 B，solid-list 25639 B（1000 条行路径，仍为 1 次提交）。密集更新字节更少但更快用完——每行仍要跑 effect 并读取声明字段，这一轮实测慢于 native 全量，和 Node 结论一致。

## 注意

- 每格 3 个样本、单一模拟器环境，只能读作方向性差异，不能作为排名或真机结论。
- `solid-list` 切换条件分支时有 8 和 13 次被跟踪提交（native 为 1），来自挂载 Solid 券组件自身的提交；这是组件挂载成本，不是列表补丁。
- 未测真机、多基础库、内存、完整冷启动和 TSX 编译产物。

原始结果：[results.json](results.json)，业务输入：[workloads](../../shared/workloads.mjs)，页面与组件模板：[templates](../../templates)。保存 18 个源码/依赖文件与 16 个页面/组件产物的 SHA-256，整轮前后一致；截图 SHA-256 已核对。

复跑：`npm run benchmark:list:render`。已有自动化窗口时用 `WECHAT_CONNECT=1 WECHAT_SKIP_BUILD=1 npm run benchmark:list:render` 连接默认端口 9442。

截图：[native 初始](native-initial.png)、[native 选中](native-selected.png)、[solid-list 初始](solid-list-initial.png)、[solid-list 选中](solid-list-selected.png)、[solid-list 失效券](solid-list-background.png)、[solid-list 清空](solid-list-empty.png)。
