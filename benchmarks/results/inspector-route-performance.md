# PC13 route performance, 2026-10-17

Two fresh projects, OFF/ON/ON/OFF and ON/OFF/OFF/ON, passed independent replay: 384 operations, 96 warmups and 288 formal samples. Each cell below contains 12 formal samples per state. Native patches, callback completion, full row projections, source hashes, six bindings per leg, PID identity and cleanup were checked. [Independent audit](inspector-route-performance-audit-runs/2026-10-17T10-02-32-978Z-6aaac09a/audit.json).

Both projects retained their initial logical inspector state: DOM=false, Exparser=false, observation=false. This measures the explicit PC13 route in that configuration. It does not establish performance with inspector observation enabled, full IDE interaction, components, TSX or devices. SDK defaults and public runtime are unchanged.

Callback durations in milliseconds, from public writes through the last native callback. Patch cloning is common timed overhead; model/DOM checks and persistence are outside the target timer. Median change is ON/OFF minus one. No trimming or p99 inference.

| Rows | Operation | OFF median | ON median | Change | OFF p90 | ON p90 |
| ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 100 | install | 11.5 | 10.0 | -13.0% | 18.0 | 17.0 |
| 100 | leaf | 1.5 | 2.0 | 33.3% | 16.0 | 15.0 |
| 100 | reorder | 5.0 | 4.0 | -20.0% | 17.0 | 11.0 |
| 100 | clear | 4.0 | 3.0 | -25.0% | 11.0 | 11.0 |
| 1000 | install | 75.0 | 47.5 | -36.7% | 90.0 | 53.0 |
| 1000 | leaf | 2.0 | 2.0 | 0.0% | 20.0 | 21.0 |
| 1000 | reorder | 44.5 | 39.0 | -12.4% | 48.0 | 56.0 |
| 1000 | clear | 12.0 | 7.0 | -41.7% | 26.0 | 8.0 |
| 5000 | install | 491.5 | 272.0 | -44.7% | 505.0 | 298.0 |
| 5000 | leaf | 37.0 | 39.0 | 5.4% | 41.0 | 44.0 |
| 5000 | reorder | 558.0 | 522.5 | -6.4% | 585.0 | 572.0 |
| 5000 | clear | 67.0 | 42.0 | -37.3% | 68.0 | 44.0 |

At 5000 rows installation improved 491.5 to 272.0 ms (-44.7%), reorder 558.0 to 522.5 ms (-6.4%), and clear 67.0 to 42.0 ms (-37.3%). Leaf-update median increased 37.0 to 39.0 ms (+5.4%); this is not an across-the-board speedup. See all values and tails in the audit. These small simulator samples do not establish a universal ranking.

The benchmark host now atomically persists only the active submission at each stage, and assembles the full report once at termination. Each final submission is independently checked against its journal and SHA-256. The previous run was deliberately interrupted after 152 diagnostic steps because rewriting the entire growing history produced a 129.5 MB progress file and 98.7% host-runner CPU. [Interruption archive](inspector-performance-interruption-archive-runs/2026-10-17T09-58-24-375Z-8a1d4315/capture.json). Its incomplete data is excluded; host wall-time changes are not business speedups.

[Development/default checks, 434 each](tsx-compatibility-checks-runs/2026-10-17T09-58-05-013Z-4411d897/checks.json). Full original reports and submission journals remain in the two source runs linked by the audit.

Interruption timestamp limit: the capture annotation mentions 1.45 s. That interval is archive-run start to the failed marker, not a measured SIGTERM-to-exit delay; signal-send time was not recorded. The initial 500 ms assumption was rejected, and the later failed/SIGTERM marker and exact PID absence were verified.
