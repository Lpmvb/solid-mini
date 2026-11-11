# Upstream protocol benchmark

Component framework requested: SDK default. Engine experiments are separate from the original baseline.

Simulator only; three-round arithmetic means. Original source pins, exact histories, timer boundary, adaptations and full samples: [results.json](results.json). Solid WXML and Solid TSX are separate arms; TSX uses generated named templates. Historical iPhone XR numbers are not comparable.

| Case | Step | native ms | vue ms | solid ms | solid-tsx ms |
| --- | --- | ---: | ---: | ---: | ---: |
| small | add-100 | 30.7 | 44.3 | 36.3 | 49.3 |
| small | add-200 | 29.3 | 40.3 | 37.0 | 48.7 |
| small | add-300 | 33.3 | 43.0 | 42.7 | 49.3 |
| small | add-400 | 37.0 | 47.7 | 46.0 | 60.3 |
| small | add-500 | 43.7 | 53.3 | 53.0 | 68.0 |
| small | add-600 | 44.0 | 53.3 | 53.7 | 71.7 |
| small | add-700 | 51.7 | 63.0 | 60.0 | 83.7 |
| small | add-800 | 58.7 | 66.0 | 65.0 | 88.0 |
| small | add-900 | 61.0 | 72.7 | 73.0 | 90.0 |
| small | add-1000 | 66.3 | 78.0 | 77.0 | 106.7 |
| small | deleteAll | 55.7 | 61.7 | 61.7 | 70.7 |
| small | addLot | 163.7 | 221.3 | 224.7 | 274.7 |
| small | update | 56.3 | 65.3 | 63.0 | 30.3 |
| small | updateAll | 55.3 | 64.0 | 64.7 | 95.0 |
| small | deleteOne | 62.3 | 64.7 | 61.3 | 83.3 |
| small-background | background-1000 | 28.7 | 37.7 | 34.7 | no submission / n/a |
| small-background | add-100 | 44.3 | 53.0 | 55.0 | 43.7 |
| small-background | add-200 | 46.0 | 50.3 | 50.3 | 48.0 |
| small-background | add-300 | 49.7 | 54.3 | 53.3 | 53.7 |
| small-background | add-400 | 52.3 | 59.0 | 60.0 | 64.0 |
| small-background | add-500 | 59.3 | 67.3 | 63.7 | 69.0 |
| small-background | add-600 | 61.3 | 69.0 | 68.0 | 72.7 |
| small-background | add-700 | 67.0 | 75.7 | 74.3 | 77.0 |
| small-background | add-800 | 71.3 | 81.3 | 80.3 | 88.3 |
| small-background | add-900 | 74.3 | 87.3 | 84.3 | 89.0 |
| small-background | add-1000 | 81.0 | 91.3 | 88.3 | 102.7 |
| small-background | deleteAll | 74.0 | 76.7 | 76.7 | 70.3 |
| small-background | addLot | 181.3 | 231.7 | 235.7 | 287.0 |
| small-background | update | 71.0 | 78.7 | 75.3 | 31.3 |
| small-background | updateAll | 73.3 | 78.7 | 78.7 | 90.7 |
| small-background | deleteOne | 72.0 | 79.0 | 78.3 | 79.3 |
| large | add-1000 | 193.0 | 248.7 | 254.7 | 315.3 |
| large | add-2000 | 220.0 | 275.3 | 278.0 | 367.0 |
| large | add-3000 | 272.3 | 343.3 | 337.3 | 450.7 |
| large | add-4000 | 322.3 | 421.7 | 417.7 | 543.3 |
| large | add-5000 | 371.0 | 472.7 | 474.3 | 619.7 |
| large-background | background-5000 | 113.0 | 151.0 | 132.0 | no submission / n/a |
| large-background | add-1000 | 263.7 | 326.7 | 328.3 | 324.0 |
| large-background | add-2000 | 311.7 | 356.3 | 358.7 | 385.3 |
| large-background | add-3000 | 375.3 | 432.7 | 423.7 | 451.0 |
| large-background | add-4000 | 422.3 | 502.0 | 504.0 | 561.3 |
| large-background | add-5000 | 471.7 | 577.3 | 544.0 | 622.7 |
| tab | background-1000 | 28.0 | 35.7 | 31.0 | no submission / n/a |
| tab | switch-invalid | 171.7 | 232.7 | 235.7 | 318.7 |
| select-100 | select-100 | 7.3 | 9.7 | 8.7 | 9.7 |
| select-1000 | select-1000 | 24.7 | 23.0 | 22.7 | 27.3 |
| static | page-ready | 601.0 | 573.3 | 613.3 | 586.0 |

No submission is not a measured zero. WXML controls retain the original templates; the TSX arm uses generated templates with the same CSS and native component boundary. Its inactive list stays in the store and is not serialized as an inactive template. Native updates send whole arrays; local selection writes only selected. Full model/props and native count/geometry/class checks are archived under checks/. Native text and row order are not directly inspected. Hello World raw minified bytes (common esbuild, not upstream build tool): native 192 B, vue 23646 B, solid 46187 B, solid-tsx 53205 B.
