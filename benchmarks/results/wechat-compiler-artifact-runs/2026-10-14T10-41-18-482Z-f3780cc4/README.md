# 旧 path 错误的当前安装包对照

[探针](probe.json) 共 20 项：原 16 项 filter/formatter/raw/facade/main 合并，加三种配置/属性请求期间缓存失效交错与一项浅拷贝捕获案例。实际安装包对应模块在隔离 VM 中执行，服务是桩；不会启动 IDE 或改安装包。

三种失效交错均丢弃旧响应；后修缓存不会修复已返回的浅拷贝。普通 main 配置缺根/读失败仍得到空串；非法 truthy 非字符串根能触发 undefined，但没有原故障输入佐证。原始根因仍未解决。

[REA 摘要](rea-summary.json) 对六个已提取成员进行惰性语法分析，Evidence `ev_cc789d2dc60311068f160e01fa4dd36f6c89ce45765cc7e3724ae1101bc08a12`。成员哈希与探针一致，六个文件均解析、无 integrity contradictions；没有执行 bootstrap、没有捕获实际 main/backend 边界，动态路径可能未解析，不能当现场执行证据。摘要保留完整限制，不声称它是完整 REA graph。

复现：仓库根执行 `node benchmarks/probe-wechat-compiler-artifact.mjs`，每次创建新目录。输入源码和安装包/成员哈希在 probe.json，安装包前后哈希相同。当前 Electron 2.02 的缓存行为不反推旧 NW 出错版本。需原故障时 main 返回、backend raw 来源/缓存代次与 filter 捕获对象才能闭环；旧失败不改写。
