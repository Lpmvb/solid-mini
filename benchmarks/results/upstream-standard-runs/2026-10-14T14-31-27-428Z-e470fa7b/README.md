# Upstream protocol benchmark

Simulator only; three-round arithmetic means. Original source pins, exact histories, timer boundary, adaptations and full samples: [results.json](results.json). Solid uses the public WXML API, not TSX. Historical iPhone XR numbers are not comparable.

| Case | Step | Native ms | Vue Mini ms | Solid Mini ms |
| --- | --- | ---: | ---: | ---: |
| small | add-100 | 56.7 | 70.0 | 67.0 |
| small | add-200 | 59.0 | 64.0 | 65.3 |
| small | add-300 | 66.3 | 74.0 | 72.3 |
| small | add-400 | 74.0 | 81.0 | 79.7 |
| small | add-500 | 82.3 | 100.0 | 94.3 |
| small | add-600 | 92.3 | 106.3 | 104.3 |
| small | add-700 | 99.0 | 113.0 | 112.7 |
| small | add-800 | 105.3 | 131.3 | 122.7 |
| small | add-900 | 118.0 | 129.3 | 127.3 |
| small | add-1000 | 138.0 | 141.7 | 141.3 |
| small | deleteAll | 177.3 | 175.0 | 180.7 |
| small | addLot | 452.3 | 530.0 | 544.7 |
| small | update | 76.7 | 83.0 | 94.7 |
| small | updateAll | 92.0 | 102.7 | 107.3 |
| small | deleteOne | 76.7 | 90.0 | 97.0 |
| small-background | background-1000 | 34.7 | 34.7 | 31.0 |
| small-background | add-100 | 73.0 | 80.3 | 73.7 |
| small-background | add-200 | 76.0 | 85.0 | 88.3 |
| small-background | add-300 | 82.3 | 93.7 | 89.0 |
| small-background | add-400 | 94.7 | 106.3 | 156.3 |
| small-background | add-500 | 100.7 | 115.0 | 135.7 |
| small-background | add-600 | 123.7 | 122.7 | 123.7 |
| small-background | add-700 | 116.0 | 142.0 | 131.3 |
| small-background | add-800 | 129.0 | 140.0 | 135.7 |
| small-background | add-900 | 134.0 | 150.0 | 157.7 |
| small-background | add-1000 | 144.0 | 159.3 | 162.0 |
| small-background | deleteAll | 194.3 | 199.7 | 194.7 |
| small-background | addLot | 465.3 | 576.7 | 542.7 |
| small-background | update | 101.0 | 108.0 | 105.7 |
| small-background | updateAll | 117.0 | 128.0 | 121.3 |
| small-background | deleteOne | 105.7 | 106.7 | 105.7 |
| large | add-1000 | 333.0 | 491.3 | 414.0 |
| large | add-2000 | 465.0 | 672.0 | 503.7 |
| large | add-3000 | 735.7 | 1171.7 | 718.0 |
| large | add-4000 | 392.3 | 1422.7 | 1002.3 |
| large | add-5000 | 481.7 | 1979.0 | 1411.7 |
| large-background | background-5000 | 120.3 | 171.0 | 136.3 |
| large-background | add-1000 | 319.3 | 489.3 | 476.7 |
| large-background | add-2000 | 363.3 | 608.7 | 767.3 |
| large-background | add-3000 | 458.3 | 762.7 | 1011.0 |
| large-background | add-4000 | 491.3 | 920.0 | 1448.0 |
| large-background | add-5000 | 553.0 | 1180.0 | 1971.0 |
| tab | background-1000 | 26.7 | 35.7 | 29.7 |
| tab | switch-invalid | 248.0 | 355.3 | 328.7 |
| select-100 | select-100 | 7.0 | 7.3 | 7.3 |
| select-1000 | select-1000 | 20.0 | 21.3 | 19.7 |
| static | page-ready | 667.7 | 652.0 | 650.7 |

No submission is not a measured zero. All operations retain the original native templates and CSS. Native updates send whole arrays; local selection writes only selected. Full model/props and native count/geometry/class checks are archived under checks/. Native text and row order are not directly inspected. Hello World raw minified bytes (common esbuild, not upstream build tool): native 192 B, vue 23646 B, solid 48452 B.
