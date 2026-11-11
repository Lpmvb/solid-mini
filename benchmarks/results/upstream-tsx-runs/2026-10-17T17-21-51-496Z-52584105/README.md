# Upstream protocol benchmark

Component framework requested: SDK default. Engine experiments are separate from the original baseline.

Simulator only; three-round arithmetic means. Original source pins, exact histories, timer boundary, adaptations and full samples: [results.json](results.json). Solid WXML and Solid TSX are separate arms; TSX uses generated named templates. Historical iPhone XR numbers are not comparable.

| Case | Step | native ms | vue ms | solid ms | solid-tsx ms |
| --- | --- | ---: | ---: | ---: | ---: |
| small | add-100 | 34.7 | 37.0 | 39.7 | 45.0 |
| small | add-200 | 35.0 | 38.0 | 38.0 | 49.0 |
| small | add-300 | 35.3 | 39.7 | 39.7 | 51.0 |
| small | add-400 | 40.3 | 47.3 | 43.0 | 64.3 |
| small | add-500 | 46.3 | 52.7 | 50.3 | 71.3 |
| small | add-600 | 46.3 | 56.3 | 57.7 | 78.3 |
| small | add-700 | 51.7 | 60.7 | 58.3 | 82.7 |
| small | add-800 | 57.0 | 66.7 | 66.3 | 90.3 |
| small | add-900 | 60.3 | 72.0 | 76.3 | 93.7 |
| small | add-1000 | 69.0 | 80.7 | 76.0 | 111.0 |
| small | deleteAll | 60.3 | 60.7 | 61.0 | 71.3 |
| small | addLot | 163.0 | 229.3 | 228.0 | 286.7 |
| small | update | 57.7 | 64.0 | 61.0 | 31.3 |
| small | updateAll | 60.0 | 65.3 | 63.3 | 96.0 |
| small | deleteOne | 64.0 | 64.7 | 61.3 | 87.0 |
| small-background | background-1000 | 29.7 | 36.7 | 32.3 | no submission / n/a |
| small-background | add-100 | 47.0 | 51.0 | 51.3 | 43.3 |
| small-background | add-200 | 46.0 | 52.0 | 51.0 | 47.3 |
| small-background | add-300 | 51.3 | 55.0 | 54.0 | 52.0 |
| small-background | add-400 | 52.7 | 62.3 | 62.0 | 62.7 |
| small-background | add-500 | 61.7 | 67.7 | 62.3 | 65.7 |
| small-background | add-600 | 64.3 | 71.0 | 71.7 | 77.7 |
| small-background | add-700 | 68.0 | 78.0 | 80.0 | 79.0 |
| small-background | add-800 | 73.0 | 83.0 | 84.3 | 88.7 |
| small-background | add-900 | 76.7 | 89.0 | 91.0 | 94.3 |
| small-background | add-1000 | 79.3 | 93.0 | 89.0 | 108.7 |
| small-background | deleteAll | 77.3 | 75.7 | 77.3 | 71.0 |
| small-background | addLot | 179.3 | 229.3 | 244.7 | 280.0 |
| small-background | update | 69.7 | 75.7 | 78.3 | 31.3 |
| small-background | updateAll | 73.0 | 78.3 | 80.3 | 97.7 |
| small-background | deleteOne | 72.7 | 79.0 | 76.7 | 84.7 |
| large | add-1000 | 195.3 | 257.0 | 260.7 | 332.0 |
| large | add-2000 | 229.3 | 307.0 | 284.7 | 378.0 |
| large | add-3000 | 288.7 | 343.3 | 354.7 | 464.3 |
| large | add-4000 | 331.0 | 413.3 | 399.3 | 599.0 |
| large | add-5000 | 389.7 | 482.7 | 488.3 | 682.7 |
| large-background | background-5000 | 114.0 | 151.0 | 135.3 | no submission / n/a |
| large-background | add-1000 | 266.0 | 350.3 | 330.0 | 336.7 |
| large-background | add-2000 | 304.0 | 381.0 | 366.0 | 387.3 |
| large-background | add-3000 | 375.7 | 445.3 | 432.3 | 477.7 |
| large-background | add-4000 | 406.0 | 556.7 | 510.3 | 622.0 |
| large-background | add-5000 | 508.0 | 615.7 | 563.7 | 680.7 |
| tab | background-1000 | 29.7 | 36.0 | 34.0 | no submission / n/a |
| tab | switch-invalid | 190.3 | 248.0 | 244.0 | 333.7 |
| select-100 | select-100 | 8.7 | 9.0 | 8.7 | 9.3 |
| select-1000 | select-1000 | 24.3 | 23.0 | 23.7 | 28.0 |
| static | page-ready | 583.7 | 579.0 | 587.0 | 576.7 |

No submission is not a measured zero. WXML controls retain the original templates; the TSX arm uses generated templates with the same CSS and native component boundary. Its inactive list stays in the store and is not serialized as an inactive template. Native updates send whole arrays; local selection writes only selected. Full model/props and native count/geometry/class checks are archived under checks/. Native text and row order are not directly inspected. Hello World raw minified bytes (common esbuild, not upstream build tool): native 192 B, vue 23646 B, solid 46187 B, solid-tsx 52763 B.
