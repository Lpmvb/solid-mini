# TSX compiler optimization comparison

Derived comparison of independent completed three-round runs; historical before/after is not a randomized same-process A/B. Same-run TSX/WXML ratios are provided separately.

Simulator only. Three-round arithmetic means, all samples retained. No-submission is null. Full official runs check every logical row, native component props, count, geometry and classes; diagnostic text/order checks are separate. Static TSX text layout remains a known difference and is not a pixel-equivalent comparison.

| Case | Step | Before TSX ms | After TSX ms | Same-run WXML ms | TSX/WXML |
| --- | --- | ---: | ---: | ---: | ---: |
| small | add-100 | 70.0 | 49.3 | 39.0 | 1.26 |
| small | add-200 | 68.7 | 48.7 | 36.3 | 1.34 |
| small | add-300 | 72.3 | 56.7 | 40.3 | 1.40 |
| small | add-400 | 87.0 | 64.0 | 43.7 | 1.47 |
| small | add-500 | 87.7 | 67.3 | 52.7 | 1.28 |
| small | add-600 | 97.0 | 76.0 | 53.3 | 1.43 |
| small | add-700 | 102.7 | 78.0 | 58.7 | 1.33 |
| small | add-800 | 119.7 | 86.0 | 63.0 | 1.37 |
| small | add-900 | 120.7 | 93.3 | 73.0 | 1.28 |
| small | add-1000 | 144.0 | 100.7 | 71.7 | 1.40 |
| small | deleteAll | 71.3 | 69.3 | 63.7 | 1.09 |
| small | addLot | 478.7 | 286.7 | 237.7 | 1.21 |
| small | update | 57.7 | 30.7 | 60.0 | 0.51 |
| small | updateAll | 141.0 | 94.7 | 61.7 | 1.54 |
| small | deleteOne | 92.3 | 82.0 | 58.3 | 1.41 |
| small-background | background-1000 | n/a | n/a | 32.3 | n/a |
| small-background | add-100 | 71.3 | 47.3 | 49.7 | 0.95 |
| small-background | add-200 | 66.7 | 51.3 | 48.3 | 1.06 |
| small-background | add-300 | 78.3 | 52.3 | 52.0 | 1.01 |
| small-background | add-400 | 83.3 | 62.0 | 55.7 | 1.11 |
| small-background | add-500 | 86.7 | 64.3 | 60.0 | 1.07 |
| small-background | add-600 | 100.0 | 75.3 | 63.3 | 1.19 |
| small-background | add-700 | 107.0 | 77.3 | 75.7 | 1.02 |
| small-background | add-800 | 112.7 | 88.3 | 75.0 | 1.18 |
| small-background | add-900 | 119.7 | 90.3 | 91.0 | 0.99 |
| small-background | add-1000 | 134.0 | 111.0 | 85.7 | 1.30 |
| small-background | deleteAll | 68.7 | 69.3 | 74.7 | 0.93 |
| small-background | addLot | 472.7 | 288.3 | 236.0 | 1.22 |
| small-background | update | 58.3 | 27.7 | 71.3 | 0.39 |
| small-background | updateAll | 141.0 | 93.3 | 75.7 | 1.23 |
| small-background | deleteOne | 95.0 | 79.7 | 70.3 | 1.13 |
| large | add-1000 | 517.0 | 328.3 | 261.0 | 1.26 |
| large | add-2000 | 553.0 | 372.0 | 272.7 | 1.36 |
| large | add-3000 | 697.3 | 475.7 | 336.3 | 1.41 |
| large | add-4000 | 797.7 | 561.7 | 395.0 | 1.42 |
| large | add-5000 | 907.0 | 652.0 | 473.7 | 1.38 |
| large-background | background-5000 | n/a | n/a | 127.0 | n/a |
| large-background | add-1000 | 515.3 | 320.3 | 311.7 | 1.03 |
| large-background | add-2000 | 573.0 | 380.7 | 330.0 | 1.15 |
| large-background | add-3000 | 673.7 | 476.0 | 409.7 | 1.16 |
| large-background | add-4000 | 794.0 | 559.3 | 476.7 | 1.17 |
| large-background | add-5000 | 886.3 | 685.3 | 523.3 | 1.31 |
| tab | background-1000 | n/a | n/a | 30.0 | n/a |
| tab | switch-invalid | 498.3 | 328.7 | 247.7 | 1.33 |
| select-100 | select-100 | 10.3 | 9.0 | 8.7 | 1.04 |
| select-1000 | select-1000 | 29.7 | 24.7 | 23.0 | 1.07 |
| static | page-ready | 572.3 | 573.7 | 585.7 | 0.98 |

Exact source hashes, payloads, callback phases and checks: [comparison.json](comparison.json).
