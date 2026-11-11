# Upstream protocol benchmark

Component framework requested: glass-easel. Engine experiments are separate from the original baseline.

Simulator only; three-round arithmetic means. Original source pins, exact histories, timer boundary, adaptations and full samples: [results.json](results.json). Solid uses the public WXML API, not TSX. Historical iPhone XR numbers are not comparable.

| Case | Step | Native ms | Vue Mini ms | Solid Mini ms |
| --- | --- | ---: | ---: | ---: |
| small | add-100 | 64.7 | 64.0 | 63.7 |
| small | add-200 | 58.7 | 63.0 | 66.0 |
| small | add-300 | 67.7 | 74.7 | 73.0 |
| small | add-400 | 71.0 | 84.7 | 79.0 |
| small | add-500 | 86.0 | 99.7 | 89.3 |
| small | add-600 | 91.0 | 100.0 | 109.0 |
| small | add-700 | 99.7 | 107.7 | 108.7 |
| small | add-800 | 106.0 | 119.3 | 113.7 |
| small | add-900 | 119.0 | 128.7 | 128.3 |
| small | add-1000 | 118.7 | 136.3 | 133.0 |
| small | deleteAll | 174.3 | 171.3 | 174.0 |
| small | addLot | 464.3 | 523.3 | 534.7 |
| small | update | 80.3 | 89.3 | 88.3 |
| small | updateAll | 95.3 | 94.0 | 99.0 |
| small | deleteOne | 82.7 | 83.3 | 80.3 |
| small-background | background-1000 | 25.7 | 31.7 | 27.7 |
| small-background | add-100 | 70.0 | 76.0 | 77.3 |
| small-background | add-200 | 69.3 | 80.0 | 78.3 |
| small-background | add-300 | 77.3 | 86.0 | 83.7 |
| small-background | add-400 | 113.7 | 101.7 | 94.7 |
| small-background | add-500 | 101.3 | 107.0 | 108.3 |
| small-background | add-600 | 106.0 | 115.0 | 117.3 |
| small-background | add-700 | 127.7 | 120.3 | 130.7 |
| small-background | add-800 | 128.3 | 133.7 | 133.3 |
| small-background | add-900 | 131.3 | 141.3 | 142.3 |
| small-background | add-1000 | 146.3 | 155.7 | 153.3 |
| small-background | deleteAll | 237.7 | 187.0 | 188.7 |
| small-background | addLot | 474.7 | 565.3 | 560.3 |
| small-background | update | 94.3 | 108.0 | 105.3 |
| small-background | updateAll | 105.7 | 115.7 | 142.7 |
| small-background | deleteOne | 103.7 | 105.7 | 123.0 |
| large | add-1000 | 321.3 | 499.7 | 619.7 |
| large | add-2000 | 422.0 | 685.3 | 842.0 |
| large | add-3000 | 579.3 | 1201.3 | 1466.7 |
| large | add-4000 | 397.7 | 1695.3 | 1550.3 |
| large | add-5000 | 519.0 | 595.7 | 2298.0 |
| large-background | background-5000 | 111.3 | 160.3 | 122.7 |
| large-background | add-1000 | 400.0 | 377.0 | 590.0 |
| large-background | add-2000 | 527.3 | 403.7 | 817.7 |
| large-background | add-3000 | 652.7 | 466.3 | 1011.0 |
| large-background | add-4000 | 825.3 | 556.7 | 1313.0 |
| large-background | add-5000 | 1002.7 | 732.0 | 1772.0 |
| tab | background-1000 | 25.7 | 31.3 | 28.7 |
| tab | switch-invalid | 236.7 | 298.7 | 311.0 |
| select-100 | select-100 | 5.7 | 5.3 | 6.0 |
| select-1000 | select-1000 | 17.0 | 17.3 | 18.0 |
| static | page-ready | 679.0 | 710.0 | 674.7 |

No submission is not a measured zero. All operations retain the original native templates and CSS. Native updates send whole arrays; local selection writes only selected. Full model/props and native count/geometry/class checks are archived under checks/. Native text and row order are not directly inspected. Hello World raw minified bytes (common esbuild, not upstream build tool): native 192 B, vue 23646 B, solid 48452 B.
