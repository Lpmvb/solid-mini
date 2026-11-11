# 当前 API 的生产包体积

生成于 2026-11-11T00:48:19.022Z，运行 2026-11-11T00-48-18-900Z-0ca423e7。esbuild 0.28.2，Node v26.13.0 / zlib 1.3.2.1-motley-456ae73；Solid signals 2.0.0-rc.14、Vue Mini 1.2.16、Vue reactivity 3.5.43。

每个入口保留列出的导出，使用相同 neutral / ES2020 / production / CommonJS / minify 配置，包含 Promise 版 queueMicrotask 回退。表中只含运行时与实际被选中的依赖，不含工作负载、模板、类型或 TSX；不是小程序上传包、首次安装时间或冷启动排名。

| 入口 | 保留导出数 | minified B | gzip B（level 9） |
| --- | ---: | ---: | ---: |
| [solid-basic](solid-basic.cjs) | 7 | 56890 | 20819 |
| [vue-basic](vue-basic.cjs) | 7 | 28997 | 9856 |
| [solid-lists](solid-lists.cjs) | 9 | 61028 | 22358 |
| [solid-full](solid-full.cjs) | 101 | 119342 | 42679 |
| [vue-full](vue-full.cjs) | 66 | 33932 | 11265 |

基础入口各保留 Page / Component、signal 或 ref、memo 或 computed、store 或 reactive、ready 与 cleanup。Solid 列表入口在其基础上保留 createList / bindList，gzip 增量为 1539 B；两个 full 入口保留各自所有运行时导出，功能集合不同，不能当作等功能排名。实际业务只使用部分能力时，tree shaking 的产物可能不同；每个入口源码及完整导出清单都保存在本目录。

每组都做第二次独立构建并断言字节和 metafile 相同；gzip 产物解压后与 bundle 一致。保留的 bundle 在无 DOM、process、require 和原生 queueMicrotask 的 VM 内验证页面更新、ready、cleanup 与卸载后停止提交；列表入口还验证 createList 稀疏补丁与 bindList 更新。VM 验证不代表微信 WXML 或设备启动验收。

本次测量前后校验源码、实际打包依赖、已安装包 manifest、锁文件和产物哈希；实际 cjs、gz、入口、metafile 与 [size.json](size.json) 一起保留。旧体积报告保持原样，本次不重标旧报告。复跑：`npm run benchmark:size`。
