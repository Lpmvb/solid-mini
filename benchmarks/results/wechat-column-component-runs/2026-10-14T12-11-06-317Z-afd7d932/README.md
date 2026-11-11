# 完整旧组件矩阵：失败保留

本次完整矩阵失败，0 个正式样本；238 次预热/结构核对通过后，framework-split-component 的 5000 行 install 超过 300000 ms 总预算。失败 job id、45 条传输超时恢复、原始输入/产物和 pendingSample 见 [results.json](results.json)。不能从已完成的局部核对给完整矩阵标为成功。

同组 1000 行的安装、更新、条件与结构步骤全部通过；工具单次 RPC 超时通过只读同一个 job 恢复，未重复执行页面操作。5000 行则耗尽总预算，随后独立 evaluate 与原生 reLaunch 都超时。诊断和一次同工程同端口的通道恢复见 [recovery.json](../../wechat-component-control-recovery-runs/2026-10-14T12-25-04-894Z-283f9125/recovery.json)：恢复前核对在线/归档产物，重开一次后重新核对构建身份与原产物，无修改安装包或应用字节。

本次不是 path undefined 编译失败；通道恢复不关闭旧编译根因，也不将本失败晋级。后续公开 API 的四组聚焦矩阵独立产生结果，不补写本次旧矩阵缺失的样本。
