# 技术选型

草稿：AI 从仓库现有证据整理，未经人工确认。

## 当前构成

| 位置 | 选择 | 版本 |
| --- | --- | --- |
| 运行时依赖 | `@solidjs/signals` | `2.0.0-rc.14`（精确锁定） |
| TSX 组件语义 | `solid-js` | `2.0.0-rc.14`（同版本 signals 去重） |
| 视图层 | 微信原生 WXML/WXSS | — |
| 源码与类型 | TypeScript | `7.0.2` |
| 编译器 AST | `typescript-compiler`，npm alias 到 TypeScript | `6.0.3`，仅构建期 |
| 示例打包 | esbuild | `0.28.2` |
| 测试 | `node:test` | Node `>=22.12.0`（已在 24.21.0 验证） |
| 对比基线 | `@vue-mini/core` | `1.2.16`（仅 benchmark 用） |
| 模拟器自动化 | `miniprogram-automator` | `0.12.1` |

## 为什么这样选

- **使用 Solid 的核心组件语义，不用 DOM renderer。** 原桥接使用 signals；TSX 复用上游核心 API，避免维护另一套近似实现。2026-10-19用户将范围明确为RC.14除SSR/DOM外的核心能力；异步/错误边界只适配不透明WXML记录，action/optimistic/projection/调度仍由上游负责。两个依赖精确锁同一RC，browser + development/observe/默认条件共享vendor/signals，微信最终仍是WXML/setData。范围见[支持说明](../../docs/solid2-compatibility.md)与[架构](architecture.md#solid-2-非-dom-核心适配)。
- **精确锁 RC 版本。** `@solidjs/signals@2.0.0-rc.14` 是 Solid 2 的 RC 响应式核心，RC 期间不写范围版本；调研与替代版本见 [../solid-mini/docs/research.md](../../docs/research.md)。
- **视图继续用原生 WXML/WXSS。** 旧 API 手写模板；TSX 首个切片生成命名 WXML 模板和绑定，不生成 DOM，也不接管样式。
- **类型检查与 AST 转换分开。** 保留 TS 7.0.2 进行类型检查；首次实现直接调用其旧 AST API 失败，实际包已不提供 createSourceFile/transform/printer 接口。编译器用精确 TS 6.0.3 alias 进行 AST 转换，不降级项目类型检查、不依赖 TS7 的不稳定 AST API。可复现：`node --input-type=module -e 'import ts from "typescript"; console.log(ts.version, typeof ts.createSourceFile)'`；编译回归见 [tsx.test.mjs](../../tests/tsx.test.mjs)。
  - 原生spread首次出现时才用同一TS6 checker按实际源路径推导有限键，包含导入类型与union可选键；不新增运行时依赖。开放属性集合无法转换为静态WXML，明确报错，运行时额外键同样拒绝。
- **esbuild 服务应用、示例与基准打包。** buildApp 将所有 TSX 页面/原生组件和可选 App 入口连接到同一 `vendor/solid-mini.js`，防止不同响应式引擎破坏 owner/context；先编译入口再按最终 CJS 实际导出集合构建 vendor，namespace 逃逸/动态索引保守回退全量；watch 使用 Node 内容哈希轮询与 Worker 配置重载，不增加运行时依赖。单页 buildPage 仍可独立使用，但各自构建不会自动共享 vendor。库的发布构建由 TypeScript 完成，分包与业务共享模块提取尚未实现。详见 [README](../../README.md) 与 [基准入口](../../benchmarks/README.md)。
- **两套构建都要过测试。** `npm test` 先构建，再用 `--conditions=development` 跑一遍测试，最后不带该条件再跑一遍同一批测试文件；两种构建下行为必须一致。`npm run check` 在此基础上补类型检查、示例构建与无 DOM 冒烟验证。
  - 证据：[package.json](../../package.json) 的 `test` / `check`；2026-11-11 `npm run check` 开发与默认两遍各 151 项（旧桥接 65、TSX/Solid 2 86），附 JSX 类型与示例构建。实验套件 `npm run benchmark:projection:verify` 每遍 410 项，其中 19 项依赖 2026-10-20 已删除的 inspector 录制而失败，见 [work-plan](work-plan.md)。
- **Vue Mini 只在基准里当对照。** 它是 `devDependencies` 中的比较对象，不是运行时依赖，也不参与库的发布产物。

## 尚未引入，且不要顺手引入

- **DOM renderer**：与小程序运行环境不匹配。
- **其他运行时依赖**：新增应说明替代什么并更新本记录；TSX 已引入 solid-js，不能继续声称只有 signals。
- **完整应用构建与发布依赖布局**：当前已支持多页共享引擎、配置、WXSS 与 watch；编译器依赖仓库开发工具，私有仓库内可用，不是已发布产品。分包、业务公共 chunk、HMR 与发布布局尚未完成。

## 需要重新审视的信号

- `@solidjs/signals` 发布 2.0.0 正式版，或 RC 出现必须跟随的破坏性变更。
- TSX 的页面、列表、原生组件与多页构建已有分层证据；扩展能力时重新验收 owner、身份、背压、共享 runtime 与体积，不自动继承原 WXML API 的性能数字。TSX vendor已按最终应用实际导出集合裁剪，未知namespace逃逸回退全量，边界见[架构](architecture.md#tsx-原生组件与应用构建)。

## 最小业务产物的依赖边界

普通WXML data页面通过私有list-binding契约校验/连接列表，列表投影由createList/bindList在实际使用时带入；不新增公开入口、不改变Solid深层JSON追踪。相同production五文件Hello World重新构建原封签源码后，Solid 48452→46187 B（减少2265 B，4.67%），Vue 23646 B、Native 192 B不变。完整源码/产物与metafile〔已清理〕。此业务tree-shaking结果不替代历史全导出API体积，也不推导微信启动或设备收益。
