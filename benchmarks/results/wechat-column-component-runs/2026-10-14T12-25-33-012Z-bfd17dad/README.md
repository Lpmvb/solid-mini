# 含 Vue Mini 的四组聚焦矩阵：失败保留

本次失败，正式样本为 0。原生组 100/1000/5000 行全步骤、Vue Mini 100/1000 行全步骤及 5000 行安装与九个常规步骤已通过，共 79 次预热/结构核对；Vue Mini 的 5000 行 move 结构步骤超过 300000 ms。原始数据、pendingSample 和 39 条传输恢复事件见 [results.json](results.json)。不能说 Vue Mini 不会慢，也不能把已通过的部分变成完整矩阵成功。

失败后只读状态与原生导航也超时，保留诊断并核对原产物后，同一工程同一端口仅恢复一次，见 [recovery.json](../../wechat-component-control-recovery-runs/2026-10-14T12-34-22-712Z-c22b5259/recovery.json)。这是性能/通道边界，不是 path undefined 编译失败；没有修改 Vue Mini、安装包、被测应用字节或原失败结果。

后续 `--public-runtime` 只测原生和公开 data/lists，单独记录三轮正式样本。该范围不覆盖这里失败的 Vue Mini 重排，也不覆盖完整旧内部 bridge 矩阵。
