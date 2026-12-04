# Domain rules the tests do not encode

Closed on 2026-11-26. No new measurements were taken. Do not reopen these, and do not rewrite an old failure into a pass:

- No device FPS, cold-start, or independent JS-heap work.
- No Android input investigation.
- No public batch-list API, and no density percentage that switches patch strategy.
- Do not connect the column-projection or windowing prototypes to TSX.
- No subpackages, no HMR, and no business common chunk.
- No DOM renderer, and no new runtime dependency. The package stays private.
- Eager native roots may paint one invalid text frame before the override. Keep that tradeoff.
- The keyed fast path is only a For with `each` and `keyed={row => row.field}` whose body is one native self-closing tag and one non-event `attr={row()}`. Do not extend it. Do not retry an index array plus `rows[item]`, a whole-table update sent as one path per row, inlining every page template, or merging text in WXS.
- Simulator numbers are not device numbers. A failed benchmark run stays failed.

There is no scheduled follow-up. A request to scaffold any closed item is a request to leave the code as it is.
