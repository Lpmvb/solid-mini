# 技术选型

草稿：AI 从仓库现有证据整理，未经人工确认。

## 当前构成

| 位置 | 选择 | 版本 |
| --- | --- | --- |
| 运行时依赖 | `@solidjs/signals` | `2.0.0-rc.14`（精确锁定） |
| 视图层 | 微信原生 WXML/WXSS | — |
| 源码与类型 | TypeScript | `7.0.2` |
| 示例打包 | esbuild | `0.28.2` |
| 测试 | `node:test` | Node `>=22.12.0`（已在 24.21.0 验证） |
| 对比基线 | `@vue-mini/core` | `1.2.16`（仅 benchmark 用） |
| 模拟器自动化 | `miniprogram-automator` | `0.12.1` |

## 为什么这样选

- **只用 Solid 的响应式核心，不用 DOM renderer。** 微信小程序没有 DOM，页面状态最终必须落到 `setData`；引入 renderer 只会多一层翻译。运行时依赖因此只有 `@solidjs/signals` 一个。
- **精确锁 RC 版本。** `@solidjs/signals@2.0.0-rc.14` 是 Solid 2 的 RC 响应式核心，RC 期间不写范围版本；调研与替代版本见 [../solid-mini/docs/research.md](../../docs/research.md)。
- **视图继续用原生 WXML/WXSS。** 框架只负责把响应式状态映射进页面/组件 data，不做模板编译，也不接管样式。
- **esbuild 服务示例与基准打包。** 示例把运行时打成一份 `vendor/solid-mini.js` 供页面与组件共享；基准用它生成生产对照产物。库的发布构建由 TypeScript 完成，当前没有 watch、分包或业务共享模块提取。详见 [../solid-mini/README.md](../../README.md) 与 [基准入口](../../benchmarks/README.md)。
- **两套构建都要过测试。** `npm test` 先构建，再用 `--conditions=development` 跑一遍测试，最后不带该条件再跑一遍同一批测试文件；两种构建下行为必须一致。`npm run check` 在此基础上补类型检查、示例构建与无 DOM 冒烟验证。
  - 证据：[package.json](../../package.json) 的 `test` / `check`；2026-10-13 在 Node 24.21.0 上 `npm run check` 通过：开发与生产两遍各 45 项测试全绿，类型检查、示例构建与冒烟均通过。
- **Vue Mini 只在基准里当对照。** 它是 `devDependencies` 中的比较对象，不是运行时依赖，也不参与库的发布产物。

## 尚未引入，且不要顺手引入

- **DOM renderer**：与小程序运行环境不匹配。
- **TSX/JSX 编译器**：属于第二阶段计划，尚未实现；当前公开写法是 `definePage` / `defineComponent` + WXML。
- **新的运行时依赖**：目前运行时依赖只有 `@solidjs/signals` 一项；新增需要先说明它替代了什么，并更新本记录。

## 需要重新审视的信号

- `@solidjs/signals` 发布 2.0.0 正式版，或 RC 出现必须跟随的破坏性变更。
- 第二阶段 TSX 编译器落地——它会改变“视图层用原生 WXML”这一条的前提。
