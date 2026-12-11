# Original coupon benchmark protocol

This suite follows [yangmingshan/mp-framework-benchmark](https://github.com/yangmingshan/mp-framework-benchmark/tree/178c16cf51df77689b83f26c8f29fca78310cb2e)
and the [native implementation](https://github.com/yangmingshan/native-benchmark/tree/c73b4276403a3d76c693145f5a19ee176b98b620).
Original source files and MIT notices are retained under vendor/. [sources.json](sources.json) pins every imported byte;
the Vue implementation is pinned to 12ae56e51d1fc553f3a166dff30f562858cfd64f.

Run `npm run benchmark:upstream -- --previous-project /absolute/current/project --previous-build CURRENT_BUILD_ID --port 9515`.
The runner verifies the current window, deliberately switches that same owned port to a new sealed project once,
and restores the original build after success. Failure retains the current window and a failed run; there is no automatic
rebuild, port rotation, action retry, dropped sample, or conversion of a timeout into zero milliseconds.

The seven independent fresh-page histories are: append 100 ten times then clear/add 1000/update one/update all/delete one;
the same with an initial hidden 1000; append 1000 five times; the same with an initial hidden 5000;
add hidden 1000 then switch tabs; local component selection after setting up 100; selection after setting up 1000.
Every history runs three times per arm. The 46 measured dynamic operations per round retain the exact within-page
sequence in the upstream README, including the measured hidden-list creation. Selection setup is checked but not timed
as a selection result. Static page navigation is separately measured three times per arm; Hello World bytes are separate.
Arithmetic means use all three samples, with no excluded warmup. Arm order rotates across rounds.

The common constructor proxy starts immediately before the real event handler and stops at its target host's final
setData callback. setTime uses that callback's matching native call start. All component callbacks and two quiet view
turns are additional correctness gates, outside this timer. Counts and byte totals are supplemental; JSON encoding
for the byte report occurs after the measured callbacks. No-submission time is null, not a fabricated zero.

Native uses its original whole-array setData methods. Vue uses the original ref methods. Solid uses the public
definePage/defineComponent WXML API with a store for the page and a local signal for selection. It does not use
experimental columns, virtualization, a forced flush, native grouping supplied by the fixture, or manual sparse paths.
This is not a TSX measurement. Native and Solid local selection send selected only; the same local component boundary
applies to Vue. Framework versions are the project's current pins, not the article's historical Vue version.

All arms use the native HTML renamed to WXML byte-for-byte and the same upstream px-to-rpx identity CSS conversion.
The native source has literal v-if/v-else attributes in the coupon: its build does not translate these. Both native
branches therefore remain as shipped, for every arm; changing them would be a different fixture. No witness attributes
are added. Full model and component properties are checked independently; aggregate native cross-component queries
check row count, geometry, and selected/invalid class counts. Native text content and row order are not directly read.

Documented deviations from the original execution environment: the original random formula uses a fixed xorshift stream
and IDs reset on each fresh page so arms receive identical data; the interactive modal UI is replaced by an archive;
the Vue post-flush modal watcher is removed in favor of the common callback timer; production esbuild replaces the
historical Babel/Rollup pipeline. Hello World reports the sum of five actual minified project files in bytes, with no
instrumentation; this is not an upload package or a reconstruction of the historical bundler's reported KB.

The runnable target is the local WeChat DevTools simulator with programmatic event-handler dispatch. The article's
iPhone XR/iOS/WeChat/electricity conditions have not been reproduced: simulator numbers must not be ranked against
its historical device table. Taro is not included in this current Native/Vue/Solid comparison. No physical tap or device
result is inferred from these samples. Immutable per-run results record input/runtime hashes, artifacts, environment,
raw timings, full correctness snapshots, and explicit terminal state.

Static screenshots are captured after the timing and geometry checks, directly from the exact current
page renderer with Page.captureScreenshot. The helper checks build/route before and after capture,
rejects ambiguous renderer targets, and archives target/PID plus PNG metadata. This avoids the
automator App.captureScreenshot path that failed at wx.saveFile despite an empty saved-file list;
it does not delete sandbox files, alter the workload, or add capture time to the page-ready metric.

## Separate TSX comparison

`npm run benchmark:upstream -- --tsx ...` builds and seals the TSX comparison arms (see package scripts).
Its production-artifact VM check replays all seven histories (48 checks including the two selection setups),
compares every rendered coupon prop in order against the independent oracle, and checks local selection/disposal.
Mock callbacks and manually mounted selection components do not establish real WXML layout, navigation or performance.

Add `--tsx` to the runner command to measure Native, Vue, Solid WXML and Solid TSX together in a new
`upstream-tsx-runs/` archive: 564 timed samples, 576 dynamic correctness checks, and 12 static navigation checks.
Only transition from an audited, restored owned success fixture; a retained failure window needs its own authorization.
The runner journals the single operation and its primitive-JSON transport result before releasing the target job.
Pass the full result directory to the auditor, with development/default logs from both upstream test files (six tests).
No simulator TSX result is claimed by preparation alone; earlier 423-sample results remain WXML-only.

TSX uses normal Show/For, public stores/signals, compiled named templates and a real native coupon component.
It preserves the same workload, deterministic rows, CSS, local selection boundary and callback timer. Generated WXML
and binding records differ from the byte-identical WXML controls. Inactive list data stays in the store without
serializing inactive templates. Both literal v-if/v-else coupon branches remain present, as in the shipped Native source.
No experimental columns, virtualization, forced flush, hand-written sparse paths or grouping are added.

The TSX Hello World total includes all six required files, including vendor/solid-mini.js; the WXML totals include
their five required files. Source maps are excluded from these minimal application byte totals in every arm.
These are byte counts under current production builds, not an upload package, startup latency or device measurement.

TSX uses the public compiler production pipeline (browser export conditions, minified CJS/es2020 and a separate shared runtime). WXML controls use the existing default export conditions with NODE_ENV=production. These retain common optimization/target settings, but do not imply byte-identical bundler pipelines; source maps remain excluded from application size.
