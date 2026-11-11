# TSX 首个切片：微信模拟器验证

7 次原生 WXML 节点核对通过，SDK exception 0。详见 [verification.json](verification.json) 与 [运行状态](run.json)。这是一轮语义验证，没有性能采样或物理输入结论。

| 步骤 | 结果 |
| --- | --- |
| 初始 | count=0、step=1，存在增量按钮 |
| 增加 | count=1 |
| 父 props 更新 | step=2，count 保持 1 |
| 闭包读取最新 props | count=3 |
| Show 隐藏 | 计数/步长/增量按钮节点消失，fallback 出现 |
| Show 重建 | count=0、step=2，生成新事件 ID |
| 分发旧事件 ID | count 仍为 0 |

所有步骤查询真实原生节点 dataset 与矩形坐标；事件使用该 dataset 显式调用页面分发入口，未触发真实鼠标/触屏。没有据此证明原生 bindtap 的物理输入链路、列表、原生组件、性能或真机兼容。

同一个 9573 端口、同一个 TSX 构建。首轮 verifier 请求 rect 后误读未请求的 width/height，误报不可见；[首轮失败](../2026-10-14T08-19-24-527Z-a871d765/verification.json) 原样保留。修正坐标断言后，先核对全部应用输入与封签产物，仅连接既有窗口，没有重新编译/重开；本轮另存 verifier 与原报告哈希。成功后关闭 TSX 工程一次、恢复原无计时插桩性能工程一次，并验证原构建 ID。切换是测试收尾，不是编译故障修复。

`artifacts/` 保存实际使用的 8 个构建文件。运行末尾，应用输入、在线工程与归档文件哈希均通过。后补 JSX 实体转换属于 Node 编译回归，模拟器输入哈希保留原版本；本次运行不覆盖该后补能力。
