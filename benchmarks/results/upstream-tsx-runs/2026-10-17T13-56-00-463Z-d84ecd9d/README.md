# Upstream protocol benchmark

Component framework requested: SDK default. Engine experiments are separate from the original baseline.

Simulator only; three-round arithmetic means. Original source pins, exact histories, timer boundary, adaptations and full samples: [results.json](results.json). Solid WXML and Solid TSX are separate arms; TSX uses generated named templates. Historical iPhone XR numbers are not comparable.

| Case | Step | native ms | vue ms | solid ms | solid-tsx ms |
| --- | --- | ---: | ---: | ---: | ---: |
| small | add-100 | 30.7 | 38.7 | 39.7 | 47.7 |
| small | add-200 | 34.0 | 40.7 | 39.7 | 50.0 |
| small | add-300 | 36.3 | 42.0 | 40.3 | 54.0 |
| small | add-400 | 39.0 | 44.7 | 45.3 | 65.7 |
| small | add-500 | 45.0 | 55.3 | 50.7 | 70.0 |
| small | add-600 | 45.3 | 53.7 | 54.0 | 76.0 |
| small | add-700 | 51.0 | 61.3 | 59.7 | 84.0 |
| small | add-800 | 54.0 | 64.3 | 65.0 | 94.3 |
| small | add-900 | 58.0 | 72.3 | 72.3 | 98.0 |
| small | add-1000 | 63.0 | 78.3 | 73.7 | 112.3 |
| small | deleteAll | 59.0 | 58.7 | 60.3 | 71.0 |
| small | addLot | 163.3 | 225.0 | 234.0 | 287.7 |
| small | update | 55.3 | 60.7 | 61.3 | 34.0 |
| small | updateAll | 55.0 | 63.7 | 64.3 | 104.0 |
| small | deleteOne | 54.3 | 63.0 | 60.0 | 92.7 |
| small-background | background-1000 | 27.0 | 36.0 | 32.0 | no submission / n/a |
| small-background | add-100 | 41.7 | 47.0 | 48.3 | 47.0 |
| small-background | add-200 | 43.0 | 50.7 | 47.7 | 48.3 |
| small-background | add-300 | 48.0 | 51.0 | 50.7 | 53.7 |
| small-background | add-400 | 48.7 | 56.0 | 55.7 | 69.0 |
| small-background | add-500 | 54.3 | 64.3 | 59.7 | 68.7 |
| small-background | add-600 | 57.0 | 66.0 | 64.7 | 80.0 |
| small-background | add-700 | 62.0 | 72.7 | 74.0 | 90.0 |
| small-background | add-800 | 64.7 | 76.0 | 74.3 | 95.7 |
| small-background | add-900 | 71.7 | 82.7 | 80.7 | 99.3 |
| small-background | add-1000 | 75.0 | 84.7 | 84.7 | 106.7 |
| small-background | deleteAll | 70.7 | 70.7 | 71.7 | 71.7 |
| small-background | addLot | 174.7 | 231.3 | 234.3 | 299.7 |
| small-background | update | 64.3 | 76.7 | 68.3 | 34.3 |
| small-background | updateAll | 66.0 | 74.7 | 74.3 | 102.3 |
| small-background | deleteOne | 64.3 | 73.0 | 70.7 | 88.0 |
| large | add-1000 | 193.3 | 245.7 | 245.0 | 336.3 |
| large | add-2000 | 216.3 | 274.7 | 271.7 | 384.7 |
| large | add-3000 | 267.7 | 328.0 | 322.7 | 495.3 |
| large | add-4000 | 310.0 | 432.3 | 374.0 | 618.7 |
| large | add-5000 | 386.7 | 454.7 | 448.7 | 689.0 |
| large-background | background-5000 | 110.3 | 143.0 | 134.0 | no submission / n/a |
| large-background | add-1000 | 253.0 | 316.3 | 311.3 | 350.7 |
| large-background | add-2000 | 300.7 | 345.7 | 354.0 | 383.3 |
| large-background | add-3000 | 334.3 | 410.7 | 394.0 | 496.7 |
| large-background | add-4000 | 396.0 | 509.3 | 473.0 | 618.0 |
| large-background | add-5000 | 465.3 | 594.7 | 550.7 | 665.7 |
| tab | background-1000 | 27.3 | 34.7 | 29.7 | no submission / n/a |
| tab | switch-invalid | 172.7 | 237.0 | 239.7 | 337.0 |
| select-100 | select-100 | 8.3 | 8.3 | 9.0 | 9.0 |
| select-1000 | select-1000 | 22.0 | 18.3 | 24.0 | 27.7 |
| static | page-ready | 581.3 | 589.7 | 584.7 | 597.0 |

No submission is not a measured zero. WXML controls retain the original templates; the TSX arm uses generated templates with the same CSS and native component boundary. Its inactive list stays in the store and is not serialized as an inactive template. Native updates send whole arrays; local selection writes only selected. Full model/props and native count/geometry/class checks are archived under checks/. Native text and row order are not directly inspected. Hello World raw minified bytes (common esbuild, not upstream build tool): native 192 B, vue 23646 B, solid 46187 B, solid-tsx 52588 B.
