# Upstream protocol benchmark

Component framework requested: SDK default. Engine experiments are separate from the original baseline.

Simulator only; three-round arithmetic means. Original source pins, exact histories, timer boundary, adaptations and full samples: [results.json](results.json). Solid WXML and Solid TSX are separate arms; TSX uses generated named templates. Historical iPhone XR numbers are not comparable.

| Case | Step | native ms | vue ms | solid ms | solid-tsx ms |
| --- | --- | ---: | ---: | ---: | ---: |
| small | add-100 | 34.3 | 39.7 | 39.0 | 49.3 |
| small | add-200 | 34.0 | 40.3 | 36.3 | 48.7 |
| small | add-300 | 35.7 | 42.3 | 40.3 | 56.7 |
| small | add-400 | 39.0 | 46.3 | 43.7 | 64.0 |
| small | add-500 | 45.3 | 53.3 | 52.7 | 67.3 |
| small | add-600 | 46.0 | 57.0 | 53.3 | 76.0 |
| small | add-700 | 50.7 | 60.7 | 58.7 | 78.0 |
| small | add-800 | 55.3 | 68.0 | 63.0 | 86.0 |
| small | add-900 | 59.0 | 75.3 | 73.0 | 93.3 |
| small | add-1000 | 64.3 | 74.0 | 71.7 | 100.7 |
| small | deleteAll | 59.0 | 60.0 | 63.7 | 69.3 |
| small | addLot | 166.0 | 224.3 | 237.7 | 286.7 |
| small | update | 52.3 | 64.3 | 60.0 | 30.7 |
| small | updateAll | 52.7 | 66.7 | 61.7 | 94.7 |
| small | deleteOne | 55.0 | 62.0 | 58.3 | 82.0 |
| small-background | background-1000 | 28.7 | 34.0 | 32.3 | no submission / n/a |
| small-background | add-100 | 42.0 | 48.0 | 49.7 | 47.3 |
| small-background | add-200 | 42.0 | 49.3 | 48.3 | 51.3 |
| small-background | add-300 | 47.3 | 54.0 | 52.0 | 52.3 |
| small-background | add-400 | 48.7 | 58.0 | 55.7 | 62.0 |
| small-background | add-500 | 55.7 | 62.3 | 60.0 | 64.3 |
| small-background | add-600 | 58.3 | 68.7 | 63.3 | 75.3 |
| small-background | add-700 | 65.0 | 73.7 | 75.7 | 77.3 |
| small-background | add-800 | 66.0 | 75.3 | 75.0 | 88.3 |
| small-background | add-900 | 75.0 | 83.0 | 91.0 | 90.3 |
| small-background | add-1000 | 77.3 | 86.3 | 85.7 | 111.0 |
| small-background | deleteAll | 69.3 | 72.7 | 74.7 | 69.3 |
| small-background | addLot | 184.3 | 233.7 | 236.0 | 288.3 |
| small-background | update | 66.7 | 72.7 | 71.3 | 27.7 |
| small-background | updateAll | 67.0 | 74.7 | 75.7 | 93.3 |
| small-background | deleteOne | 70.7 | 73.0 | 70.3 | 79.7 |
| large | add-1000 | 194.7 | 259.7 | 261.0 | 328.3 |
| large | add-2000 | 214.3 | 281.7 | 272.7 | 372.0 |
| large | add-3000 | 276.3 | 333.7 | 336.3 | 475.7 |
| large | add-4000 | 340.7 | 384.7 | 395.0 | 561.7 |
| large | add-5000 | 376.0 | 465.7 | 473.7 | 652.0 |
| large-background | background-5000 | 108.0 | 146.0 | 127.0 | no submission / n/a |
| large-background | add-1000 | 253.0 | 320.7 | 311.7 | 320.3 |
| large-background | add-2000 | 303.3 | 352.0 | 330.0 | 380.7 |
| large-background | add-3000 | 345.7 | 422.7 | 409.7 | 476.0 |
| large-background | add-4000 | 411.7 | 491.3 | 476.7 | 559.3 |
| large-background | add-5000 | 474.7 | 558.0 | 523.3 | 685.3 |
| tab | background-1000 | 29.7 | 35.3 | 30.0 | no submission / n/a |
| tab | switch-invalid | 175.0 | 237.0 | 247.7 | 328.7 |
| select-100 | select-100 | 7.3 | 9.0 | 8.7 | 9.0 |
| select-1000 | select-1000 | 22.7 | 23.0 | 23.0 | 24.7 |
| static | page-ready | 585.3 | 579.7 | 585.7 | 573.7 |

No submission is not a measured zero. WXML controls retain the original templates; the TSX arm uses generated templates with the same CSS and native component boundary. Its inactive list stays in the store and is not serialized as an inactive template. Native updates send whole arrays; local selection writes only selected. Full model/props and native count/geometry/class checks are archived under checks/. Native text and row order are not directly inspected. Hello World raw minified bytes (common esbuild, not upstream build tool): native 192 B, vue 23646 B, solid 46187 B, solid-tsx 52775 B.
