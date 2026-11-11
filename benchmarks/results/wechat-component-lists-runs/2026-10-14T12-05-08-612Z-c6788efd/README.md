# 组件内部多行 lists 模拟器验收

100 / 1000 / 5000 行，每个规模 16 项，共 48 项通过，SDK exception 0，单 bridge 在途提交峰值 1。完整记录见 [verification.json](verification.json)，原工程构建身份已恢复并核对。82 项输入、9 个产物前后封签匹配。

公开 defineComponent 同时绑定 createList 与 bindList 两套完整列表，共用一个 bridge。逐项核对初始空表、安装、单行更新、隐藏、隐藏更新、data 与两套 lists 合并提交、显示、切换列表、移动、移动后更新、删除、追加、清空、重建、组件卸载及卸载后旧引用不再提交。所有步骤检查独立业务模型、data、精确补丁路径、独立 JSON 重放、原生 callback、真实 WXML 节点身份/字段/24px 高度与 HIGH/LOW 分支。

两套列表始终各保留 n 行数据，WXML 通过分支切换渲染其中一套，最多同时渲染 5000 行。本次不覆盖 10000 行同时显示：此前双表同时显示失败，直接原生 setData 控制也未确认，原始证据见 [边界诊断](../../wechat-component-boundary-runs/2026-10-14T12-11-31-904Z-ebe4843e/README.md)。不能据此宣称硬性行数上限、内部根因已明，或该失败已经修复。

这是模拟器功能验收，不是公平性能对比、物理输入或真机验收。三次失败及 verifier-only 恢复均保留，没有把失败改成成功：首次空表期望错误、其次跨 realm 参数未规范化、第三次双表同时渲染未收敛。

复跑：`node benchmarks/verify-wechat-component-lists.mjs --previous-project=<已打开工程绝对路径> --previous-build=<构建标识>`。每次生成独立工程和结果目录；切换前保存旧工程路径及构建身份，成功后恢复并验证。
