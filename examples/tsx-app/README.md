# 多页面与原生组件示例

在仓库根目录运行：

```sh
npm run build:tsx-app
npm run dev:tsx-app
```

微信开发者工具导入本目录。`project.config.json` 指向生成的 `miniprogram/`；游客 AppID 可替换为自己的。watch 只负责本地重建，退出用 Ctrl-C；类型检查用 `npm run build:tsx-app`。编译器依赖包内的 esbuild 与 typescript-compiler；包仍未发布。

- [home.tsx](src/home.tsx)、[about.tsx](src/about.tsx)：两个普通默认导出函数页面。
- [counter.tsx](src/counter.tsx)：普通函数实现的原生组件，使用 props、onAttached/onDetached、useInstance().triggerEvent；业务不写 setup/defineComponent。
- [CounterLabel.tsx](src/CounterLabel.tsx)：组件内部的逻辑函数组件，共享原生宿主。
- [solid-mini.config.mjs](solid-mini.config.mjs)：页面/组件路由、properties、multipleSlots、styleIsolation、usingComponents 和 WXSS 路径。
- [native.d.ts](src/native.d.ts)：显式扩展自定义标签的 JSX 类型；不是任意标签通配。

首页“页面 +1”验证父到子 props；“组件内 +N”通过真正的原生 triggerEvent 返回页面。改变步长后再点击，检查事件读取新属性。两张卡片的本地状态独立；本地状态在 attached 中从 0 写为 1，按 Solid 正常结算。“卸载 / 重建”触发 detached、cleanup 和新的 attached；页面值保留、本地状态重置。

第一张卡片同时使用静态具名插槽与默认插槽。页面 CSS 故意把 `.native-card` 设为红色；组件显式 `isolated` 后内部卡片应保持白色。第二页从 20 开始，每次增加 5；返回首页应保留首页状态。

输出只有一个 `vendor/solid-mini.js`，两个页面和原生组件共用引擎；普通业务模块仍按入口打包，不代表业务公共 chunk 提取。app.js 保持原生 App 入口。编译失败保留上次成功产物；手改生成文件会明确报错，避免被下一次构建覆盖。

watch 监听 root 内的 TS/TSX、JS/MJS、JSON、WXSS 内容，包含新增导入和配置 helper；错误修正后继续构建。root 外的文件、node_modules、分包、HMR 和原生组件 npm/plugin 路径不在当前范围。出现微信编译异常时停下抓原始错误，不能把自动重开窗口或换端口当修复。

原始 TSX source map、Node 契约、模拟器结果和当前性能见 [TSX 文档](../../docs/tsx.md)。显式事件派发不等于物理输入；用户暂无手机，真机验收保留。
