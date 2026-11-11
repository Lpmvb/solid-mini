# Upstream protocol benchmark

Component framework requested: SDK default. Engine experiments are separate from the original baseline.

Simulator only; three-round arithmetic means. Original source pins, exact histories, timer boundary, adaptations and full samples: [results.json](results.json). Solid WXML and Solid TSX are separate arms; TSX uses generated named templates. Historical iPhone XR numbers are not comparable.

| Case | Step | native ms | vue ms | solid ms | solid-tsx ms |
| --- | --- | ---: | ---: | ---: | ---: |
| small | add-100 | 32.7 | 38.0 | 40.3 | 70.0 |
| small | add-200 | 33.3 | 40.3 | 38.7 | 68.7 |
| small | add-300 | 36.0 | 42.3 | 41.7 | 72.3 |
| small | add-400 | 39.7 | 46.3 | 45.7 | 87.0 |
| small | add-500 | 44.7 | 54.0 | 51.0 | 87.7 |
| small | add-600 | 47.0 | 55.0 | 56.0 | 97.0 |
| small | add-700 | 51.3 | 61.0 | 61.3 | 102.7 |
| small | add-800 | 54.3 | 68.3 | 63.7 | 119.7 |
| small | add-900 | 58.3 | 73.7 | 70.0 | 120.7 |
| small | add-1000 | 66.3 | 77.3 | 79.0 | 144.0 |
| small | deleteAll | 57.0 | 59.0 | 59.0 | 71.3 |
| small | addLot | 160.0 | 236.7 | 230.3 | 478.7 |
| small | update | 53.7 | 61.7 | 60.0 | 57.7 |
| small | updateAll | 53.0 | 67.7 | 62.7 | 141.0 |
| small | deleteOne | 60.7 | 62.3 | 59.7 | 92.3 |
| small-background | background-1000 | 27.7 | 34.7 | 31.7 | no submission / n/a |
| small-background | add-100 | 43.0 | 48.7 | 53.0 | 71.3 |
| small-background | add-200 | 44.3 | 49.7 | 51.7 | 66.7 |
| small-background | add-300 | 49.0 | 51.7 | 52.7 | 78.3 |
| small-background | add-400 | 50.7 | 59.0 | 60.7 | 83.3 |
| small-background | add-500 | 62.7 | 62.0 | 64.0 | 86.7 |
| small-background | add-600 | 59.7 | 68.3 | 70.7 | 100.0 |
| small-background | add-700 | 67.7 | 73.7 | 73.7 | 107.0 |
| small-background | add-800 | 71.0 | 78.0 | 75.7 | 112.7 |
| small-background | add-900 | 75.7 | 85.7 | 85.3 | 119.7 |
| small-background | add-1000 | 79.0 | 90.0 | 89.0 | 134.0 |
| small-background | deleteAll | 70.7 | 73.3 | 74.7 | 68.7 |
| small-background | addLot | 178.0 | 232.3 | 238.0 | 472.7 |
| small-background | update | 74.0 | 74.7 | 74.7 | 58.3 |
| small-background | updateAll | 70.7 | 76.7 | 79.0 | 141.0 |
| small-background | deleteOne | 70.7 | 74.7 | 77.3 | 95.0 |
| large | add-1000 | 196.3 | 246.0 | 256.0 | 517.0 |
| large | add-2000 | 215.0 | 269.0 | 277.0 | 553.0 |
| large | add-3000 | 261.3 | 328.3 | 326.7 | 697.3 |
| large | add-4000 | 310.7 | 408.0 | 407.3 | 797.7 |
| large | add-5000 | 370.7 | 453.3 | 452.0 | 907.0 |
| large-background | background-5000 | 113.0 | 147.0 | 127.0 | no submission / n/a |
| large-background | add-1000 | 254.3 | 318.0 | 318.7 | 515.3 |
| large-background | add-2000 | 301.0 | 355.0 | 343.3 | 573.0 |
| large-background | add-3000 | 353.0 | 415.7 | 411.0 | 673.7 |
| large-background | add-4000 | 411.0 | 492.7 | 472.7 | 794.0 |
| large-background | add-5000 | 494.7 | 550.3 | 525.3 | 886.3 |
| tab | background-1000 | 28.7 | 35.7 | 31.3 | no submission / n/a |
| tab | switch-invalid | 176.3 | 232.7 | 238.7 | 498.3 |
| select-100 | select-100 | 8.3 | 8.7 | 8.7 | 10.3 |
| select-1000 | select-1000 | 23.3 | 21.0 | 21.3 | 29.7 |
| static | page-ready | 574.0 | 570.0 | 593.3 | 572.3 |

No submission is not a measured zero. WXML controls retain the original templates; the TSX arm uses generated templates with the same CSS and native component boundary. Its inactive list stays in the store and is not serialized as an inactive template. Native updates send whole arrays; local selection writes only selected. Full model/props and native count/geometry/class checks are archived under checks/. Native text and row order are not directly inspected. Hello World raw minified bytes (common esbuild, not upstream build tool): native 192 B, vue 23646 B, solid 46187 B, solid-tsx 51495 B.
