import assert from 'node:assert/strict';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { buildColumnComponentProject } from './build-wechat-column-component.mjs';
import { componentMeasurement, summarizeComponentMeasurements } from './shared/component-results.mjs';
import { bounded, call, callBounded, navigate } from './wechat-appservice.mjs';
import { launchOrConnectWeChat, openWeChatProject, runWeChatCli } from './shared/wechat-launch.mjs';
import { requireWeChatCliSuccess } from './shared/wechat-cli-control.mjs';
import { componentArms as allComponentArms, componentFixture, componentSteps, componentStructureSteps,
  checkComponentSample, checkComponentControls } from './shared/wechat-component.mjs';
import { applyWindowOperation } from './shared/wechat-window.mjs';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';
import { prepareWeChatProject, verifyWeChatBuild } from './shared/wechat-evidence.mjs';
import { callLongRunning, callLongRunningTracked } from './wechat-long-call.mjs';
import { reconnectEvidence } from './reconnect-evidence.mjs';
import { createWeChatDebugRecordControl } from './shared/wechat-debug-records.mjs';
import { readWeChatComponentEngine } from './shared/wechat-component-engine.mjs';
import { readGlassEaselIdentity } from './shared/glass-easel-identity.mjs';
import { createLogicalObservationControl } from './wechat-logical-observation.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const args = process.argv.slice(2);
assert(args.every(arg => ['--public-components', '--public-runtime', '--release-debug-records',
  '--glass-easel', '--disable-logical-observation'].includes(arg)
  || /^--resume-run=[a-z0-9-]+$/i.test(arg) || /^--engine-probe=.+/.test(arg)), 'Unknown component runner argument');
const publicComponents = args.includes('--public-components');
const publicRuntime = args.includes('--public-runtime');
const releaseDebugRecords = args.includes('--release-debug-records');
const glassEasel = args.includes('--glass-easel');
const disableLogicalObservation = args.includes('--disable-logical-observation');
assert(!(publicComponents && publicRuntime), 'Select only one focused suite');
const resumeRun = args.find(arg => arg.startsWith('--resume-run='))?.split('=')[1];
const engineProbe = args.find(arg => arg.startsWith('--engine-probe='))?.slice('--engine-probe='.length);
assert(!(resumeRun && engineProbe), 'Select one sealed source');
assert(!glassEasel || (!resumeRun && !engineProbe), 'Fresh glass-easel build cannot adopt another sealed project');
assert(!disableLogicalObservation || glassEasel, 'Logical observation control requires a fresh explicit glass-easel build');
assert(!(disableLogicalObservation && releaseDebugRecords), 'Keep logical observation separate from view/index/console cleanup');
const requireGlassEasel = glassEasel || !!engineProbe;
// The focused suite still uses the full correctness gates and three measured
// samples; it avoids rerunning the historical slow experimental controls.
const componentArms = publicComponents || publicRuntime
  ? (publicRuntime ? ['native-value-component', 'public-component', 'public-list-component']
    : ['native-value-component', 'vue-split-component', 'public-component', 'public-list-component']).map(name =>
    allComponentArms.find(arm => arm.name === name))
  : allComponentArms;
const run = runPaths(root, 'wechat-column-component');
await reserveRun(run);
const sizes = [100, 1000, 5000], rounds = 3;
// Preserve the first failed startup for diagnosis; never rotate ports to hide it.
const launchAttempts = Number(process.env.WECHAT_COLUMN_COMPONENT_ATTEMPTS ?? 1);
// The internal framework arm owns one Solid root and one bridge per row. Slow
// steps need an explicit host RPC budget; their measured time still comes from
// the driver's own clock.
const stepBudgetMs = Number(process.env.WECHAT_COLUMN_COMPONENT_STEP_MS ?? 300000);
// The in-page component barrier has its own budget, sealed into the generated
// page entry by the build. The runner mirrors it so a result states which
// budget accepted (or rejected) every step it reports.
const settleBudgetMs = Number(process.env.WECHAT_COLUMN_COMPONENT_SETTLE_MS ?? 45000);
const result = { runId: run.id, generatedAt: new Date().toISOString(), state: 'running',
  methodology: {
    layer: 'WeChat DevTools simulator; real custom components and WXML; no physical input',
    suite: publicRuntime ? 'public-runtime' : publicComponents ? 'public-components' : 'all',
    fixtureRevision: 'component-scale-v2',
    fixtureChanges: {
      internalBridge: 'Counting adapter forwards native groupSetData/getPageId; no Solid scheduler change.',
      nativeDeferred: 'Queued native writes share a page drawing boundary; independent patches/callbacks retained.',
      vue: 'Computed projection reuses its previous complete row when all own fields are equal. Vue Mini package and scheduler unchanged; this is an optimized fixture, not the original naive computed baseline.',
      unchanged: 'Business fixtures, page patch shapes, WXML, sizes, rounds, clocks, callback fences and correctness gates.',
    },
    sizes, rounds, warmups: 1, arms: componentArms, launchAttempts, stepBudgetMs, settleBudgetMs,
    controls: 'Page-level baselines share the page data and patch shapes of the component arms. Each rendered row is a separate custom component instance. Component submissions are counted per instance through a page-scope registry, and the shared barrier waits for component confirmations before the page witness is read.',
    validation: 'Full independent model, page view, range metadata, every component WXML row dataset/height, HIGH/LOW branches, exact page patch keys, independent JSON replay, page and component callback fences, and timing segments. Component count must equal rendered rows. Component pending must be zero before a snapshot is accepted.',
    timing: 'Explicit Date.now clock, millisecond resolution, no clamping. Shared JSON witness is included. RPC normalization, selectors, screenshots and launch are outside timing.',
    resultTransport: 'Benchmark method results, long-job polls and current-page reads cross the SDK evaluate boundary as primitive JSON strings, then decode on the host. This avoids SDK remote handles retaining historical result graphs. Encoding is outside the page clock; no result fields, callback fences, retries or timing budgets are changed.',
    logicalObservation: disableLogicalObservation
      ? 'Opt-in logical observation control v1: disable only the shared AppService DOM/Exparser tree observation on each empty page, validate before each scale and departure, restore the original flag only after all owned calls returned and PID/page identity remain unchanged. No full document read, extra render fence, event listener, profiler, heartbeat, index deletion or console discard. Long-job results archived before release, outside timing. Failure defers restoration and preserves the target. This is a controlled simulator environment, not a default SDK/framework fix.'
      : 'Unchanged logical observation.',
    debugRecords: releaseDebugRecords
      ? 'Explicit simulator instrumentation control: on each empty page suspend DOM inspector observation; after each accepted witness, outside timing, discard Chromium console entries and release only inspector indexes disconnected from every root, checking all connected indexes remain unchanged. Queries can register live indexes despite disabled observation. Restore the original observation state before leaving. No forced GC, allocator replacement, row changes, retry or witness substitution. Results require the same option for comparisons.'
      : 'Default DevTools observation and console entries retained.',
    boundaries: 'Three simulator samples per cell; no outlier removal, device conclusion or automatic threshold. The public arms exercise defineComponent data and lists bindings; lifecycle edge cases also have separate Node regressions. Component instances are real native components; framework arms use the same component template so the framework boundary is the variable.',
  }, measurements: [], correctness: [], screenshots: [], exceptions: [], attempts: [], transportRecoveries: [] };
const save = final => writeFile(path.join(run.results, final ? 'results.json' : 'progress.json'),
  JSON.stringify(result, null, 2) + '\n', final ? { flag: 'wx' } : {});
let mini, debugControl, logicalControl;
let ownedCallPending = false;
if (releaseDebugRecords) result.debugRecords = [];
if (disableLogicalObservation) Object.assign(result, { logicalObservation: [], jobs: [], jobArtifacts: {} });
const longCall = async (method, ...args) => {
  if (!disableLogicalObservation) return callLongRunning(mini, method, stepBudgetMs, ...args);
  const job = { method, sample: { ...result.pendingSample } }; delete job.sample.trace; delete job.sample.snapshot;
  result.jobs.push(job); ownedCallPending = true;
  const value = await callLongRunningTracked(mini, method, stepBudgetMs, {
    async onStage(status) { job.status = status; await save(false); },
    async onResult(value, status) {
      job.file = `job-${status.id}.json`;
      await writeFile(path.join(run.results, job.file), JSON.stringify({ status, value }) + '\n', { flag: 'wx' });
      Object.assign(result.jobArtifacts, await hashFiles(run.results, [job.file])); await save(false);
    },
  }, ...args);
  ownedCallPending = false; return value;
};
try {
  let evidence;
  if (engineProbe) {
    const source = JSON.parse(await readFile(path.resolve(root, engineProbe)));
    assert.equal(source.state, 'complete', 'Engine diagnostic must pass before the matrix');
    assert.equal(source.checks.length, 42);
    assert(source.checks.every(check => check.nativeHosts === check.wxmlRows
      && check.uniqueNativeIds === check.wxmlRows), 'Require actual native identity evidence');
    assert.equal(source.engineAfter.logical.framework, 'glass-easel');
    const original = JSON.parse(await readFile(path.resolve(root, source.source)));
    assert.equal(original.project.buildId, source.buildId);
    evidence = await reconnectEvidence(root, run, original.project, engineProbe,
      ['benchmarks/run-wechat-column-component.mjs', 'benchmarks/shared/wechat-component-engine.mjs',
        'benchmarks/shared/glass-easel-identity.mjs']);
    result.methodology.engine = { requested: original.requested, requiredActual: 'glass-easel', source: engineProbe };
    result.engines = [];
  } else if (resumeRun) {
    const sourceFile = `benchmarks/results/wechat-column-component-runs/${resumeRun}/results.json`;
    const source = JSON.parse(await readFile(path.join(root, sourceFile)));
    assert.deepEqual(source.methodology.sizes, sizes);
    // A focused run may reuse the full project's sealed pages, but every
    // selected arm must have exactly the recorded application definition.
    for (const arm of componentArms) assert.deepEqual(
      source.methodology.arms.find(recorded => recorded.name === arm.name), arm);
    assert.equal(source.methodology.settleBudgetMs, settleBudgetMs);
    evidence = await reconnectEvidence(root, run, source.projectEvidence, sourceFile,
      ['benchmarks/run-wechat-column-component.mjs', 'benchmarks/wechat-long-call.mjs', 'benchmarks/shared/wechat-debug-records.mjs']);
  } else evidence = await prepareWeChatProject(root, run, project => buildColumnComponentProject(project,
    glassEasel ? { componentFramework: 'glass-easel', glassEaselWebview: true,
      lazyCodeLoading: 'requiredComponents', pageGlassEaselWebview: true } : {}));
  if (glassEasel) {
    const files = ['benchmarks/run-wechat-column-component.mjs', 'benchmarks/wechat-logical-observation.mjs'];
    Object.assign(evidence.buildInputs, await hashFiles(root, files));
    for (const file of files) {
      const destination = path.join(run.results, 'sources', file); await mkdir(path.dirname(destination), { recursive: true });
      await writeFile(destination, await readFile(path.join(root, file)), { flag: 'wx' });
    }
    result.methodology.engine = { requested: 'Explicit project and page glass-easel', requiredActual: 'glass-easel' };
    result.engines = [];
  }
  Object.assign(result, { projectEvidence: evidence, hashes: evidence.buildInputs, bundleHashes: evidence.bundleHashes });
  console.log(`Column component run ${run.id}\nProject ${evidence.project}`);
  assert(launchAttempts === 1,
    'WECHAT_COLUMN_COMPONENT_ATTEMPTS must be 1; diagnose the first failure before another launch');
  assert(Number.isFinite(stepBudgetMs) && stepBudgetMs >= 60000,
    'WECHAT_COLUMN_COMPONENT_STEP_MS must be at least the shared default');
  assert(Number.isFinite(settleBudgetMs) && settleBudgetMs >= 45000,
    'WECHAT_COLUMN_COMPONENT_SETTLE_MS must be at least the default');
  const reconnect = !!resumeRun || !!engineProbe || process.env.WECHAT_CONNECT === '1';
  const firstPort = Number(process.env.WECHAT_COLUMN_COMPONENT_PORT ?? 9515);
  assert(Number.isInteger(firstPort) && firstPort > 0 && firstPort <= 65535,
    'Automation port must fit in 1..65535');
  const record = { attempt: 1, port: firstPort, state: 'running' };
  result.attempts.push(record);
  await save(false);
  const started = Date.now();
  let launched;
  try {
    if (glassEasel && !reconnect) {
      record.cliOutput = await runWeChatCli(['auto', '--project', evidence.project,
        '--auto-port', String(firstPort), '--trust-project'], 'Component CLI auto');
      await save(false); requireWeChatCliSuccess(record.cliOutput);
      launched = { mini: await openWeChatProject({ project: evidence.project, port: firstPort, open: false,
        timeout: 120000, probeTimeout: 15000, buildId: evidence.buildId }), method: 'cli-open-connect-wait', port: firstPort };
    } else launched = await launchOrConnectWeChat({ project: evidence.project, port: firstPort, reconnect,
      timeout: 120000, probeTimeout: 15000 }, { buildId: evidence.buildId });
    mini = launched.mini;
    await verifyWeChatBuild(mini, evidence.buildId, bounded);
    Object.assign(record, { state: 'passed', ms: Date.now() - started, method: launched.method });
    launched.attempt = 1;
  } catch (error) {
    mini?.disconnect(); mini = undefined;
    Object.assign(record, { state: 'failed', ms: Date.now() - started, error: error.stack ?? String(error) });
    await save(false);
    throw error;
  }
  result.launch = { method: launched.method, port: launched.port, attempt: launched.attempt,
    sdkLaunchError: launched.sdkLaunchError ?? null };
  mini.on('exception', event => result.exceptions.push(event));
  mini.on('benchmark:rpc-recovery', event => result.transportRecoveries.push(event));
  result.environment = await bounded(mini.evaluate(() => wx.getSystemInfoSync()), 'Component system info');
  for (let round = -1; round < rounds; round++) {
    const offset = (round + 1) % componentArms.length;
    for (const arm of [...componentArms.slice(offset), ...componentArms.slice(0, offset)]) {
      await navigate(mini, `/pages/${arm.name}/index`);
      if (requireGlassEasel) {
        const engine = await readWeChatComponentEngine(mini, evidence.project, evidence.buildId);
        result.engines.push({ round, arm: arm.name, engine });
        assert.equal(engine.logical.framework, 'glass-easel', 'Every measured page must use the required engine');
        assert.equal(engine.nativeView.framework, 'glass-easel');
      }
      if (disableLogicalObservation) {
        logicalControl = createLogicalObservationControl(mini, result.engines.at(-1).engine, evidence.buildId,
          { persist: () => save(false) });
        result.logicalObservation.push({ round, arm: arm.name, control: logicalControl.record });
        await save(false); await logicalControl.begin(); await save(false);
      }
      if (releaseDebugRecords) {
        debugControl = createWeChatDebugRecordControl(mini, evidence.buildId);
        result.debugRecords.push({ round, arm: arm.name, control: debugControl.record });
        await debugControl.begin();
      }
      for (const n of sizes) {
        if (logicalControl) await logicalControl.checkpoint({ round, arm: arm.name, n, phase: 'before-size' });
        console.log(`Column component ${round}/${arm.name}/${n}`);
        const state = { rows: componentFixture(n), start: 0, visible: true }, replay = {};
        const measure = (id, operation, install = false, structural = false) => {
          result.pendingSample = { round, arm: arm.name, n, id, structural, phase: 'measure' };
          return longCall('windowMeasure', operation, install);
        };
        const accept = async (id, trace, structural = false) => {
          result.pendingSample = { round, arm: arm.name, n, id, structural, trace, phase: 'snapshot' };
          const snapshot = await longCall('windowSnapshot');
          result.pendingSample.snapshot = snapshot;
          assert.equal(trace.clock, 'Date.now', 'All component arms use the explicit millisecond clock');
          // The page-level baselines have no props array to witness: their row
          // contract is the page columns the layout experiment already covers.
          result.pendingSample.phase = 'component-rows';
          const model = arm.component ? (disableLogicalObservation ? await longCall('windowComponentRows')
            : await callBounded(mini, 'windowComponentRows', stepBudgetMs)) : null;
          result.pendingSample.model = model;
          const view = checkComponentSample(snapshot, trace, arm, state, replay, id, model);
          let nativeIdentity;
          if (requireGlassEasel && arm.component) {
            result.pendingSample.phase = 'native-identity';
            const engine = result.engines.at(-1).engine;
            const identity = await readGlassEaselIdentity(mini, engine, snapshot.rows.map(row => row.dataset));
            nativeIdentity = { hosts: identity.hosts, uniqueNativeIds: identity.uniqueNativeIds };
          }
          result.correctness.push({ round, arm: arm.name, n, id, structural, wxmlRows: view.wxmlRows,
            ...(nativeIdentity ? { nativeIdentity } : {}),
            componentInstances: trace.componentInstances, model: true, view: true, wxml: true,
            branches: true, callback: true, replay: true, patchKeys: true });
          if (round >= 0 && !structural) result.measurements.push(componentMeasurement({ round, arm: arm.name, n, id }, trace, view));
          if (round === 0 && n === 100 && id === 'visible-one') {
            const file = `${arm.name}.png`;
            await bounded(mini.screenshot({ path: path.join(run.results, file) }), 'Component screenshot');
            result.screenshots.push({ file, ...await hashFiles(run.results, [file]) });
          }
          delete result.pendingSample;
          if (debugControl) await debugControl.discard();
        };
        await accept('install', await measure('install', state.rows, true));
        for (const step of componentSteps(n)) {
          applyWindowOperation(state, step.operation);
          await accept(step.id, await measure(step.id, step.operation));
        }
        if (round === -1) for (const step of componentStructureSteps(n)) {
          applyWindowOperation(state, step.operation);
          await accept(step.id, await measure(step.id, step.operation, false, true), true);
        }
        if (debugControl) await debugControl.checkpoint({ round, arm: arm.name, n });
        await save(false);
      }
      if (logicalControl) {
        await logicalControl.checkpoint({ round, arm: arm.name, phase: 'before-restore' });
        assert.equal(ownedCallPending, false); await logicalControl.restore({ settled: true });
        await save(false); logicalControl = undefined;
      }
      if (debugControl) { await debugControl.restore(); debugControl = undefined; }
    }
  }
  const ids = ['install', ...componentSteps(100).map(step => step.id)];
  assert.equal(result.measurements.length, rounds * sizes.length * componentArms.length * ids.length);
  assert.equal(result.correctness.length, (rounds + 1) * sizes.length * componentArms.length * ids.length
    + sizes.length * componentArms.length * componentStructureSteps(100).length);
  assert.equal(result.exceptions.length, 0);
  for (const n of sizes) for (let round = 0; round < rounds; round++) for (const id of ids) {
    const members = result.measurements.filter(m => m.round === round && m.n === n && m.id === id)
      .map(sample => ({ arm: componentArms.find(a => a.name === sample.arm), patch: sample.patches[0] }));
    checkComponentControls(members);
  }
  // A hidden window update publishes nothing on purpose, so a step can have no
  // submission and no callback time at all. Those steps stay in the record as
  // nulls instead of being dropped or read as zero.
  const cell = value => value ? `${value.median} (${value.min}-${value.max})` : 'n/a';
  result.summary = summarizeComponentMeasurements(result.measurements, result.methodology);
  await verifyHashes(root, evidence.buildInputs);
  await verifyHashes(root, evidence.bundleHashes);
  await verifyHashes(evidence.project, evidence.projectHashes);
  if (disableLogicalObservation) {
    assert.equal(ownedCallPending, false);
    assert(result.logicalObservation.every(entry => entry.control.state === 'restored'));
    await verifyHashes(run.results, result.jobArtifacts);
  }
  for (const shot of result.screenshots) await verifyHashes(run.results, { [shot.file]: shot[shot.file] });
  const table = result.summary.map(s => `| ${s.n}/${s.id} | ${componentArms.map(arm => {
    const c = s.arms[arm.name];
    return `${cell(c.callbackMs)} / ${cell(c.componentCallbackMs)} / ` +
      `${cell(c.componentCalls)} / ${c.componentInstances ?? 'n/a'} / ${c.bytes}`;
  }).join(' | ')} |`);
  const replayArgs = [publicRuntime ? '--public-runtime' : publicComponents ? '--public-components' : '',
    releaseDebugRecords ? '--release-debug-records' : '', glassEasel ? '--glass-easel' : '',
    disableLogicalObservation ? '--disable-logical-observation' : ''].filter(Boolean);
  await writeFile(path.join(run.results, 'README.md'), `# 自定义组件边界与框架集成对照

运行 ${run.id}；微信开发者工具模拟器。${componentArms.length} 组 × ${sizes.join('/')} 行 × 九步 × 三个正式样本 = ${result.measurements.length} 个正式步骤；加一轮预热与每组每个规模的五个结构步骤，共 ${result.correctness.length} 次行为核对。SDK exception ${result.exceptions.length}。输入、在线与归档产物前后哈希匹配，${result.screenshots.length} 张截图带哈希。无物理输入或设备测量。

调试记录控制：${result.methodology.debugRecords} 此设置记入 methodology，不能混作默认调试环境的性能修复。原始失败保留。

逻辑观察控制：${result.methodology.logicalObservation}

本轮夹具版本 component-scale-v2：内部 bridge 的计数包装转发原生分组能力；原生 deferred 组将同页微任务提交放入原生 group；Vue 组的 computed 在完整行字段相等时复用旧结果，避免 keyed 重排使相同行重复写入。Vue Mini 安装包和调度器未改，但示例投影已优化，不能冒充旧朴素 computed 对照，也不能据此宣布第三方性能问题普遍修复。业务数据、页面补丁、WXML、样本数、时钟与验收门槛不变；原始失败报告保持失败。

flat-local 与 split-index 是页面级基线。其余组把每一行渲染为独立的自定义组件：flat-component 传整个 row 对象；split-component-hot 传 meta 与热字段对象；split-component-scalar 传 meta 与标量 amount；framework-split-component 保持标量属性，但组件自身的行视图由 Solid effect 与内部 createBridge 提交；native-value-component 使用相同属性、相同 WXML 和 revision/value 视图补丁，通过普通观察器与原生单请求栅栏提交，不使用 Solid 或 createBridge；安装与提交调度仍有区别，不能只凭相同 WXML 宣称只改变一个内部变量。column-list-component 是独立窗口页面驱动同样的标量属性行组件，未调用实验 column-list 原型。包装对象提供顶层 id，与 wx:key 一致。组件各自持有 setData，页面 callback 不算组件收敛；共享栅栏读取组件计数并在组件确认归零后才接受快照。public-component 直接使用公开 defineComponent，首帧由组件本地缓存的追踪结果与 bridge 提交，后续更新仍经 settle；没有调用全局 flush。public-component 覆盖 data；public-list-component 使用真实 bindList 列表 channel，组件 WXML 从 items[0] 读取，叶更新、页面重排/删除/追加及分支卸载均经真实节点核对。每个行组件的列表只有一行，不据此宣称组件内部多行结构变化已覆盖。

每步独立核对完整业务模型、页面视图、范围、所有真实组件节点的七字段 dataset 与 32px 高度、HIGH/LOW 分支、精确页面补丁 key、独立 JSON 重放、页面与组件 callback 分段。组件实例数必须等于真实渲染行数。同一数据形状下，非窗口组件组去掉额外的 componentRows 属性补丁后，与页面级基线逐字节相同；完整页面补丁包含两份数据，不能称为同字节控制。结构步骤（move / update-moved / remove / append / clear）只作正确性核对，不混入性能汇总。没有执行真实点击或组件事件分发验收。

每格：页面 action-to-callback 中位数（min-max）ms / 组件最后确认 / 本步组件提交数 / 组件实例数 / UTF-8 B。隐藏时的窗口更新按设计不提交页面补丁，这类步骤的提交与确认记为 n/a，不记为 0。全部使用显式 Date.now（毫秒分辨率），不钳制负值。安装是已加载页面中的重置，不是冷启动；归一化、节点查询、截图、启动在计时外。命名模板不是组件，本轮才是组件边界；组件实例数随渲染行数增长，窗口组只渲染窗口内行。

| 行数/步骤 | ${componentArms.map(a => a.name).join(' | ')} |
| --- | ${componentArms.map(() => '---:').join(' | ')} |
${table.join('\n')}

仅描述本轮三个模拟器样本，不推导设备或自动阈值；公开组的模拟器结论分别覆盖 data 与单行 bindList 用法；不替代组件内部多行列表结构验收。没有独立插桩微信组件内部刷新、表达式求值、依赖分析、diff 或传输。

复跑：WECHAT_COLUMN_COMPONENT_PORT=<空闲端口> WECHAT_COLUMN_COMPONENT_SETTLE_MS=${settleBudgetMs} WECHAT_COLUMN_COMPONENT_STEP_MS=${stepBudgetMs} npm run benchmark:columns:component${replayArgs.length ? ' -- ' + replayArgs.join(' ') : ''}；另建封签工程与运行目录，失败保留。两层页面内栅栏使用 ${settleBudgetMs} ms，宿主 RPC 使用 ${stepBudgetMs} ms。
`, { flag: 'wx' });
  result.state = 'passed'; await save(true); completeRun(run);
  await rm(path.join(run.results, 'progress.json'), { force: true });
  console.log(`Saved ${path.relative(root, run.results)}`);
} catch (error) {
  result.state = 'failed'; result.error = error.stack ?? String(error);
  if (logicalControl) {
    logicalControl.defer('Run failed; no target mutation or restoration after uncertain async work');
    result.deferredLogicalCleanup = { ownedCallPending, job: error.benchmarkLongCall ?? null,
      control: logicalControl.record };
    if (Object.hasOwn(error, 'benchmarkLongCallResult')) {
      const file = 'failed-job-host-result.json';
      await writeFile(path.join(run.results, file), JSON.stringify(error.benchmarkLongCallResult) + '\n', { flag: 'wx' });
      result.failedJobHostResult = await hashFiles(run.results, [file]);
    }
  }
  if (mini) {
    try {
      const failure = await bounded(mini.evaluate(() => getCurrentPages().slice(-1)[0]?.__componentWitnessFailure),
        'Preserve component identity counterexample');
      if (failure) {
        const file = 'component-witness-failure.json';
        await writeFile(path.join(run.results, file), JSON.stringify(failure) + '\n');
        result.witnessFailure = { file, hashes: await hashFiles(run.results, [file]) };
      }
    } catch (captureError) { result.witnessCaptureError = String(captureError); }
  }
  if (debugControl) try { await debugControl.restore(); }
  catch (cleanupError) { result.debugRestoreError = cleanupError.stack ?? String(cleanupError); }
  await save(true); failRun(run, error); console.error(result.error); process.exitCode = 1;
} finally { mini?.disconnect(); }
if (process.exitCode) process.exit(process.exitCode);
