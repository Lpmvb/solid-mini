# Upstream protocol benchmark

Component framework requested: SDK default. Engine experiments are separate from the original baseline.

Simulator only; three-round arithmetic means. Original source pins, exact histories, timer boundary, adaptations and full samples: [results.json](results.json). Solid WXML and Solid TSX are separate arms; TSX uses generated named templates. Historical iPhone XR numbers are not comparable.

| Case | Step | native ms | vue ms | solid ms | solid-tsx ms |
| --- | --- | ---: | ---: | ---: | ---: |
| small | add-100 | 29.0 | 40.7 | 39.7 | 46.7 |
| small | add-200 | 34.0 | 39.3 | 38.0 | 48.7 |
| small | add-300 | 35.7 | 43.3 | 39.7 | 51.7 |
| small | add-400 | 35.3 | 46.3 | 43.0 | 61.3 |
| small | add-500 | 43.3 | 54.3 | 53.0 | 65.7 |
| small | add-600 | 46.0 | 56.3 | 50.0 | 77.3 |
| small | add-700 | 51.7 | 63.3 | 60.7 | 77.3 |
| small | add-800 | 55.0 | 67.3 | 65.3 | 86.3 |
| small | add-900 | 65.0 | 71.7 | 76.0 | 91.7 |
| small | add-1000 | 65.3 | 78.0 | 75.3 | 100.7 |
| small | deleteAll | 58.0 | 60.7 | 61.3 | 71.3 |
| small | addLot | 161.0 | 229.3 | 229.0 | 274.7 |
| small | update | 54.3 | 64.7 | 60.0 | 30.7 |
| small | updateAll | 56.0 | 69.3 | 64.3 | 93.3 |
| small | deleteOne | 62.0 | 62.7 | 60.7 | 81.0 |
| small-background | background-1000 | 27.0 | 35.7 | 31.3 | no submission / n/a |
| small-background | add-100 | 43.7 | 49.7 | 55.3 | 44.7 |
| small-background | add-200 | 45.7 | 49.7 | 51.0 | 48.3 |
| small-background | add-300 | 47.7 | 55.7 | 51.3 | 51.3 |
| small-background | add-400 | 52.0 | 58.7 | 58.3 | 65.7 |
| small-background | add-500 | 58.3 | 63.7 | 64.0 | 65.3 |
| small-background | add-600 | 61.3 | 69.0 | 68.7 | 76.7 |
| small-background | add-700 | 66.0 | 76.0 | 73.7 | 77.3 |
| small-background | add-800 | 70.0 | 78.7 | 77.0 | 86.3 |
| small-background | add-900 | 74.0 | 85.0 | 86.0 | 88.7 |
| small-background | add-1000 | 80.0 | 88.0 | 89.0 | 100.0 |
| small-background | deleteAll | 73.0 | 74.7 | 73.0 | 70.3 |
| small-background | addLot | 173.3 | 229.7 | 247.0 | 283.3 |
| small-background | update | 69.3 | 77.3 | 74.0 | 31.0 |
| small-background | updateAll | 72.3 | 76.3 | 81.3 | 89.3 |
| small-background | deleteOne | 70.0 | 76.3 | 73.7 | 81.7 |
| large | add-1000 | 189.7 | 248.7 | 250.0 | 327.7 |
| large | add-2000 | 221.7 | 272.7 | 273.7 | 370.0 |
| large | add-3000 | 273.7 | 333.0 | 330.3 | 444.3 |
| large | add-4000 | 325.3 | 387.3 | 395.3 | 554.0 |
| large | add-5000 | 398.3 | 456.0 | 454.3 | 622.0 |
| large-background | background-5000 | 113.7 | 148.3 | 135.0 | no submission / n/a |
| large-background | add-1000 | 261.3 | 332.7 | 320.3 | 334.7 |
| large-background | add-2000 | 308.0 | 362.0 | 352.3 | 373.0 |
| large-background | add-3000 | 362.7 | 422.3 | 425.3 | 469.0 |
| large-background | add-4000 | 419.7 | 495.0 | 485.3 | 536.0 |
| large-background | add-5000 | 490.3 | 550.7 | 540.0 | 627.0 |
| tab | background-1000 | 29.7 | 35.0 | 32.3 | no submission / n/a |
| tab | switch-invalid | 171.3 | 236.7 | 244.7 | 323.0 |
| select-100 | select-100 | 8.3 | 8.7 | 9.0 | 9.3 |
| select-1000 | select-1000 | 23.7 | 20.3 | 23.0 | 27.7 |
| static | page-ready | 611.7 | 599.3 | 609.3 | 584.7 |

No submission is not a measured zero. WXML controls retain the original templates; the TSX arm uses generated templates with the same CSS and native component boundary. Its inactive list stays in the store and is not serialized as an inactive template. Native updates send whole arrays; local selection writes only selected. Full model/props and native count/geometry/class checks are archived under checks/. Native text and row order are not directly inspected. Hello World raw minified bytes (common esbuild, not upstream build tool): native 192 B, vue 23646 B, solid 46187 B, solid-tsx 54518 B.
