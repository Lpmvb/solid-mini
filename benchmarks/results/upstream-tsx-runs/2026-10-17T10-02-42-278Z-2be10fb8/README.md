# Upstream protocol benchmark

Component framework requested: SDK default. Engine experiments are separate from the original baseline.

Simulator only; three-round arithmetic means. Original source pins, exact histories, timer boundary, adaptations and full samples: [results.json](results.json). Solid WXML and Solid TSX are separate arms; TSX uses generated named templates. Historical iPhone XR numbers are not comparable.

| Case | Step | native ms | vue ms | solid ms | solid-tsx ms |
| --- | --- | ---: | ---: | ---: | ---: |
| small | add-100 | 33.3 | 40.7 | 40.0 | 67.3 |
| small | add-200 | 32.0 | 40.0 | 41.0 | 72.0 |
| small | add-300 | 35.7 | 43.7 | 40.7 | 76.7 |
| small | add-400 | 39.3 | 46.3 | 45.3 | 82.0 |
| small | add-500 | 43.7 | 54.7 | 51.0 | 87.3 |
| small | add-600 | 47.3 | 54.7 | 54.3 | 98.7 |
| small | add-700 | 50.7 | 60.0 | 56.7 | 103.0 |
| small | add-800 | 53.0 | 67.3 | 64.0 | 112.0 |
| small | add-900 | 57.7 | 70.3 | 69.3 | 118.3 |
| small | add-1000 | 66.0 | 75.0 | 75.7 | 141.0 |
| small | deleteAll | 56.7 | 59.3 | 60.0 | 70.7 |
| small | addLot | 161.0 | 223.7 | 227.7 | 490.3 |
| small | update | 53.0 | 59.7 | 59.7 | 52.7 |
| small | updateAll | 52.0 | 69.0 | 65.7 | 139.0 |
| small | deleteOne | 54.3 | 61.0 | 59.0 | 89.7 |
| small-background | background-1000 | 27.7 | 35.0 | 31.7 | no submission / n/a |
| small-background | add-100 | 42.0 | 47.3 | 50.0 | 70.7 |
| small-background | add-200 | 44.7 | 49.7 | 49.0 | 67.0 |
| small-background | add-300 | 48.3 | 51.3 | 51.3 | 75.3 |
| small-background | add-400 | 49.3 | 57.3 | 56.3 | 86.7 |
| small-background | add-500 | 54.3 | 62.3 | 59.0 | 87.7 |
| small-background | add-600 | 59.0 | 66.0 | 65.3 | 98.3 |
| small-background | add-700 | 62.7 | 71.3 | 72.3 | 103.7 |
| small-background | add-800 | 66.7 | 76.0 | 73.3 | 112.7 |
| small-background | add-900 | 70.3 | 85.0 | 84.0 | 120.3 |
| small-background | add-1000 | 75.3 | 85.7 | 84.3 | 128.3 |
| small-background | deleteAll | 70.3 | 71.0 | 71.0 | 69.3 |
| small-background | addLot | 176.0 | 236.0 | 227.3 | 464.7 |
| small-background | update | 64.3 | 73.7 | 68.7 | 52.3 |
| small-background | updateAll | 68.0 | 76.0 | 75.3 | 138.0 |
| small-background | deleteOne | 65.7 | 75.3 | 73.0 | 91.3 |
| large | add-1000 | 186.7 | 239.7 | 246.3 | 515.3 |
| large | add-2000 | 203.7 | 265.3 | 267.3 | 572.0 |
| large | add-3000 | 261.0 | 334.0 | 321.7 | 660.3 |
| large | add-4000 | 296.3 | 402.3 | 374.7 | 794.0 |
| large | add-5000 | 372.3 | 449.3 | 436.7 | 863.7 |
| large-background | background-5000 | 109.7 | 140.0 | 120.0 | no submission / n/a |
| large-background | add-1000 | 257.3 | 314.7 | 304.7 | 522.0 |
| large-background | add-2000 | 283.7 | 342.7 | 336.7 | 557.0 |
| large-background | add-3000 | 335.7 | 409.3 | 401.7 | 691.7 |
| large-background | add-4000 | 416.3 | 491.7 | 466.0 | 769.3 |
| large-background | add-5000 | 462.3 | 564.0 | 518.3 | 864.0 |
| tab | background-1000 | 27.3 | 35.0 | 29.7 | no submission / n/a |
| tab | switch-invalid | 170.3 | 226.7 | 226.3 | 509.0 |
| select-100 | select-100 | 7.7 | 8.7 | 8.0 | 10.0 |
| select-1000 | select-1000 | 22.0 | 20.0 | 22.3 | 27.7 |
| static | page-ready | 581.3 | 572.0 | 596.7 | 573.0 |

No submission is not a measured zero. WXML controls retain the original templates; the TSX arm uses generated templates with the same CSS and native component boundary. Its inactive list stays in the store and is not serialized as an inactive template. Native updates send whole arrays; local selection writes only selected. Full model/props and native count/geometry/class checks are archived under checks/. Native text and row order are not directly inspected. Hello World raw minified bytes (common esbuild, not upstream build tool): native 192 B, vue 23646 B, solid 46187 B, solid-tsx 51495 B.
