import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { buildColumnComponentProject } from './build-wechat-column-component.mjs';
import { wrapInspectorChildListChanged } from './experimental/inspector-child-list.mjs';
import { installInspectorMessageWitness } from './inspector-message-witness.mjs';
import { installInspectorAttributeProbe } from './inspector-attribute-probe.mjs';
import { installInspectorAttributeCache } from './inspector-attribute-cache.mjs';
import { installInspectorPseudoReplies } from './inspector-pseudo-replies.mjs';
import { installInspectorPseudoQueries } from './inspector-pseudo-queries.mjs';
import { installInspectorNativeStyles } from './inspector-native-styles.mjs';
import { installInspectorRenderRequests } from './inspector-render-requests.mjs';
import { installInspectorQueueTiming, installInspectorViewRenderTiming, installInspectorBackendRenderTiming } from './inspector-queue-timing.mjs';
import { acquireInspectorViewService, installInspectorViewListeners } from './inspector-view-listeners.mjs';
import { observeInspectorListenerBindings } from './inspector-listener-bindings.mjs';
import { inspectorListenerSites } from './shared/inspector-listener-sites.mjs';
import { bindInspectorListenerEvent } from './shared/inspector-listener-events.mjs';
import { bounded, navigate } from './wechat-appservice.mjs';
import { callLongRunningTracked } from './wechat-long-call.mjs';
import { openWeChatProject, runWeChatCli } from './shared/wechat-launch.mjs';
import { requireWeChatCliSuccess } from './shared/wechat-cli-control.mjs';
import { prepareWeChatProject, verifyWeChatBuild } from './shared/wechat-evidence.mjs';
import { readWeChatComponentEngine } from './shared/wechat-component-engine.mjs';
import { readGlassEaselIdentity } from './shared/glass-easel-identity.mjs';
import { componentArms, componentFixture, componentSteps, componentStructureSteps, checkComponentSample } from './shared/wechat-component.mjs';
import { applyWindowOperation } from './shared/wechat-window.mjs';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), port = Number(process.argv[2]), candidate = process.argv.includes('--candidate');
const enableInspector = process.argv.includes('--enable-inspector');
const verifyMessages = process.argv.includes('--verify-messages');
const profileAttributes = process.argv.includes('--profile-attributes');
const filterAttributes = process.argv.includes('--filter-attributes');
const exerciseCacheLifecycle = process.argv.includes('--exercise-cache-lifecycle');
const exercisePageLifecycle = process.argv.includes('--exercise-page-lifecycle');
const profileInstall = process.argv.includes('--profile-install');
const profilePseudoReplies = process.argv.includes('--profile-pseudo-replies');
const batchPseudoReplies = process.argv.includes('--batch-pseudo-replies');
const profilePseudoQueries = process.argv.includes('--profile-pseudo-queries');
const profileNativeStyles = process.argv.includes('--profile-native-styles');
const profileRenderAcks = process.argv.includes('--profile-render-acks');
const batchRenderAcks = process.argv.includes('--batch-render-acks');
const profileRenderRequests = process.argv.includes('--profile-render-requests');
const profileMessageQueue = process.argv.includes('--profile-message-queue');
const profileViewBackend = process.argv.includes('--profile-view-backend');
assert(!profileViewBackend || profileMessageQueue, 'Backend arrival timing requires queue timing');
assert(!profileMessageQueue || profileRenderRequests, 'Queue timing requires render request and acknowledgement capture');
assert(!profileRenderRequests || profileRenderAcks, 'Render request timing requires acknowledgement capture');
assert(!profileRenderAcks || profilePseudoQueries, 'Render acknowledgement capture requires query/reply timing boundaries');
assert(!batchRenderAcks || profileRenderAcks, 'Render acknowledgement batching requires raw acknowledgement capture');
assert(!profileNativeStyles || profilePseudoQueries, 'Native style timing requires query and reply capture');
assert(!profilePseudoQueries || (profilePseudoReplies && !exercisePageLifecycle), 'Query timing requires reply capture in one exact view');
assert(!batchPseudoReplies || profilePseudoReplies, 'Reply batching requires raw reply capture');
assert(!profilePseudoReplies || !exercisePageLifecycle, 'Reply capture currently requires one exact owned view');
assert(!filterAttributes || profileAttributes, 'Attribute filtering requires profiling and raw message capture');
assert(!exerciseCacheLifecycle || profileAttributes, 'Cache lifecycle checks require archived attribute events');
assert(!(profileAttributes && verifyMessages), 'Attribute profiling and the child-message oracle run separately');
assert(!profileInstall || !verifyMessages, 'CPU sampling must exclude the full-tree message oracle');
const option = name => { const at = process.argv.indexOf(name); return at < 0 ? null : process.argv[at + 1]; };
const inputPath = name => { const value = option(name); return value && path.relative(root, path.resolve(value)); };
const reuseSource = inputPath('--reuse'), reuseAudit = inputPath('--audit');
const indexPreparationSource = inputPath('--index-preparation');
const viewListenerSource = inputPath('--view-listener-source');
const listenerBindingSource = inputPath('--bind-view-listeners');
const pc13RoutingSource = inputPath('--route-pc13');
assert(!pc13RoutingSource || listenerBindingSource, 'PC13 routing requires fresh listener bindings');
assert(!listenerBindingSource || viewListenerSource, 'Listener binding requires owned listener timing');
assert(!viewListenerSource || (reuseSource && !exercisePageLifecycle), 'Listener timing requires one audited reused view');
assert(!indexPreparationSource || reuseSource, 'Index preparation requires the audited source scene');
const armName = option('--arm') ?? 'flat-local';
assert(['flat-local', 'native-value-component', 'public-component', 'public-list-component'].includes(armName), 'Unsupported inspector arm');
const arm = componentArms.find(value => value.name === armName);
assert(!exercisePageLifecycle || (arm.component && profileAttributes), 'Page lifecycle requires a component arm and attribute archives');
assert.equal(!!reuseSource, !!reuseAudit, 'Reusing a successful scene requires its independent audit');
assert(Number.isInteger(port) && port > 0 && port < 65536);
assert.equal(Number(process.env.WECHAT_COLUMN_COMPONENT_SETTLE_MS ?? 45000), 45000);
const run = runPaths(root, 'wechat-inspector-child-list'); await reserveRun(run);
const result = { state: 'running', port, candidate, enableInspector, verifyMessages, profileAttributes, filterAttributes, exerciseCacheLifecycle, reuseSource, reuseAudit, indexPreparationSource,
  arm: armName, protocolVersion: 3, exercisePageLifecycle, profileInstall, profiles: [], profileArtifacts: {},
  profilePseudoReplies, batchPseudoReplies, profilePseudoQueries, profileNativeStyles, profileRenderAcks, batchRenderAcks, profileRenderRequests, profileMessageQueue, profileViewBackend,
  viewListenerSource,
  listenerBindingSource,
  pc13RoutingSource,
  viewListenerLimits: viewListenerSource ? 'All six original page-command callbacks run in their original order with original arguments, receiver, result and exceptions. Synchronous inclusive timings include bridge and callback work. Bounded payload-shape observation and one real large JSON capture add overhead outside those timers. Listener identities change during diagnostics; not full consumer compatibility, stable performance or a deployed fix. Failure preserves wrappers and handles.' : null,
  queueTimingLimits: profileMessageQueue ? 'Observe original queue push/block/unblock/flush, page send/receive and view triggerPageReRender without replacing frames or callbacks. Timers and frame summaries add overhead. Synchronous nested durations overlap; logic/view clocks cannot be subtracted. No incoming view dispatch listener is replaced or registered. This is a diagnostic, not stable performance or a fix.' : null,
  renderRequestLimits: profileRenderRequests ? 'Original channel.render calls and callbacks run; observation replaces callback identity while preserving callback arguments, receiver and return. First four origins per archived step are sampled stacks, not complete attribution. Logic/view monotonic clocks are separate; no one-way IPC latency is inferred from subtracting them. View sends are timed synchronously. This is a diagnostic, not a fix or full callback-identity compatibility.' : null,
  pseudoQueryLimits: profilePseudoQueries ? 'Observe each original viewer pseudo-query return and settlement with the same promise, arguments and receiver. Per-query elapsed waits overlap and must not be summed as wall time. Records retain only pseudo-type results and view opcode numbers. Sampling and observer overhead are diagnostic, not stable performance or a fix.' : null,
  pseudoReplyLimits: profilePseudoReplies ? 'Owned view shadowSync reply tunnel diagnostic. Exact opcode-79 pseudo-type replies and, only with --profile-render-acks, opcode-9 render acknowledgements are archived. Each type coalesces only with its explicit batching flag, with one argument; callback IDs, values (including acknowledgement errors) and order are preserved. Unknown messages, additional arguments and receiver changes are barriers. Every input and output association is archived; no query, value or confirmation is skipped/cached. Microtask deferral changes scheduling and is not full consumer compatibility, a deployed fix or stable benchmark evidence.' : null,
  cpuProfileLimits: profileInstall ? 'App/view/UI CPU sampling at 1000us around the tracked 5000-row install and show operations. Targets start/stop sequentially; windows include command transport, job observation and archival overhead. Samples are statistical evidence, not exact function durations or stable benchmark timings. Only owned successfully started profiles are stopped; an existing profiler is not stopped or reused.' : null,
  attributeCacheVersion: 2,
  checks: [], jobs: [], jobArtifacts: {}, checkpoints: [], checkpointArtifacts: {}, exceptions: [], recoveries: [],
  attributeProfileLimits: profileAttributes ? 'Every callback runs. Unless --filter-attributes is explicit, every message is forwarded. Filtering suppresses only attribute messages identical to the cached CDP payload, with unknown nodes forwarded; it changes the event stream and is not a deployed fix. Full seed/attribute payloads are archived for independent state replay. Timers measure inclusive synchronous callback and listener dispatch, not async IPC/frontend work. Clocks, caching and raw capture add diagnostic overhead; this is not a stable performance estimate or proof of every inspector consumer semantic.' : null,
  limits: 'Explicit glass-easel selected-arm inspector-enabled diagnostic, on a fresh project or a completed independently audited scene. The initial adapter/observation state is recorded before any owned change; --enable-inspector explicitly enables DOM observation when needed, while Exparser keeps its original flag. Successful cleanup restores the original flags and descriptors. An owned in-memory callback wrapper is optional; the installed SDK and application code are unchanged. Counters, an empty-document prime and render/message fences change the diagnostic environment. --verify-messages independently enumerates children and wraps the formatter, so its timings cannot estimate candidate performance. This is not a formal benchmark, default SDK timing, physical input, all inspector semantics, a deployed fix, or device validation. Reused scenes retain their previous execution history. A quiet fence does not prove every global async queue drained. Failure preserves the project and any owned wrapper for inspection.' };
const save = () => writeFile(path.join(run.results, 'probe.json'), JSON.stringify(result, null, 2) + '\n');
const token = '__solidMiniChildList_' + randomUUID().replaceAll('-', '');
let mini, engine, reused, listenerContext, listenerPreload, listenerObserver, listenerGroup, listenerRoute, routingAudit, bindingKey, unsettled = false;
let activeProfile;
const service = async (name, method, ...args) => JSON.parse(await bounded(mini.evaluate(async (name, method, args) =>
  JSON.stringify({ value: await top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', name, method, ...args) }),
name, method, args), method)).value;
const evaluate = async expression => {
  const response = await service('IWebviewManagerServiceMain', 'sendDebuggerCommand', engine.app.id,
    'Runtime.evaluate', { expression, contextId: engine.context.id, returnByValue: true, awaitPromise: true });
  assert(!response.exceptionDetails, JSON.stringify(response.exceptionDetails)); return response.result.value;
};
const viewEvaluate = async expression => {
  const response = await service('IWebviewManagerServiceMain', 'sendDebuggerCommand', engine.view.id,
    'Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  assert(!response.exceptionDetails, JSON.stringify(response.exceptionDetails)); return response.result.value;
};
const pids = async () => {
  const values = {};
  for (const key of ['app', 'view', 'ui']) values[key] = await service('IWebviewManagerServiceMain', 'getProcessId', engine[key].id);
  return values;
};
const profilerCommand = (id, method, params = {}) => service('IWebviewManagerServiceMain', 'sendDebuggerCommand', id, method, params);
const listenerCall = async (method, args = []) => {
  const response = await profilerCommand(engine.view.id, 'Runtime.callFunctionOn', {
    objectId: listenerObserver, returnByValue: true, functionDeclaration: `function(...args){return this.${method}(...args)}`,
    arguments: args.map(value => ({ value })) });
  assert(!response.exceptionDetails, JSON.stringify(response.exceptionDetails)); return response.result.value;
};
const profileClock = async target => {
  const response = await profilerCommand(target.id, 'Runtime.evaluate', {
    ...(target.key === 'app' ? { contextId: engine.context.id } : {}),
    expression: 'performance.now()', returnByValue: true,
  });
  assert(!response.exceptionDetails, JSON.stringify(response.exceptionDetails));
  assert(Number.isFinite(response.result.value)); return response.result.value;
};
const startProfiles = async () => {
  const record = { check: { ...result.pending }, engine, pidsBefore: await pids(), state: 'preparing', targets: [] };
  result.profiles.push(record); activeProfile = record; await save();
  // Check all targets before starting any profile. A running foreign profiler
  // rejects setSamplingInterval; never stop it to make this probe proceed.
  for (const key of ['app', 'view', 'ui']) {
    const target = { key, id: engine[key].id, state: 'preparing' }; record.targets.push(target); await save();
    await profilerCommand(target.id, 'Profiler.enable');
    await profilerCommand(target.id, 'Profiler.setSamplingInterval', { interval: 1000 });
    target.state = 'prepared'; await save();
  }
  for (const target of record.targets) {
    target.startRequestedAt = new Date().toISOString(); await save();
    if (target.key !== 'ui') target.clock = { beforeStart: await profileClock(target) };
    await profilerCommand(target.id, 'Profiler.start');
    if (target.clock) target.clock.afterStart = await profileClock(target);
    target.state = 'started'; target.startedAt = new Date().toISOString(); await save();
  }
  record.state = 'sampling'; record.operationStartedAt = new Date().toISOString(); await save();
};
const stopProfiles = async interrupted => {
  const record = activeProfile; if (!record) return;
  record.operationFinishedAt ??= new Date().toISOString(); record.interrupted = interrupted; await save();
  const failures = [];
  for (const target of record.targets) {
    if (target.state !== 'started') continue;
    try {
      target.stopRequestedAt = new Date().toISOString(); await save();
      if (target.clock) target.clock.beforeStop = await profileClock(target);
      const response = await profilerCommand(target.id, 'Profiler.stop');
      if (target.clock) target.clock.afterStop = await profileClock(target);
      target.state = 'stopped'; target.stoppedAt = new Date().toISOString();
      assert(response.profile, 'Profiler.stop must return the raw profile');
      target.file = `cpu-${record.check.n}-${record.check.id}-${target.key}.cpuprofile`;
      await writeFile(path.join(run.results, target.file), JSON.stringify(response.profile) + '\n', { flag: 'wx' });
      Object.assign(result.profileArtifacts, await hashFiles(run.results, [target.file])); await save();
      await profilerCommand(target.id, 'Profiler.disable');
      target.state = 'complete'; await save();
    } catch (error) { target.error = error.stack; failures.push(error); await save(); }
  }
  record.pidsAfter = await pids();
  record.state = !interrupted && failures.length === 0 && record.targets.every(target => target.state === 'complete') ? 'complete' : 'interrupted';
  activeProfile = null; await save();
  if (failures.length) throw new AggregateError(failures, 'Owned CPU profile collection failed');
  if (!interrupted) assert.deepEqual(record.pidsAfter, record.pidsBefore);
};
const phase = async value => { result.phase = value; await save(); };
const checkpoint = async (label, value) => {
  const file = `checkpoint-${result.pending.n}-${result.pending.id}-${label}.json`;
  await writeFile(path.join(run.results, file), JSON.stringify(value) + '\n', { flag: 'wx' });
  Object.assign(result.checkpointArtifacts, await hashFiles(run.results, [file]));
  result.checkpoints.push({ ...result.pending, label, file }); await save();
};
const state = () => evaluate(`(()=>{const s=globalThis[${JSON.stringify(token)}],t=s.tree,a=__inspectee__._inspectee.adapters;
  return{observation:t._enableObservation,dom:a.DOM.enabled,exparser:a.Exparser.enabled,shared:a.DOM.tree===a.Exparser.tree,
    currentTree:t===a.DOM.tree,mode:t.getMode(),observers:t._rootObservers.length,roots:t.roots.length,sent:t.sentNodeIdSet.size,
    children:t.sentChildNodeIdSet.size,events:s.events,lastEvent:s.lastEvent,counts:s.counts,prime:s.prime,
    messageWitness:s.witness?.state()??null,attributeProbe:s.attributes?.state()??null,
    pseudoQueries:s.queries?.state()??null,
    owned:t.treeViewer.observeTree===s.observeWrapper&&t.treeViewer.getChildren===s.childrenWrapper};})()`);
const fence = async () => {
  await evaluate(`(()=>{const s=globalThis[${JSON.stringify(token)}],a=__glassEaselAdapter__,p=a.getAppServiceEngine().getCurrentPages().slice(-1)[0],
    b=a.getEnv().pages.get(p.__wxWebviewId__).renderBackend;s.renderCallbacks=0;
    b.channel.render(()=>{s.renderCallbacks++;setTimeout(()=>b.channel.render(()=>s.renderCallbacks++),0)});return true;})()`);
  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    const value = await evaluate(`(()=>{const s=globalThis[${JSON.stringify(token)}];return{now:Date.now(),last:s.lastEvent,
      callbacks:s.renderCallbacks,prime:s.prime};})()`);
    assert.notEqual(value.prime?.state, 'failed', value.prime?.error);
    if (value.callbacks === 2 && value.prime?.state === 'complete' && value.now - value.last >= 200) return value;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw Error('Inspector render/message fence timed out');
};
const tracked = async (method, ...args) => {
  const job = { method, check: result.pageLifecycleActive ? { lifecycle: result.pageLifecycle.steps.length } : result.pending };
  (result.pageLifecycleActive ? result.pageLifecycle.jobs : result.jobs).push(job); unsettled = true;
  const value = await callLongRunningTracked(mini, method, 300000, {
    async onStage(status) { job.status = status; await save(); },
    async onResult(value, status) {
      job.file = `job-${status.id}.json`;
      await writeFile(path.join(run.results, job.file), JSON.stringify({ status, value }) + '\n', { flag: 'wx' });
      Object.assign(result.jobArtifacts, await hashFiles(run.results, [job.file])); await save();
    },
  }, ...args);
  unsettled = false; return value;
};
try {
  if (reuseSource) {
    await phase('verify-audited-reuse');
    reused = JSON.parse(await readFile(reuseSource));
    const audit = JSON.parse(await readFile(reuseAudit));
    assert.equal(reused.state, 'complete'); assert.equal(reused.restored.restored, true);
    assert.equal(reused.checks.length, 42); assert.equal(reused.checks.at(-1).id, 'clear');
    assert.equal(audit.state, 'complete'); assert.equal(audit.source, reuseSource); assert.equal(audit.replay.length, 42);
    await verifyHashes(root, audit.inputs);
    await verifyHashes(path.join(path.dirname(reuseSource), 'sources'), reused.inputs);
    assert.equal(port, reused.port);
  } else {
    assert.notEqual(process.env.WECHAT_SKIP_BUILD, '1', 'Existing scenes require explicit audited reuse');
    assert.notEqual(process.env.WECHAT_CONNECT, '1');
  }
  if (viewListenerSource) {
    listenerContext = JSON.parse(await readFile(viewListenerSource));
    assert.equal(listenerContext.state, 'complete');
    const contextScene = JSON.parse(await readFile(listenerContext.source));
    assert.equal(contextScene.state, 'complete'); assert.equal(contextScene.project.buildId, reused.project.buildId);
    assert.deepEqual(contextScene.pidsAfter, reused.pidsAfter);
    assert.equal(listenerContext.observation.restored, true);
    await verifyHashes(root, listenerContext.inputs);
    listenerPreload = JSON.parse(await readFile(listenerContext.preloadSource));
    assert.equal(listenerPreload.state, 'complete'); assert.equal(listenerPreload.source, listenerContext.source);
    assert.equal(createHash('sha256').update(await readFile(listenerPreload.runtime.sourceFile)).digest('hex'), listenerPreload.runtime.sha256);
  }
  if (listenerBindingSource) {
    listenerRoute = JSON.parse(await readFile(listenerBindingSource));
    assert.equal(listenerRoute.state, 'complete'); assert.equal(listenerRoute.source, viewListenerSource);
    await verifyHashes(root, listenerRoute.inputs);
    const sdk = listenerContext.runtimeSources.find(s => s.scriptId === listenerRoute.runtimeSource.scriptId);
    assert.deepEqual(sdk, listenerRoute.runtimeSource);
    assert.equal(sdk.sha256, 'a24f76aae046edfa52ada63ce7805ef2497d6f9ec88941456483a3c971da331b', 'Only the reviewed complete SDK source is eligible');
    assert.equal(createHash('sha256').update(await readFile(sdk.file)).digest('hex'), sdk.sha256);
    result.listenerSites = inspectorListenerSites(listenerRoute, await readFile(sdk.file, 'utf8'));
  }
  if (pc13RoutingSource) {
    routingAudit = JSON.parse(await readFile(pc13RoutingSource));
    assert.equal(routingAudit.state, 'complete');
    await verifyHashes(root, routingAudit.inputs); await verifyHashes(path.dirname(pc13RoutingSource), routingAudit.artifacts);
    const evidence = JSON.parse(await readFile(routingAudit.source));
    assert.equal(evidence.listenerBindingSource, listenerBindingSource); assert.equal(evidence.viewListenerSource, viewListenerSource);
    assert.equal(routingAudit.pc13Candidate.sdkSha256, listenerRoute.runtimeSource.sha256);
    assert.equal(routingAudit.pc13Candidate.command, 'PC13');
    assert.equal(routingAudit.bindings.length, 6);
    result.viewListenerLimits = 'Explicit PC13 diagnostic: after exact-source fresh six-callback bindings and Debugger removal, ordinary own-data PC13 payloads with exact dispatcher metadata and receiver reach only the AppService publish callback. Other commands, shapes, receivers and argument counts forward to all six. The five skipped source-guarded callbacks return undefined for PC13. Listener identity and instrumentation change the environment; this is not a deployed fix or full/default consumer compatibility. Failure preserves the scene.';
  }
  await phase('build');
  if (reused) {
    // Resolve the exact project from its audited record, never a typed path.
    result.project = { ...reused.project, bundleHashes: {} };
    await verifyHashes(root, result.project.buildInputs);
    await verifyHashes(result.project.project, result.project.projectHashes);
    for (const file of Object.keys(result.project.projectHashes)) {
      const destination = path.join(run.results, 'artifacts', file);
      await mkdir(path.dirname(destination), { recursive: true });
      await copyFile(path.join(result.project.project, file), destination);
      result.project.bundleHashes[path.relative(root, destination)] = result.project.projectHashes[file];
    }
    await verifyHashes(path.join(run.results, 'artifacts'), result.project.projectHashes);
  } else {
    result.project = await prepareWeChatProject(root, run, project => buildColumnComponentProject(project, {
      componentFramework: 'glass-easel', glassEaselWebview: true, pageGlassEaselWebview: true, lazyCodeLoading: 'requiredComponents',
    }));
  }
  result.inputs = await hashFiles(root, [...new Set([...Object.keys(result.project.buildInputs),
    'benchmarks/probe-wechat-inspector-child-list.mjs', 'benchmarks/experimental/inspector-child-list.mjs',
    'benchmarks/inspector-message-witness.mjs',
    'benchmarks/inspector-attribute-probe.mjs',
    'benchmarks/inspector-attribute-cache.mjs',
    'benchmarks/inspector-pseudo-replies.mjs',
    'benchmarks/inspector-pseudo-queries.mjs',
    'benchmarks/inspector-native-styles.mjs',
    'benchmarks/inspector-render-requests.mjs',
    'benchmarks/inspector-queue-timing.mjs',
    'benchmarks/inspector-view-listeners.mjs',
    'benchmarks/inspector-listener-bindings.mjs', 'benchmarks/shared/inspector-listener-sites.mjs',
    'benchmarks/shared/inspector-listener-events.mjs',
    'benchmarks/shared/wechat-component-engine.mjs', 'benchmarks/shared/wechat-cli-control.mjs', 'benchmarks/wechat-long-call.mjs',
    'benchmarks/shared/glass-easel-identity.mjs',
    ...(reuseSource ? [reuseSource, reuseAudit] : []), ...(indexPreparationSource ? [indexPreparationSource] : []),
    ...(viewListenerSource ? [viewListenerSource, listenerContext.preloadSource, listenerPreload.runtime.sourceFile] : []),
    ...(listenerBindingSource ? [listenerBindingSource, listenerRoute.runtimeSource.file] : []),
    ...(pc13RoutingSource ? [pc13RoutingSource] : [])])]);
  for (const file of Object.keys(result.inputs)) {
    const dest = path.join(run.results, 'sources', file); await mkdir(path.dirname(dest), { recursive: true });
    await writeFile(dest, await readFile(file), { flag: 'wx' });
  }
  await phase('launch');
  if (reused) {
    mini = await bounded(automator.connect({ wsEndpoint: `ws://127.0.0.1:${port}` }), 'Connect audited completed scene');
    result.connection = 'connect-audited-completed-scene';
  } else {
    result.cli = requireWeChatCliSuccess(await runWeChatCli(['auto', '--project', result.project.project,
      '--auto-port', String(port), '--trust-project'], 'Open owned inspector diagnostic'));
    mini = await openWeChatProject({ project: result.project.project, port, buildId: result.project.buildId, open: false });
  }
  mini.on('exception', error => result.exceptions.push(String(error)));
  mini.on('benchmark:rpc-recovery', event => result.recoveries.push(event));
  await verifyWeChatBuild(mini, result.project.buildId, bounded);
  if (!reused) await navigate(mini, '/pages/' + armName + '/index');
  engine = result.engine = await readWeChatComponentEngine(mini, result.project.project, result.project.buildId);
  assert.equal(engine.logical.framework, 'glass-easel'); assert.equal(engine.nativeView.framework, 'glass-easel');
  assert.equal(engine.nativeView.rows, 0);
  result.pidsBefore = await pids(); assert(Object.values(result.pidsBefore).every(value => value > 0));
  if (reused) {
    assert.deepEqual(result.pidsBefore, reused.pidsAfter);
    for (const key of ['app', 'view', 'ui']) assert.equal(engine[key].id, reused.engine[key].id);
    assert.equal(engine.current.build, reused.engine.current.build);
    assert.equal(engine.current.route, reused.engine.current.route);
  }
  if (indexPreparationSource) {
    const preparation = JSON.parse(await readFile(indexPreparationSource));
    assert.equal(preparation.state, 'complete'); assert.equal(preparation.release, true);
    assert.equal(preparation.source, reuseSource); assert.equal(preparation.auditSource, reuseAudit);
    await verifyHashes(root, preparation.inputs); await verifyHashes(path.dirname(indexPreparationSource), preparation.artifacts);
    assert.deepEqual(preparation.engineAfter, engine); assert.deepEqual(preparation.pidsAfter, result.pidsBefore);
    assert.equal(preparation.afterCensus.counts.detached, 0); assert.equal(preparation.afterCensus.counts.detachedPseudo, 0);
    const actual = await evaluate(`(()=>{const t=__inspectee__._inspectee.adapters.DOM.tree;
      return{nodes:t.nodeIdMap.size,reverse:t.idNodeMap.size,pseudoNodes:t.pseudoNodeIdMap.size,
        ids:[...t.nodeIdMap.values()],counter:t.nodeId._id}})()`);
    assert.deepEqual({ nodes:actual.nodes,reverse:actual.reverse,pseudoNodes:actual.pseudoNodes },preparation.afterCensus.after);
    assert.deepEqual(actual.ids,preparation.afterCensus.connectedIds); assert.equal(actual.counter,preparation.after.nodeCounter);
    result.indexPreparation = { actual, source:indexPreparationSource, limits:preparation.limits }; await save();
  }
  if (engine.current.route !== 'pages/' + armName + '/index') {
    result.navigation = { before: { engine, pids: result.pidsBefore } };
    await phase('navigate-audited-empty-page');
    await navigate(mini, '/pages/' + armName + '/index');
    engine = result.engine = await readWeChatComponentEngine(mini, result.project.project, result.project.buildId);
    assert.equal(engine.logical.framework, 'glass-easel'); assert.equal(engine.nativeView.framework, 'glass-easel');
    assert.equal(engine.nativeView.rows, 0); assert.equal(engine.current.build, result.project.buildId);
    const previous = result.navigation.before;
    result.pidsBefore = await pids();
    assert(Object.values(result.pidsBefore).every(value => value > 0));
    for (const key of ['app', 'ui']) {
      assert.equal(engine[key].id, previous.engine[key].id);
      assert.equal(result.pidsBefore[key], previous.pids[key]);
    }
    result.navigation.after = { engine, pids: result.pidsBefore };
  }
  assert.equal(engine.current.route, 'pages/' + armName + '/index');
  if (viewListenerSource) {
    await phase('acquire-owned-view-service');
    assert.deepEqual(result.pidsBefore, listenerContext.pidsAfter);
    for (const key of ['app', 'view', 'ui']) assert.equal(engine[key].id, listenerContext.engine[key].id);
    const code = await readFile(listenerPreload.runtime.sourceFile, 'utf8');
    const needle = 'onMessage(e,t){const n=this._cmdListeners.get(e)||[];';
    const offset = code.indexOf(needle); assert(offset > 0); assert.equal(code.indexOf(needle, offset + 1), -1);
    const lines = code.slice(0, offset + 'onMessage(e,t){'.length).split('\n');
    const id = randomUUID(); listenerGroup = 'solid-mini-view-listeners-' + id;
    const config = { viewId: engine.view.id, group: listenerGroup, key: '__solidMiniListener_' + id,
      cmd: listenerGroup, source: code,
      location: { scriptId: listenerPreload.scriptId, lineNumber: lines.length - 1, columnNumber: lines.at(-1).length } };
    result.viewListenerConfig = { ...config, source: undefined };
    const response = await profilerCommand(engine.ui.id, 'Runtime.evaluate', { returnByValue: true, awaitPromise: true,
      expression: `(${acquireInspectorViewService})(${JSON.stringify(config)})` });
    assert(!response.exceptionDetails, JSON.stringify(response.exceptionDetails));
    const acquisition = result.viewListenerAcquisition = response.result.value; await save();
    assert.deepEqual(acquisition.errors, []); assert.equal(acquisition.sourceMatched, true);
    assert.equal(acquisition.initialDebuggerDisabled, true);
    for (const key of ['breakpointRemoved', 'debuggerRestoredDisabled', 'subscriptionDisposed', 'callbackReleased']) assert.equal(acquisition.cleanup[key], true);
    assert.equal(acquisition.cleanup.page.keyAbsent, true); assert.equal(acquisition.cleanup.page.rows, 0);
    assert.equal(acquisition.cleanup.service.keyAbsent, true); assert.equal(acquisition.cleanup.service.size, acquisition.initial.size);
    result.viewListenerService = acquisition.handle;
  }
  await phase('inspect-fresh-adapter-state');
  result.fresh = await evaluate(`(()=>{const a=__inspectee__._inspectee.adapters,t=a.DOM.tree;
    return{observation:t._enableObservation,dom:a.DOM.enabled,exparser:a.Exparser.enabled,shared:t===a.Exparser.tree,
      mode:t.getMode(),observers:t._rootObservers.length,roots:t.roots.length};})()`);
  assert.equal(result.fresh.shared, true); assert.equal(result.fresh.mode, 'shadow-skip-virtual');
  assert.equal(result.fresh.observers, result.fresh.observation ? result.fresh.roots : 0);
  if (reused) for (const key of ['observation', 'dom', 'exparser']) assert.equal(result.fresh[key], reused.restored[key]);
  assert(enableInspector || (result.fresh.observation && result.fresh.dom),
    'Inspector is not enabled; explicit --enable-inspector is required to change the fresh state');
  await save();
  await phase('install-owned-diagnostic');
  result.installed = await evaluate(`(async()=>{const key=${JSON.stringify(token)};if(globalThis[key])throw Error('Existing owner');
    const a=__inspectee__._inspectee.adapters,t=a.DOM.tree,v=t.treeViewer;
    const fresh=${JSON.stringify(result.fresh)};
    if(t!==a.Exparser.tree||t._enableObservation!==fresh.observation||a.DOM.enabled!==fresh.dom||a.Exparser.enabled!==fresh.exparser)
      throw Error('Fresh inspector state changed before claim');
    const s=globalThis[key]={tree:t,viewer:v,events:0,lastEvent:Date.now(),counts:{notifications:0,delegated:0,enumerations:0,returned:0,messages:{}},
      fresh,
      observe:v.observeTree,children:v.getChildren,observeDescriptor:Object.getOwnPropertyDescriptor(v,'observeTree'),
      childrenDescriptor:Object.getOwnPropertyDescriptor(v,'getChildren')};
    if(!a.DOM.enabled)await a.DOM.enable();
    if(!t._enableObservation)t.enableObservation();
    if(!t._enableObservation||!a.DOM.enabled||a.Exparser.enabled!==fresh.exparser)throw Error('Inspector activation failed');
    const wrap=(${wrapInspectorChildListChanged.toString()});
    if(${profileAttributes})s.attributes=(${installInspectorAttributeProbe.toString()})(t,${filterAttributes},(${installInspectorAttributeCache.toString()}));
    if(${verifyMessages})s.witness=(${installInspectorMessageWitness.toString()})(t,s.children);
    s.observeWrapper=function(root,mode,callbacks){const original=callbacks.onChildListChanged;
      if(!original||!t.roots.includes(root))return s.observe.call(this,root,mode,callbacks);
      const delegated=(...args)=>{s.counts.delegated++;return original(...args)},base=${candidate ? 'wrap(t,delegated)' : 'delegated'},
        changed=s.witness?s.witness.wrap(base):base;
      return s.observe.call(this,root,mode,{...callbacks,
        onAttributeChanged:s.attributes?s.attributes.wrap(callbacks.onAttributeChanged):callbacks.onAttributeChanged,
        onChildListChanged:(...args)=>{s.counts.notifications++;return changed(...args)}})};
    s.childrenWrapper=function(...args){const children=s.children.apply(this,args);s.counts.enumerations++;s.counts.returned+=children.length;return children};
    Object.defineProperty(v,'observeTree',{configurable:true,writable:true,value:s.observeWrapper});
    Object.defineProperty(v,'getChildren',{configurable:true,writable:true,value:s.childrenWrapper});
    s.listener=name=>{s.events++;s.lastEvent=Date.now();s.counts.messages[name]=(s.counts.messages[name]??0)+1};
    t.addEventListener(s.listener);t._disconnectAllObservers();t.observeRoots();
    const prime=s.prime={state:'running'};t.getDocument({depth:-1}).then(()=>{prime.state='complete'},e=>{prime.state='failed';prime.error=String(e)});
    return{observeRoots:String(t.observeRoots),mode:t.getMode(),observation:t._enableObservation,dom:a.DOM.enabled,exparser:a.Exparser.enabled};})()`);
  result.observerHash = createHash('sha256').update(result.installed.observeRoots).digest('hex');
  result.initialFence = await fence();
  if (exerciseCacheLifecycle) {
    // Only the verified empty, owned scene is exercised; never reset an app,
    // restart a failed target, or use an inspector reset to drain async work.
    result.cacheLifecycle = [];
    for (const operation of ['sdk-reset', 'document-updated', 'composed', 'original-mode', 'concurrent-documents']) {
      await phase('cache-lifecycle-' + operation);
      const before = await state();
      const started = await evaluate(`(()=>{const s=globalThis[${JSON.stringify(token)}],t=s.tree,operation=${JSON.stringify(operation)};
        if(operation==='sdk-reset')t._reset();
        if(operation==='document-updated')t.resetDocument();
        if(operation==='composed')t.setMode('composed');
        if(operation==='original-mode')t.setMode(s.fresh.mode);
        const invalidated=s.attributes.state().cache,prime=s.prime={state:'running'};
        const reads=operation==='concurrent-documents'?[t.getDocument({depth:-1}),t.getDocument({depth:-1})]:[t.getDocument({depth:-1})];
        Promise.all(reads).then(()=>{prime.state='complete'},error=>{prime.state='failed';prime.error=String(error)});
        return{invalidated,requested:s.attributes.state().cache};})()`);
      if (operation !== 'concurrent-documents') assert.equal(started.invalidated.knownUpperBound, 0);
      assert.equal(started.requested.pendingDocuments, operation === 'concurrent-documents' ? 2 : 1);
      const afterFence = await fence(), after = await state();
      assert.equal(after.attributeProbe.cache.pendingDocuments, 0); assert.equal(after.attributeProbe.owned, true);
      assert.equal(after.mode, operation === 'composed' ? 'composed' : result.fresh.mode);
      assert(after.attributeProbe.cache.knownUpperBound > 0);
      result.cacheLifecycle.push({ operation, before, started, afterFence, after }); await save();
    }
  }
  if (profileAttributes) result.initialAttributeEvents = await evaluate(`globalThis[${JSON.stringify(token)}].attributes.takeEvents()`);
  if (exercisePageLifecycle) {
    result.pageLifecycle = { start: { engine, pids: result.pidsBefore }, steps: [], jobs: [] };
    result.pageLifecycleActive = true;
    const other = componentArms.find(value => value.name === (armName === 'public-list-component' ? 'public-component' : 'public-list-component'));
    for (const [kind, currentArm] of [['install', arm], ['navigate', other], ['install', other], ['navigate', arm]]) {
      await phase('page-lifecycle-' + kind + '-' + currentArm.name);
      const before = await state(), engineBefore = engine, pidsBefore = await pids();
      assert.equal(before.currentTree, true); assert.equal(before.owned, true);
      let trace = null;
      if (kind === 'install') trace = await tracked('windowMeasure', componentFixture(100), true);
      else {
        await navigate(mini, '/pages/' + currentArm.name + '/index');
        engine = await readWeChatComponentEngine(mini, result.project.project, result.project.buildId);
        assert.equal(engine.logical.framework, 'glass-easel'); assert.equal(engine.nativeView.framework, 'glass-easel');
        assert.equal(engine.nativeView.rows, 0); assert.equal(engine.current.route, 'pages/' + currentArm.name + '/index');
        assert.equal((await state()).currentTree, true, 'Page navigation retains the owned inspector tree');
        await evaluate(`(()=>{const s=globalThis[${JSON.stringify(token)}],prime=s.prime={state:'running'};
          s.tree.getDocument({depth:-1}).then(()=>prime.state='complete',e=>{prime.state='failed';prime.error=String(e)});return true})()`);
      }
      const afterFence = await fence(), snapshot = await tracked('windowSnapshot'), componentRows = await tracked('windowComponentRows');
      const nativeIdentity = await readGlassEaselIdentity(mini, engine, snapshot.rows.map(row => row.dataset));
      if (kind === 'install') checkComponentSample(snapshot, trace, currentArm,
        { rows: componentFixture(100), start: 0, visible: true }, {}, 'install', componentRows);
      else {
        assert.deepEqual(snapshot.model, []); assert.deepEqual(snapshot.rows, []); assert.deepEqual(componentRows, []);
        assert.equal(snapshot.pending, 0); assert.equal(snapshot.componentPending, 0);
      }
      const after = await state(), pidsAfter = await pids();
      assert.equal(after.currentTree, true); assert.equal(after.owned, true);
      for (const key of ['observation', 'dom', 'exparser', 'shared', 'mode']) assert.equal(after[key], before[key]);
      for (const key of ['app', 'ui']) {
        assert.equal(engine[key].id, engineBefore[key].id); assert.equal(pidsAfter[key], pidsBefore[key]);
      }
      assert(Object.values(pidsAfter).every(value => value > 0));
      const attributeEvents = await evaluate(`globalThis[${JSON.stringify(token)}].attributes.takeEvents()`);
      result.pageLifecycle.steps.push({ kind, arm: currentArm.name, before, after, trace, snapshot, componentRows, nativeIdentity,
        afterFence, engineBefore, engineAfter: engine, pidsBefore, pidsAfter, attributeEvents });
      await save();
    }
    result.engine = engine; result.pidsBefore = await pids();
    result.pageLifecycle.end = { engine, pids: result.pidsBefore };
    delete result.pageLifecycleActive;
  }
  if (profilePseudoReplies) {
    result.pseudoReplyInstalled = await viewEvaluate(`(()=>{const key=${JSON.stringify(token)},t=__webViewSDK__._shadowSyncTunnel;
      if(globalThis[key])throw Error('View owner already exists');
      const source=String(t.sendSync);
      if(source!=='sendSync(t,i){e("shadowSync",t,i)}')throw Error('Unverified view reply transport');
      const probe=(${installInspectorPseudoReplies.toString()})(t,${batchPseudoReplies},${profilePseudoQueries},${profileRenderAcks ? batchRenderAcks : 'null'},${profileRenderRequests ? '()=>performance.now()' : 'null'});
      const styles=${profileNativeStyles}?(${installInspectorNativeStyles.toString()})(globalThis):null;
      const renderSource=String(wx.triggerPageReRender);
      if(${profileMessageQueue}&&renderSource!=='triggerPageReRender(){on.traceBeginEvent("Component","pageReRender",{}),document.dispatchEvent(new CustomEvent("pageReRender",{})),on.traceEndEvent()}')throw Error('Unverified view render method');
      const renders=${profileMessageQueue}?(${installInspectorViewRenderTiming.toString()})(wx):null;
      const backend=${profileViewBackend}?__glassEaselAdapter__.getEnv().getBackend():null,backendSource=backend?String(backend.render):null;
      if(backend&&backendSource!=='render(e){window.requestAnimationFrame((()=>{h("Render Callback",e,this,[null])}))}')throw Error('Unverified backend render method');
      const backendRenders=backend?(${installInspectorBackendRenderTiming.toString()})(backend):null;
      globalThis[key]={probe,styles,renders,backendRenders};return{source,state:probe.state(),nativeStyleSource:styles?.source??null,viewRenderSource:renderSource,backendSource}})()`);
    assert.equal(result.pseudoReplyInstalled.state.owned, true); await save();
  }
  if (profilePseudoQueries) {
    result.pseudoQueryInstalled = await evaluate(`(()=>{const s=globalThis[${JSON.stringify(token)}];
      s.queries=(${installInspectorPseudoQueries.toString()})(s.viewer);
      return{source:s.queries.source,state:s.queries.state()}})()`);
    assert.equal(result.pseudoQueryInstalled.state.owned, true); await save();
  }
  if (profileRenderRequests) {
    result.renderRequestInstalled = await evaluate(`(()=>{const s=globalThis[${JSON.stringify(token)}],c=s.tree.roots[0].getBackendContext().channel;
      if(String(c.render)!=='t=>e([8,u(t)])')throw Error('Unverified render request channel');
      s.renders=(${installInspectorRenderRequests.toString()})(c);return{source:s.renders.source,state:s.renders.state()}})()`);
    assert.equal(result.renderRequestInstalled.state.owned, true); await save();
  }
  if (profileMessageQueue) {
    result.queueTimingInstalled = await evaluate(`(()=>{const s=globalThis[${JSON.stringify(token)}],a=__glassEaselAdapter__,e=a.getAppServiceEngine(),
      id=e.getCurrentPages().slice(-1)[0].__wxWebviewId__,page=a.getEnv().pages.get(id);
      if(String(page._sendMessage)!=='e=>r.sendSync(e,[this.id])'||String(page._messageQueue.push)!=='e=>{r.push(e),a||i||(i=!0,t(n))}')throw Error('Unverified logical queue');
      s.queueTiming=(${installInspectorQueueTiming.toString()})(page);return s.queueTiming.state()})()`);
    assert.equal(result.queueTimingInstalled.owned, true); await save();
  }
  if (viewListenerSource) {
    await phase('install-owned-view-listeners');
    const response = await profilerCommand(engine.view.id, 'Runtime.callFunctionOn', {
      objectId: result.viewListenerService, objectGroup: listenerGroup,
      functionDeclaration: `function(){return (${installInspectorViewListeners})(this,${JSON.stringify(listenerGroup)})}` });
    assert(!response.exceptionDetails, JSON.stringify(response.exceptionDetails));
    listenerObserver = result.viewListenerObserver = response.result.objectId; assert(listenerObserver);
    result.viewListenerInstalled = await listenerCall('state'); assert.equal(result.viewListenerInstalled.owned, true);
  }
  if (listenerBindingSource) {
    await phase('observe-sdk-listener-bindings');
    bindingKey = '__solidMiniBindings_' + randomUUID().replaceAll('-', '');
    const config = { key: bindingKey, owner: listenerGroup, viewId: engine.view.id,
      scriptId: listenerRoute.runtimeSource.scriptId, source: await readFile(listenerRoute.runtimeSource.file, 'utf8'), sites: result.listenerSites };
    result.listenerBindingConfig = { ...config, source: undefined };
    const response = await profilerCommand(engine.ui.id, 'Runtime.evaluate', { returnByValue: true, awaitPromise: true,
      expression: `(${observeInspectorListenerBindings})(${JSON.stringify(config)})` });
    assert(!response.exceptionDetails, JSON.stringify(response.exceptionDetails));
    result.listenerBindingStarted = response.result.value; await save();
    assert.equal(result.listenerBindingStarted.started, true);
  }
  result.before = await state();
  assert.equal(result.before.currentTree, true);
  assert.equal(result.before.mode, 'shadow-skip-virtual');
  assert.equal(result.before.dom, true); assert.equal(result.before.observation, true);
  assert.equal(result.before.exparser, result.fresh.exparser);
  for (const n of [100, 1000, 5000]) {
    const model = { rows: componentFixture(n), start: 0, visible: true }, replay = {};
    for (const step of [{ id: 'install', operation: model.rows, install: true }, ...componentSteps(n), ...componentStructureSteps(n)]) {
      if (!step.install) applyWindowOperation(model, step.operation);
      result.pending = { n, id: step.id }; await phase('operation');
      const before = await state();
      const listenerBefore = viewListenerSource ? await listenerCall('checkpoint') : null;
      const queryBefore = profilePseudoQueries ? await evaluate(`globalThis[${JSON.stringify(token)}].queries.checkpoint()`) : null;
      const renderBefore = profileRenderRequests ? await evaluate(`globalThis[${JSON.stringify(token)}].renders.checkpoint()`) : null;
      const queueBefore = profileMessageQueue ? await evaluate(`globalThis[${JSON.stringify(token)}].queueTiming.checkpoint()`) : null;
      const viewRenderBefore = profileMessageQueue ? await viewEvaluate(`globalThis[${JSON.stringify(token)}].renders.checkpoint()`) : null;
      const backendBefore = profileViewBackend ? await viewEvaluate(`globalThis[${JSON.stringify(token)}].backendRenders.checkpoint()`) : null;
      const pseudoBeforeRecord = profilePseudoReplies ? await viewEvaluate(`(()=>{const s=globalThis[${JSON.stringify(token)}];return{at:s.probe.mark(),replies:s.probe.state(),styles:s.styles?.state()??null}})()`) : null;
      const pseudoBefore = pseudoBeforeRecord?.replies;
      const sampling = profileInstall && n === 5000 && ['install', 'show'].includes(step.id);
      if (sampling) await startProfiles();
      const trace = await tracked('windowMeasure', step.operation, !!step.install);
      const listenerMeasured = viewListenerSource ? await listenerCall('checkpoint') : null;
      const queryMeasured = profilePseudoQueries ? await evaluate(`globalThis[${JSON.stringify(token)}].queries.checkpoint()`) : null;
      const renderMeasured = profileRenderRequests ? await evaluate(`globalThis[${JSON.stringify(token)}].renders.checkpoint()`) : null;
      const queueMeasured = profileMessageQueue ? await evaluate(`globalThis[${JSON.stringify(token)}].queueTiming.checkpoint()`) : null;
      const viewRenderMeasured = profileMessageQueue ? await viewEvaluate(`globalThis[${JSON.stringify(token)}].renders.checkpoint()`) : null;
      const backendMeasured = profileViewBackend ? await viewEvaluate(`globalThis[${JSON.stringify(token)}].backendRenders.checkpoint()`) : null;
      const viewMeasured = profilePseudoQueries ? await viewEvaluate(`(()=>{const s=globalThis[${JSON.stringify(token)}];return{at:s.probe.mark(),replies:s.probe.state(),styles:s.styles?.state()??null}})()`) : null;
      if (sampling) await stopProfiles(false);
      await phase('archive-operation-markers');
      await checkpoint('operation-markers', { before, queryBefore, queryMeasured, renderBefore, renderMeasured,
        queueBefore, queueMeasured, viewRenderBefore, viewRenderMeasured, backendBefore, backendMeasured,
        pseudoBeforeRecord, viewMeasured, listenerBefore, listenerMeasured });
      await phase('render-fence'); const afterFence = await fence();
      await phase('snapshot'); const snapshot = await tracked('windowSnapshot');
      await phase('component-rows');
      const componentRows = arm.component ? await tracked('windowComponentRows') : null;
      await phase('verify-business');
      const check = checkComponentSample(snapshot, trace, arm, model, replay, step.id, componentRows);
      const nativeIdentity = arm.component ? await readGlassEaselIdentity(mini, engine, snapshot.rows.map(row => row.dataset), {
        onStage: name => phase('identity-' + name), onRead: (name, value) => checkpoint('identity-' + name, value),
      }) : null;
      if (nativeIdentity) check.nativeIdentity = { hosts: nativeIdentity.hosts, uniqueNativeIds: nativeIdentity.uniqueNativeIds };
      await phase('inspector-state');
      const after = await state();
      await phase('read-view-listener-events');
      const viewListeners = viewListenerSource ? await listenerCall('checkpoint') : null;
      if (viewListeners) {
        viewListeners.events = await listenerCall('takeEvents'); viewListeners.before = listenerBefore; viewListeners.measured = listenerMeasured;
        await checkpoint('view-listener-events', viewListeners);
        assert.equal(viewListeners.state.owned, true); assert.equal(viewListeners.state.failures, 0);
      }
      await phase('read-queue-events');
      const queueTiming = profileMessageQueue ? await evaluate(`(()=>{const q=globalThis[${JSON.stringify(token)}].queueTiming;
        return{after:q.checkpoint(),events:q.takeEvents()}})()`) : null;
      if (queueTiming) { queueTiming.before=queueBefore; queueTiming.measured=queueMeasured;
        await checkpoint('queue-events', queueTiming);
        assert.equal(queueTiming.after.state.owned, true); assert.equal(queueTiming.after.state.errors, 0); }
      await phase('read-view-render-events');
      const viewRenders = profileMessageQueue ? await viewEvaluate(`(()=>{const q=globalThis[${JSON.stringify(token)}].renders;
        return{after:q.checkpoint(),events:q.takeEvents()}})()`) : null;
      if (viewRenders) { viewRenders.before=viewRenderBefore; viewRenders.measured=viewRenderMeasured;
        await checkpoint('view-render-events', viewRenders);
        assert.equal(viewRenders.after.state.owned, true); assert.equal(viewRenders.after.state.errors, 0); }
      await phase('read-backend-render-events');
      const backendRenders = profileViewBackend ? await viewEvaluate(`(()=>{const q=globalThis[${JSON.stringify(token)}].backendRenders;
        return{after:q.checkpoint(),events:q.takeEvents()}})()`) : null;
      if (backendRenders) { backendRenders.before=backendBefore; backendRenders.measured=backendMeasured;
        await checkpoint('backend-render-events', backendRenders);
        assert.equal(backendRenders.after.state.owned,true); assert.equal(backendRenders.after.state.errors,0); }
      await phase('read-render-request-events');
      const renderRequests = profileRenderRequests ? await evaluate(`(()=>{const r=globalThis[${JSON.stringify(token)}].renders;
        return{after:r.checkpoint(),events:r.takeEvents()}})()`) : null;
      if (renderRequests) { renderRequests.before = renderBefore; renderRequests.measured = renderMeasured;
        await checkpoint('render-request-events', renderRequests);
        assert.equal(renderRequests.after.state.pending, 0); assert.equal(renderRequests.after.state.errors, 0); }
      await phase('read-pseudo-query-events');
      const pseudoQueries = profilePseudoQueries ? await evaluate(`(()=>{const q=globalThis[${JSON.stringify(token)}].queries;
        return{at:q.mark(),state:q.state(),events:q.takeEvents()}})()`) : null;
      if (pseudoQueries) {
        pseudoQueries.beforeMark = queryBefore; pseudoQueries.measured = queryMeasured;
        await checkpoint('pseudo-query-events', pseudoQueries);
        assert.equal(pseudoQueries.state.owned, true); assert.equal(pseudoQueries.state.pending, 0); assert.equal(pseudoQueries.state.errors, 0);
      }
      await phase('read-pseudo-reply-events');
      const pseudoReplies = profilePseudoReplies ? await viewEvaluate(`(()=>{const s=globalThis[${JSON.stringify(token)}],p=s.probe;
        return{at:p.mark(),after:p.state(),events:p.takeEvents(),styleAfter:s.styles?.state()??null}})()`) : null;
      if (pseudoReplies) {
        pseudoReplies.before = pseudoBefore;
        if (profileRenderRequests) pseudoReplies.timing = { before: pseudoBeforeRecord.at, measured: viewMeasured.at, after: pseudoReplies.at };
        delete pseudoReplies.at;
        if (viewMeasured) pseudoReplies.measured = viewMeasured.replies;
        if (profileNativeStyles) pseudoReplies.nativeStyles = { before: pseudoBeforeRecord.styles, measured: viewMeasured.styles, after: pseudoReplies.styleAfter };
        delete pseudoReplies.styleAfter;
        await checkpoint('pseudo-reply-events', pseudoReplies);
        assert.equal(pseudoReplies.after.owned, true); assert.equal(pseudoReplies.after.pending, 0); assert.equal(pseudoReplies.after.errors, 0);
      }
      await phase('read-child-messages');
      const messages = verifyMessages ? await evaluate(`globalThis[${JSON.stringify(token)}].witness.takeEvents()`) : null;
      if (messages) await checkpoint('child-messages', messages);
      await phase('read-attribute-events');
      const attributeEvents = profileAttributes ? await evaluate(`globalThis[${JSON.stringify(token)}].attributes.takeEvents()`) : null;
      if (attributeEvents) await checkpoint('attribute-events', attributeEvents);
      if (profileAttributes) {
        assert.equal(after.attributeProbe.owned, true); assert.equal(after.attributeProbe.failures, 0);
        assert.equal(attributeEvents.filter(event=>['attributeModified','attributeRemoved'].includes(event.type)).length,
          after.attributeProbe.emissions.attributes - before.attributeProbe.emissions.attributes);
      }
      if (verifyMessages) {
        assert.equal(after.messageWitness.owned, true); assert.equal(after.messageWitness.errors, 0);
        assert.equal(after.messageWitness.pending, 0); assert(messages.every(event => event.matches));
      }
      for (const key of ['observation', 'dom', 'exparser', 'shared', 'mode', 'owned']) assert.equal(after[key], result.before[key]);
      assert.equal(after.observers, after.roots); assert.equal(after.observation, true);
      const file = `check-${n}-${step.id}.json`;
      await phase('archive-check');
      await writeFile(path.join(run.results, file), JSON.stringify({ trace, snapshot, componentRows, nativeIdentity, before, after, afterFence, messages, attributeEvents, pseudoReplies, pseudoQueries, renderRequests, queueTiming, viewRenders, backendRenders, viewListeners }) + '\n', { flag: 'wx' });
      result.checks.push({ ...result.pending, ...check, callbackMs: trace.callbackMs, file }); delete result.pending;
      await save(); console.log(JSON.stringify(result.checks.at(-1)));
      if (listenerBindingSource && n === 100 && step.id === 'install') {
        await phase('finish-sdk-listener-bindings');
        const response = await profilerCommand(engine.ui.id, 'Runtime.evaluate', { returnByValue: true, awaitPromise: true,
          expression: `(async()=>{const key=${JSON.stringify(bindingKey)},p=globalThis[key];
            if(!p)throw Error('Binding owner absent');const out=await p.stop();delete globalThis[key];
            return{...out,uiKeyAbsent:!Object.hasOwn(globalThis,key)}})()` });
        assert(!response.exceptionDetails, JSON.stringify(response.exceptionDetails));
        const bound = result.listenerBindings = response.result.value; await save();
        assert.deepEqual(bound.errors, []); assert.equal(bound.uiKeyAbsent, true); assert.equal(bound.sourceMatched, true);
        assert.equal(bound.events.length, 6); assert.equal(new Set(bound.events.map(e => e.callbackIndex)).size, 6);
        assert(bound.breakpoints.every(b => b.removed));
        assert.equal(bound.cleanup.debuggerRestoredDisabled, true); assert.equal(bound.cleanup.subscriptionDisposed, true);
        assert.equal(bound.cleanup.page.keyAbsent, true); assert(bound.cleanup.page.seen.every(Boolean));
        result.listenerSlotBindings = bound.events.map(e =>
          bindInspectorListenerEvent(viewListeners.events, e, listenerGroup, viewListeners.timeOrigin));
        assert.equal(new Set(result.listenerSlotBindings.map(b => b.slot)).size, 6);
        if (pc13RoutingSource) {
          for (const binding of result.listenerSlotBindings) {
            assert.equal(binding.wrapperVisible, true);
            const verified = routingAudit.bindings.find(b => b.callbackIndex === binding.callbackIndex); assert(verified);
            assert.deepEqual(binding.sdk.guards, verified.sdk.guards);
            assert.deepEqual(binding.sdk.tableKeys, verified.sdk.tableKeys); assert.equal(binding.sdk.tableMatch, verified.sdk.tableMatch);
            if (binding.callbackIndex === 3) assert.deepEqual(binding.sdk.ibEnabled, { own: true, data: true, type: 'boolean' });
          }
          const forward = result.listenerSlotBindings.find(b => b.callbackIndex === 2);
          assert.equal(forward.sdk.guards.APPSERVICE_PUBLISH, 'PC13');
          result.pc13RoutingActivated = await listenerCall('routePC13', [forward.slot]);
          assert.equal(result.pc13RoutingActivated.owned, true); assert.equal(result.pc13RoutingActivated.routeSlot, forward.slot);
          assert.equal(result.pc13RoutingActivated.skipped, 0);
        }
        await save();
      }
    }
  }
  await phase('verify-before-restore');
  assert.equal(result.checks.length, 42); assert.equal(result.jobs.length, 42 * (arm.component ? 3 : 2)); assert.equal(unsettled, false);
  assert.deepEqual(result.exceptions, []); assert.deepEqual(await pids(), result.pidsBefore);
  await verifyHashes(root, result.inputs); await verifyHashes(result.project.project, result.project.projectHashes);
  await verifyHashes(run.results, result.jobArtifacts);
  await verifyHashes(run.results, result.profileArtifacts);
  if (profileInstall) {
    assert.equal(result.profiles.length, 2); assert(result.profiles.every(profile => profile.state === 'complete'));
    assert.equal(Object.keys(result.profileArtifacts).length, 6);
  }
  result.beforeRestore = await state();
  await phase('restore-owned-diagnostic');
  if (profileRenderRequests) {
    result.renderRequestRestored = await evaluate(`globalThis[${JSON.stringify(token)}].renders.restore()`);
    assert.equal(result.renderRequestRestored.restored, true);
  }
  if (profileMessageQueue) {
    result.queueTimingRestored = await evaluate(`globalThis[${JSON.stringify(token)}].queueTiming.restore()`);
    result.viewRenderRestored = await viewEvaluate(`globalThis[${JSON.stringify(token)}].renders.restore()`);
    assert.equal(result.queueTimingRestored.restored, true); assert.equal(result.viewRenderRestored.restored, true);
  }
  if (profileViewBackend) {
    result.backendRenderRestored = await viewEvaluate(`globalThis[${JSON.stringify(token)}].backendRenders.restore()`);
    assert.equal(result.backendRenderRestored.restored, true);
  }
  if (profilePseudoQueries) {
    result.pseudoQueryRestored = await evaluate(`globalThis[${JSON.stringify(token)}].queries.restore()`);
    assert.equal(result.pseudoQueryRestored.restored, true);
  }
  if (profilePseudoReplies) {
    if (profileNativeStyles) {
      result.nativeStyleRestored = await viewEvaluate(`globalThis[${JSON.stringify(token)}].styles.restore()`);
      assert.equal(result.nativeStyleRestored.restored, true);
    }
    result.pseudoReplyRestored = await viewEvaluate(`(()=>{const key=${JSON.stringify(token)},p=globalThis[key].probe,
      out=p.restore();delete globalThis[key];return out})()`);
    assert.equal(result.pseudoReplyRestored.restored, true);
  }
  result.restored = await evaluate(`(async()=>{const key=${JSON.stringify(token)},s=globalThis[key],t=s.tree,v=s.viewer,a=__inspectee__._inspectee.adapters;
    if(v.observeTree!==s.observeWrapper||v.getChildren!==s.childrenWrapper||!t._enableObservation||!a.DOM.enabled||
      a.DOM.tree!==t||a.Exparser.tree!==t||a.Exparser.enabled!==s.fresh.exparser)throw Error('Ownership changed');
    t._disconnectAllObservers();
    if(s.observeDescriptor)Object.defineProperty(v,'observeTree',s.observeDescriptor);else delete v.observeTree;
    if(s.childrenDescriptor)Object.defineProperty(v,'getChildren',s.childrenDescriptor);else delete v.getChildren;
    t.observeRoots();t.removeEventListener(s.listener);
    if(v.observeTree!==s.observe||v.getChildren!==s.children||t._listeners.includes(s.listener))throw Error('Restoration failed');
    const messageWitness=s.witness?.restore()??null;
    const attributeProbe=s.attributes?.restore()??null;
    if(!s.fresh.dom)await a.DOM.disable();
    if(t._enableObservation!==s.fresh.observation)t[s.fresh.observation?'enableObservation':'disableObservation']();
    const out={restored:true,observation:t._enableObservation,dom:a.DOM.enabled,exparser:a.Exparser.enabled,
      observers:t._rootObservers.length,roots:t.roots.length,counts:s.counts,messageWitness,attributeProbe};
    if(out.observation!==s.fresh.observation||out.dom!==s.fresh.dom||out.exparser!==s.fresh.exparser||
      out.observers!==(out.observation?out.roots:0))throw Error('Original adapter flags not restored');
    delete globalThis[key];return out;})()`);
  for (const key of ['observation', 'dom', 'exparser']) assert.equal(result.restored[key], result.fresh[key]);
  if (viewListenerSource) {
    result.viewListenerTail = await listenerCall('takeEvents'); await save();
    result.viewListenerRestored = await listenerCall('restore'); assert.equal(result.viewListenerRestored.restored, true);
    await profilerCommand(engine.view.id, 'Runtime.releaseObjectGroup', { objectGroup: listenerGroup });
    result.viewListenerHandlesReleased = true;
    let disabledError;
    try { await profilerCommand(engine.view.id, 'Debugger.getScriptSource', { scriptId: listenerPreload.scriptId }); }
    catch (error) { disabledError = error.message; }
    assert.match(disabledError ?? '', /Debugger agent is not enabled/); result.viewListenerFinalDebuggerDisabled = true;
  }
  result.pidsAfter = await pids(); assert.deepEqual(result.pidsAfter, result.pidsBefore);
  result.artifacts = await hashFiles(run.results, result.checks.map(check => check.file));
  await verifyHashes(root, result.inputs);
  result.state = 'complete'; completeRun(run);
} catch (error) {
  try { await stopProfiles(true); } catch (profileError) { result.profileCollectionError = profileError.stack; }
  result.state = 'failed'; result.error = error.stack;
  result.deferredCleanup = { token, unsettled, engine, reason: 'Preserve failed target and owned wrappers; no restore, navigation or restart after uncertain work.' };
  failRun(run, error); throw error;
} finally {
  mini?.disconnect(); await save(); console.log(JSON.stringify({ directory: run.results, state: result.state, checks: result.checks.length, error: result.error }));
}
