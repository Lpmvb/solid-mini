# Hello World 体积分解

与原标准完全相同的五文件和 production esbuild 配置；逐字节核对独立构建。不是上传包体积，也没有改变历史基线或优化运行时。

## native: 192 B

| 来源 | minified bytes |
| --- | ---: |
| <stdin> | 37 |

JS 未分配开销 102 B；其余四文件 53 B。

## vue: 23646 B

| 来源 | minified bytes |
| --- | ---: |
| @vue/reactivity | 15094 |
| @vue-mini/core | 6356 |
| @vue/shared | 1126 |
| <stdin> | 38 |

JS 未分配开销 979 B；其余四文件 53 B。

## solid: 48452 B

| 来源 | minified bytes |
| --- | ---: |
| @solidjs/signals | 40775 |
| src/runtime.ts | 2662 |
| src/list.ts | 2348 |
| src/bridge.ts | 1209 |
| src/json.ts | 913 |
| src/binding.ts | 176 |
| <stdin> | 45 |

JS 未分配开销 271 B；其余四文件 53 B。

Solid 比 Vue 多 24806 B。模块归属不能直接视为可删除收益；需要在保留公开生命周期/绑定语义的前提下单独验证 tree-shaking 或更小入口。原始 metafile、全部依赖源码和哈希见 analysis.json。
