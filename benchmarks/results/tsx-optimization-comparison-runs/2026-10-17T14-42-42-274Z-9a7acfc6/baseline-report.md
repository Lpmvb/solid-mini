# Native / Vue Mini / Solid WXML / Solid TSX 同协议对比

2026-10-17按用户要求重新完整执行，四组模拟器测量及独立审计通过。TSX 的列表创建、整表更新和切换仍明显偏慢；本轮建立可复核基线，没有宣称这些开销已经修复。

## 协议与验收

沿用用户指定上游的操作历史与三轮算术平均，不丢弃慢值、不混入旧423条WXML结果。564条测量记录形成188个结果格，其中9条TSX隐藏列表记录没有原生提交，耗时为null，不是0 ms。另有576次动态、12次静态校验全部通过；SDK异常0、恢复重试0。计时从目标端业务入口到最后一次原生callback，使用Date.now；完整逻辑模型/props、原生数量、几何和class独立核对，未直接读取每行原生文本及顺序。

四组请求相同SDK默认组件配置；未取得本轮双端实际引擎捕获，不能将配置标签当作引擎执行证明。TSX使用实际编译器生成命名模板，与保留原模板的WXML组不是逐字节相同；CSS及原生组件边界相同。隐藏列表保留在JS store中，未序列化到未激活模板。没有使用实验列投影、虚拟列表、手工flush或稀疏补丁替换上游Native整表提交。设备与物理输入不在本次验收范围。

运行环境为Apple M2、Node 24.22.0、Vue Mini 1.2.16、Solid 2.0.0-rc.14、微信SDK 3.16.2；工具模拟器配置390×753（iPhone 12/13 Pro配置，并非真机）。动态计时到最后一次原生callback，静态指标为页面ready；三轮轮换执行顺序。

[协议及固定来源](../upstream-standard/README.md#separate-tsx-comparison)、[原始样本及全部补丁](upstream-tsx-runs/2026-10-17T12-17-25-383Z-2792f429/results.json)、[逐步结果](upstream-tsx-runs/2026-10-17T12-17-25-383Z-2792f429/README.md)、[独立审计](upstream-standard-audit-runs/2026-10-17T12-36-25-674Z-3cc6cdac/audit.json)。

## 三轮算术平均

单位ms，每格3条记录；no submission / n/a不参与数值排名。静态page-ready属于单独的页面就绪指标，不能与动态callback相加。

静态截图复核：Native/Vue/WXML三张PNG的SHA-256相同；[TSX截图](upstream-tsx-runs/2026-10-17T12-17-25-383Z-2792f429/static-solid-tsx.png)与[Native截图](upstream-tsx-runs/2026-10-17T12-17-25-383Z-2792f429/static-native.png)存在行内文字间距及换行差异，原因待定位。因此TSX静态ready仅为当前生成页面的就绪记录，不作为像素一致的性能比较；动态行文本/顺序也不在原生直接读取的校验范围内。

| Case | Step | native ms | vue ms | solid ms | solid-tsx ms |
| --- | --- | ---: | ---: | ---: | ---: |
| small | add-100 | 32.7 | 38.0 | 40.3 | 70.0 |
| small | add-200 | 33.3 | 40.3 | 38.7 | 68.7 |
| small | add-300 | 36.0 | 42.3 | 41.7 | 72.3 |
| small | add-400 | 39.7 | 46.3 | 45.7 | 87.0 |
| small | add-500 | 44.7 | 54.0 | 51.0 | 87.7 |
| small | add-600 | 47.0 | 55.0 | 56.0 | 97.0 |
| small | add-700 | 51.3 | 61.0 | 61.3 | 102.7 |
| small | add-800 | 54.3 | 68.3 | 63.7 | 119.7 |
| small | add-900 | 58.3 | 73.7 | 70.0 | 120.7 |
| small | add-1000 | 66.3 | 77.3 | 79.0 | 144.0 |
| small | deleteAll | 57.0 | 59.0 | 59.0 | 71.3 |
| small | addLot | 160.0 | 236.7 | 230.3 | 478.7 |
| small | update | 53.7 | 61.7 | 60.0 | 57.7 |
| small | updateAll | 53.0 | 67.7 | 62.7 | 141.0 |
| small | deleteOne | 60.7 | 62.3 | 59.7 | 92.3 |
| small-background | background-1000 | 27.7 | 34.7 | 31.7 | no submission / n/a |
| small-background | add-100 | 43.0 | 48.7 | 53.0 | 71.3 |
| small-background | add-200 | 44.3 | 49.7 | 51.7 | 66.7 |
| small-background | add-300 | 49.0 | 51.7 | 52.7 | 78.3 |
| small-background | add-400 | 50.7 | 59.0 | 60.7 | 83.3 |
| small-background | add-500 | 62.7 | 62.0 | 64.0 | 86.7 |
| small-background | add-600 | 59.7 | 68.3 | 70.7 | 100.0 |
| small-background | add-700 | 67.7 | 73.7 | 73.7 | 107.0 |
| small-background | add-800 | 71.0 | 78.0 | 75.7 | 112.7 |
| small-background | add-900 | 75.7 | 85.7 | 85.3 | 119.7 |
| small-background | add-1000 | 79.0 | 90.0 | 89.0 | 134.0 |
| small-background | deleteAll | 70.7 | 73.3 | 74.7 | 68.7 |
| small-background | addLot | 178.0 | 232.3 | 238.0 | 472.7 |
| small-background | update | 74.0 | 74.7 | 74.7 | 58.3 |
| small-background | updateAll | 70.7 | 76.7 | 79.0 | 141.0 |
| small-background | deleteOne | 70.7 | 74.7 | 77.3 | 95.0 |
| large | add-1000 | 196.3 | 246.0 | 256.0 | 517.0 |
| large | add-2000 | 215.0 | 269.0 | 277.0 | 553.0 |
| large | add-3000 | 261.3 | 328.3 | 326.7 | 697.3 |
| large | add-4000 | 310.7 | 408.0 | 407.3 | 797.7 |
| large | add-5000 | 370.7 | 453.3 | 452.0 | 907.0 |
| large-background | background-5000 | 113.0 | 147.0 | 127.0 | no submission / n/a |
| large-background | add-1000 | 254.3 | 318.0 | 318.7 | 515.3 |
| large-background | add-2000 | 301.0 | 355.0 | 343.3 | 573.0 |
| large-background | add-3000 | 353.0 | 415.7 | 411.0 | 673.7 |
| large-background | add-4000 | 411.0 | 492.7 | 472.7 | 794.0 |
| large-background | add-5000 | 494.7 | 550.3 | 525.3 | 886.3 |
| tab | background-1000 | 28.7 | 35.7 | 31.3 | no submission / n/a |
| tab | switch-invalid | 176.3 | 232.7 | 238.7 | 498.3 |
| select-100 | select-100 | 8.3 | 8.7 | 8.7 | 10.3 |
| select-1000 | select-1000 | 23.3 | 21.0 | 21.3 | 29.7 |
| static | page-ready | 574.0 | 570.0 | 593.3 | 572.3 |

## 结论与后续

5000行步骤是前台列表从4000新增1000至5000行，本次Native / Vue Mini / Solid WXML / Solid TSX为370.7 / 453.3 / 452.0 / 907.0 ms；不是一次创建5000行。清空后一次新增1000行为160.0 / 236.7 / 230.3 / 478.7 ms，1000行整表更新53.0 / 67.7 / 62.7 / 141.0 ms。所列创建/更新场景中WXML与Vue接近，TSX创建、整表及切换约为Vue的2倍。TSX单项字段更新57.7 ms与Native 53.7 ms接近，但不能抵消其余差距。下一步应在独立实验中拆分生成模板、响应式计算、序列化、原生提交及callback成本，不能仅根据提交次数或模板差异认定根因。

Hello World同一esbuild配置下的minified业务文件合计：Native 192 B、Vue Mini 23646 B、Solid WXML 46187 B、Solid TSX 51495 B。TSX为六文件且包含vendor，WXML为五文件；不是上传包、gzip或上游原构建器体积。公开运行时此前的内部依赖拆分减少2265 B，见[同配置独立重建](hello-world-optimization-runs/2026-10-17T08-51-23-888Z-963c4dbd/analysis.json)。

## 来源与收尾

[生产产物准备](upstream-tsx-preparation-runs/2026-10-17T10-00-01-366Z-16101ad0/preparation.json)此前核对实际AST编译器来源、7段历史48步和52198个累计props，本次重新构建并封签全部输入产物；[完整实验回归](tsx-compatibility-checks-runs/2026-10-17T12-13-42-966Z-3953b163/checks.json)开发/默认各440项通过，不能冒充完整npm check。运行与审计结束后恢复原自有工程并核对构建，再[归档关闭](wechat-all-authorized-release-runs/2026-10-17T12-36-28-559Z-e049114f/release.json)，最终项目窗口0。[整轮执行回执](vue-mini-rerun-runs/2026-10-17T12-17-01-705Z-3e04fd2c/rerun.json)记录各命令和退出状态。

本次首次完整动态运行在静态截图时遇到SDK `saveFile`额度错误，整轮[失败记录](upstream-tsx-runs/2026-10-17T11-48-54-918Z-64cfb209/results.json)原样保留，不拼入本表。只读检查显示saved-file列表为空，内部额度根因未证明；改为在业务计时及原生校验结束后直接截取精确页面renderer，前后核对build/route及target/PID/PNG，避免wx.saveFile且未删除沙盒文件。修正后新工程重新跑完全部三轮，四组截图均通过审计。[只读诊断及helper验证](upstream-screenshot-quota-runs/2026-10-17T12-08-08-123Z-016126e4/direct-helper.json)。

[此前通过的四组基线](upstream-tsx-runs/2026-10-17T10-02-42-278Z-2be10fb8/results.json)保留为历史测量，本报告已切换为上述新一轮数据。

[剩余待办按优先级](../../.agents/docs/work-plan.md#当前剩余工作的优先级)。本报告为AI整理，未经人工vouch；历史编译、身份和内存反例保持各自失败状态。
