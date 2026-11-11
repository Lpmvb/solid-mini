# TSX native text follow-up comparison

Derived comparison of independent completed three-round runs; historical before/after is not a randomized same-process A/B. Same-run TSX/WXML ratios are provided separately.

Simulator only. Three-round arithmetic means, all samples retained. No-submission is null. Full official runs check every logical row, native component props, count, geometry and classes; diagnostic text/order checks are separate. Static TSX text layout remains a known difference and is not a pixel-equivalent comparison.

| Case | Step | Before TSX ms | After TSX ms | Same-run WXML ms | TSX/WXML |
| --- | --- | ---: | ---: | ---: | ---: |
| small | add-100 | 49.3 | 45.0 | 39.7 | 1.13 |
| small | add-200 | 48.7 | 49.0 | 38.0 | 1.29 |
| small | add-300 | 56.7 | 51.0 | 39.7 | 1.29 |
| small | add-400 | 64.0 | 64.3 | 43.0 | 1.50 |
| small | add-500 | 67.3 | 71.3 | 50.3 | 1.42 |
| small | add-600 | 76.0 | 78.3 | 57.7 | 1.36 |
| small | add-700 | 78.0 | 82.7 | 58.3 | 1.42 |
| small | add-800 | 86.0 | 90.3 | 66.3 | 1.36 |
| small | add-900 | 93.3 | 93.7 | 76.3 | 1.23 |
| small | add-1000 | 100.7 | 111.0 | 76.0 | 1.46 |
| small | deleteAll | 69.3 | 71.3 | 61.0 | 1.17 |
| small | addLot | 286.7 | 286.7 | 228.0 | 1.26 |
| small | update | 30.7 | 31.3 | 61.0 | 0.51 |
| small | updateAll | 94.7 | 96.0 | 63.3 | 1.52 |
| small | deleteOne | 82.0 | 87.0 | 61.3 | 1.42 |
| small-background | background-1000 | n/a | n/a | 32.3 | n/a |
| small-background | add-100 | 47.3 | 43.3 | 51.3 | 0.84 |
| small-background | add-200 | 51.3 | 47.3 | 51.0 | 0.93 |
| small-background | add-300 | 52.3 | 52.0 | 54.0 | 0.96 |
| small-background | add-400 | 62.0 | 62.7 | 62.0 | 1.01 |
| small-background | add-500 | 64.3 | 65.7 | 62.3 | 1.05 |
| small-background | add-600 | 75.3 | 77.7 | 71.7 | 1.08 |
| small-background | add-700 | 77.3 | 79.0 | 80.0 | 0.99 |
| small-background | add-800 | 88.3 | 88.7 | 84.3 | 1.05 |
| small-background | add-900 | 90.3 | 94.3 | 91.0 | 1.04 |
| small-background | add-1000 | 111.0 | 108.7 | 89.0 | 1.22 |
| small-background | deleteAll | 69.3 | 71.0 | 77.3 | 0.92 |
| small-background | addLot | 288.3 | 280.0 | 244.7 | 1.14 |
| small-background | update | 27.7 | 31.3 | 78.3 | 0.40 |
| small-background | updateAll | 93.3 | 97.7 | 80.3 | 1.22 |
| small-background | deleteOne | 79.7 | 84.7 | 76.7 | 1.10 |
| large | add-1000 | 328.3 | 332.0 | 260.7 | 1.27 |
| large | add-2000 | 372.0 | 378.0 | 284.7 | 1.33 |
| large | add-3000 | 475.7 | 464.3 | 354.7 | 1.31 |
| large | add-4000 | 561.7 | 599.0 | 399.3 | 1.50 |
| large | add-5000 | 652.0 | 682.7 | 488.3 | 1.40 |
| large-background | background-5000 | n/a | n/a | 135.3 | n/a |
| large-background | add-1000 | 320.3 | 336.7 | 330.0 | 1.02 |
| large-background | add-2000 | 380.7 | 387.3 | 366.0 | 1.06 |
| large-background | add-3000 | 476.0 | 477.7 | 432.3 | 1.10 |
| large-background | add-4000 | 559.3 | 622.0 | 510.3 | 1.22 |
| large-background | add-5000 | 685.3 | 680.7 | 563.7 | 1.21 |
| tab | background-1000 | n/a | n/a | 34.0 | n/a |
| tab | switch-invalid | 328.7 | 333.7 | 244.0 | 1.37 |
| select-100 | select-100 | 9.0 | 9.3 | 8.7 | 1.08 |
| select-1000 | select-1000 | 24.7 | 28.0 | 23.7 | 1.18 |
| static | page-ready | 573.7 | 576.7 | 587.0 | 0.98 |

Exact source hashes, payloads, callback phases and checks: [comparison.json](comparison.json).
