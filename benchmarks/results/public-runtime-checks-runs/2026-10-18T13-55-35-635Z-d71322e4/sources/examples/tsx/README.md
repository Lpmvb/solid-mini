# 点滴 · 日常计数器

一个可导入微信开发者工具的 Solid 风格 TSX 示例项目，依赖本仓库的编译器与运行时。包含中文界面、WXSS 样式、应用配置，以及父子组件交互。

## 运行

在仓库根目录执行：

```sh
npm ci
npm run build:tsx-example
```

用微信开发者工具导入本目录 `examples/tsx/`，而不是生成的 `miniprogram/`。项目配置已设置 `miniprogramRoot: "miniprogram/"`，默认游客 AppID；若工具要求正式 AppID，修改本目录的 `project.config.json`。不需要构建 npm。

修改源码后再次执行 `npm run build:tsx-example`，开发者工具会读取新产物；当前没有 watch。单独检查示例类型可在仓库根执行 `npx tsc -p examples/tsx/tsconfig.json`。

## 可以试什么

1. 初始计数为 0，点击“记一次”得到 1。
2. 把步长调到 2，再点一次，累计变为 3；修改父组件的 props 不重建子组件。
3. 累计到 10，完成组数变为 1，展示 `createMemo` 派生值。
4. 点击“重置本轮”，计数和组数归零，步长保留。
5. 收起计数器，再点击“重新开始”，新组件从 0 开始，仍使用之前的步长。

## 文件结构

```text
examples/tsx/
  project.config.json  微信开发者工具入口
  tsconfig.json        示例类型配置
  DESIGN.md            本示例的视觉约定
  src/
    app.json           页面路由、导航栏配置
    app.wxss           全局颜色与基础样式
    index.tsx          页面：步长、显示状态、Show
    Counter.tsx        子组件：本地计数、派生组数、重置
    index.wxss         页面与逻辑子组件共享的样式
  miniprogram/         自动生成，勿手动修改
```

`solid-js` 提供 `createSignal`、`createMemo`、`Show`；页面默认导出函数，子组件是接收 props 的函数。`Counter` 内保留 onShow 与 onSettled 清理日志，方便在控制台观察页面事件及条件卸载。`onShow` 跟随页面事件，重新显示逻辑组件不会补发页面 onShow。

逻辑组件没有原生样式隔离，因此页面 WXSS 同时作用于 Counter。页面/组件的 id 与 data-value 供调试查询，业务不需要手写数据同步方法。

这是仓库内可运行的单页示例，尚不是可脱离仓库安装的脚手架。没有使用尚未支持的 For、数组渲染或原生自定义组件。更多编译能力和限制见 [TSX 文档](../../docs/tsx.md)。

界面约定见 [DESIGN.md](DESIGN.md)。如需接入设计文档检查，可在仓库根使用 `npx @google/design.md lint examples/tsx/DESIGN.md`；当前未加入项目必跑检查。
