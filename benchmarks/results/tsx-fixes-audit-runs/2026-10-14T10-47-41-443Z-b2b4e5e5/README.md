# 四项处理的来源与检查核对

当前 Node、模拟器性能和应用功能报告均 complete；记录的输入、产物与截图全部匹配。应用报告使用其自身 inputs/runtimeInputs/artifacts/screenshots 字典契约，未强行套用性能报告 schema。交错对照当前 worker/来源与两臂归档产物匹配；安装包探针源码匹配，20 项通过，原根因仍未闭环。

开发/默认各 85 项公开检查与各 147 项实验检查通过，原始日志归档为 check.log / experimental.log；测试源码和日志哈希见 [audit.json](audit.json)。这是只读来源核对，不是新性能测量。先前通用 auditReport 错读应用截图字典的失败核对保持失败，未访问或改变微信窗口。
