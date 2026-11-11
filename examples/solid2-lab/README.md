# Solid 2 交互实验室

一个独立的微信小程序 Demo，演示仓库锁定的 Solid 2.0.0-rc.14 核心能力。页面采用中文交互和本地延时服务，不依赖后端、网络域名或密钥；没有 `setup` 或业务 `definePage`，页面就是返回 JSX 的函数组件。

## 运行

在仓库根目录执行：

```sh
npm run build:solid2-lab
```

在微信开发者工具中导入 **`examples/solid2-lab` 文件夹**，使用该目录的 `project.config.json`，编译后进入首页。`miniprogram/` 是生成目录，不直接编辑。默认 AppID 是 `touristappid`；手机预览需要换成自己有权限的真实 AppID。

持续开发：

```sh
npm run dev:solid2-lab
```

watch 重建产物，微信工具负责重新编译；这不是自动保留组件状态的 HMR。

## 四个实验

| 区域 | 怎么操作 | 应看到什么 |
| --- | --- | --- |
| 等待，也有边界 | 等待首屏加载；点重新加载、模拟失败、恢复并重试 | 约 0.9 秒加载提示；失败进入错误 fallback；重试显示新响应，旧请求不会覆盖新结果 |
| 先回应，再确认 | 点收藏 +1，然后试失败并回滚 | 可见值立即加一，已保存值约 1.1 秒后更新；失败时可见值回滚，按钮在请求期间禁用 |
| 异步报告 | 展开报告，再操作收藏 | lazy 组件读取同一乐观值，提交和回滚都会更新报告 |
| 顺序变，身份不变 | 点某一行完成，再倒序；切换只看待办/查看全部 | store 与统计同步；重排保留本行点击数，被筛选移除后重新显示则从零开始 |
| 决定内容何时出现 | 看默认顺序模式；切换独立模式，卸载再挂载 | 慢卡片 1.8 秒、快卡片 0.45 秒；顺序模式让快卡片等前面的慢卡片，独立模式先显示快卡片 |

## 源码入口

- [home.tsx](src/home.tsx)：异步 memo、Loading/Errored、generator action、optimistic、store、For、Reveal、Context、成员组件及 props spread。
- [report.tsx](src/report.tsx)：动态导入的 lazy 逻辑组件；目前仍随主包构建，不是微信分包。
- [api.ts](src/api.ts)：本地模拟服务，替换成真实接口时保留返回的 Promise 类型。
- [app.wxss](src/app.wxss)：原生样式；[构建配置](solid-mini.config.mjs)声明页面和共享 App。

## 编码注意

1. Solid 2 写入异步提交。保存函数用同步 `inFlight` 锁防止连续 tap 在 `pending` 生效前重复请求；`pending` 用于更新界面。
2. 错误边界 reset 可能重新计算资源。每次请求意图创建一个 Promise，memo 读取它；同一请求的重算复用 Promise。重试先更新请求，再在下一微任务 reset，避免读到旧的失败资源。
3. generator action 先写乐观层、`yield` 保存，成功后才提交 canonical 值。拒绝要在调用处捕获；渲染错误边界不接管事件 Promise。
4. `For keyed={task => task.id}` 下，子函数参数是行 accessor，读取 `task()`。身份不变的重排保留局部状态；筛选导致卸载就会清理状态。
5. 原生 props spread 必须有有限键类型。`UI.Button` 将 children 单独转发，原生部分只展开 `id`、`onTap`、`disabled`。JSX 类型从 `solid-mini/jsx-runtime` 导入。
6. 资源计算保持纯读取；网络请求在明确的请求意图处创建。保存的晚到结果检查组件是否仍挂载，卸载后不更新业务状态。

## 验证与边界

[四项交互回归](../../tests/solid2-lab.test.mjs)通过实际编译产物的无 DOM VM 检查：异步过期/失败/恢复、乐观提交与回滚/重复点击、列表身份、Reveal 顺序，以及卸载后不再写入原生宿主。完整检查入口 `npm run check` 同时包含本 Demo 的类型检查与构建。

本轮完整检查：开发版和默认版各 138 项通过，类型、计数器冒烟及五个 TSX 示例构建全部通过。

本 Demo 尚未做微信模拟器界面、真机和性能验收；VM 不代替原生视觉与触控验证。没有输入框，不恢复此前暂停的输入问题排查。[完整支持边界](../../docs/solid2-compatibility.md)继续适用。
