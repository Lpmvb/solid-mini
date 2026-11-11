import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { bounded, navigate } from './wechat-appservice.mjs';
import { callLongRunningTracked } from './wechat-long-call.mjs';
import { componentArms, componentFixture, componentSteps, checkComponentSample } from './shared/wechat-component.mjs';
import { applyWindowOperation } from './shared/wechat-window.mjs';
import { readWeChatComponentEngine } from './shared/wechat-component-engine.mjs';
import { readGlassEaselIdentity } from './shared/glass-easel-identity.mjs';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), source = process.argv[2], observerSource = process.argv[3];
assert(source && observerSource);
const baseline = JSON.parse(await readFile(source)), observer = JSON.parse(await readFile(observerSource));
assert.equal(baseline.state, 'passed'); assert.equal(observer.state, 'complete');
const evidence = baseline.projectEvidence, port = 9526;
const names = ['flat-local', 'native-value-component', 'vue-split-component', 'public-component'];
const run = runPaths(root, 'glass-easel-observation-control'); await reserveRun(run);
const result = { formatVersion: 2, state: 'running', source, observerSource, port, samples: [], checks: [], engines: [],
  recoveries: [], exceptions: [], cleanup: [], jobs: [], jobArtifacts: {},
  scope: 'Diagnostic control, not normal benchmark: same sealed project, four arms, two counterbalanced rounds of observation enabled/disabled, each with the original 100/1000/5000 nine-step history. Both conditions fully prime the inspector document outside timing immediately before the 5000-row install. Only the shared logical inspector tree observation is toggled through its existing methods; adapter flags, SDK, business operations, timeouts and native identity gates remain unchanged. No additional CPU/heap profiling, GC, debug-index deletion or console clearing. The preceding attempt found an already active profiler and refused to change its interval; its ownership/state is not controlled here, so these timings are diagnostic only. Each page job journals its ID/stage and archives its result before release. Successful legs restore the prior observation flag without an extra document reset; this is not proof of drained async queues. Failures preserve the target and defer all restoration. Initial process liveness is checked through an independent relay before target access. Index contents evolve with the business tree and are not a restorable snapshot.' };
let mini, relay, active;
const save = () => writeFile(path.join(run.results, 'probe.json'), JSON.stringify(result, null, 2) + '\n');
const checkpoint = async phase => { result.phase = phase; await save(); };
const substage = async phase => { result.pending.phase = phase; delete result.pending.job; await checkpoint(phase); };
const tracked = async (method, ...args) => {
  const record = { step: { ...result.pending }, method }; result.jobs.push(record);
  active.unsettled = true;
  const value = await callLongRunningTracked(mini, method, 300000, {
    async onStage(event) { record.status = event; result.pending.job = event; await save(); },
    async onResult(value, event) {
      const file = `job-${event.id}.json`;
      await writeFile(path.join(run.results, file), JSON.stringify({ status: event, value }) + '\n', { flag: 'wx' });
      record.file = file; Object.assign(result.jobArtifacts, await hashFiles(run.results, [file])); await save();
    },
  }, ...args);
  active.unsettled = false; return value;
};
const processId = id => bounded(relay.evaluate(async id =>
  top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', 'IWebviewManagerServiceMain', 'getProcessId', id), id),
`Observation process ${id}`);
const command = async (method, params = {}) => JSON.parse(await bounded(relay.evaluate(async (id, method, params) =>
  JSON.stringify(await top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', 'IWebviewManagerServiceMain',
    'sendDebuggerCommand', id, method, params)), active.engine.app.id, method, params), `Observation CDP ${method}`, 30000));
const evaluate = async (expression, awaitPromise = false) => {
  const r = await command('Runtime.evaluate', { expression, awaitPromise, returnByValue: true, contextId: active.engine.context.id });
  assert(!r.exceptionDetails, JSON.stringify(r.exceptionDetails)); return r.result.value;
};
const treeState = () => evaluate(`(()=>{const a=__inspectee__._inspectee.adapters,t=a.DOM.tree;
  return{observation:t._enableObservation,dom:a.DOM.enabled,exparser:a.Exparser.enabled,
    shared:t===a.Exparser.tree,mode:t.getMode(),observers:t._rootObservers.length,roots:t.roots.length,
    sent:t.sentNodeIdSet.size,children:t.sentChildNodeIdSet.size};})()`);
const assertState = state => {
  assert.equal(state.observation, active.enabled);
  assert.equal(state.dom, active.before.dom); assert.equal(state.exparser, active.before.exparser);
  assert.equal(state.shared, true); assert.equal(state.mode, active.before.mode);
  assert.equal(state.observers, active.enabled ? state.roots : 0);
};
const primeDocument = async () => {
  await evaluate(`(()=>{if(globalThis.__glassObservationPrime)throw Error('Prime already exists');
    const a=__glassEaselAdapter__,p=a.getAppServiceEngine().getCurrentPages().slice(-1)[0],
      b=a.getEnv().pages.get(p.__wxWebviewId__).renderBackend,t=__inspectee__._inspectee.adapters.DOM.tree,
      s=globalThis.__glassObservationPrime={started:Date.now(),state:'running',render:'running'};
    t.getDocument({depth:-1}).then(()=>{s.state='complete';s.ended=Date.now();s.sent=t.sentNodeIdSet.size;
      s.children=t.sentChildNodeIdSet.size;s.observation=t._enableObservation},error=>{s.state='failed';s.error=String(error)});
    setTimeout(()=>b.channel.render(()=>{s.render='complete';s.renderEnded=Date.now()}),0);return true;})()`);
  // The callback acknowledges this render, not every inspector/UI queue.
  // Never await pseudo-style reads inside the target's own automator RPC.
  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    const value = await evaluate(`({...globalThis.__glassObservationPrime})`);
    assert.notEqual(value.state, 'failed', value.error);
    if (value.state === 'complete' && value.render === 'complete') {
      await evaluate(`delete globalThis.__glassObservationPrime`); return value;
    }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('Inspector document/read-render acknowledgements missing; retain diagnostic state');
};
const restore = async () => {
  if (!active) return;
  await checkpoint('restore-process-check');
  assert.equal(active.unsettled, false, 'Do not restore with an unsettled diagnostic job');
  assert.equal(await processId(active.engine.app.id), active.pid, 'Do not restore into an exited/replaced process');
  const before = active.before;
  await checkpoint('restore-observation');
  await evaluate(`(()=>{const t=__inspectee__._inspectee.adapters.DOM.tree;
    t.${before.observation ? 'enableObservation' : 'disableObservation'}();return true;})()`);
  await checkpoint('restore-confirmation'); const after = await treeState();
  for (const key of ['observation', 'dom', 'exparser', 'shared', 'mode']) assert.equal(after[key], before[key]);
  assert.equal(after.observers, before.observation ? after.roots : 0);
  await checkpoint('restore-probe-cleanup');
  await mini.evaluate(() => getCurrentPages().slice(-1)[0].__glassObservationCleanup?.());
  result.cleanup.push({ round: active.round, arm: active.name, enabled: active.enabled, before, after,
    restored: true, scope: 'Observation flags acknowledged; asynchronous inspector/UI queues are not proven drained.' });
  active = undefined; delete result.active; await save();
};
try {
  result.phase = 'archiving-inputs';
  const files = [source, observerSource, 'benchmarks/probe-glass-easel-observation-control.mjs',
    'benchmarks/wechat-appservice.mjs', 'benchmarks/wechat-long-call.mjs', 'benchmarks/shared/wechat-component.mjs',
    'benchmarks/shared/wechat-window.mjs', 'benchmarks/shared/wechat-component-engine.mjs',
    'benchmarks/shared/glass-easel-identity.mjs', 'benchmarks/shared/evidence.mjs'];
  result.inputs = await hashFiles(root, files); await mkdir(path.join(run.results, 'sources'));
  for (const file of files.filter(f => f.endsWith('.mjs'))) {
    const dest = path.join(run.results, 'sources', file); await mkdir(path.dirname(dest), { recursive: true });
    await writeFile(dest, await readFile(file), { flag: 'wx' });
  }
  await checkpoint('preflight');
  relay = await bounded(automator.connect({ wsEndpoint: 'ws://127.0.0.1:9518' }), 'Connect independent observation relay');
  result.preflightPid = await processId(observer.engine.app.id); await save();
  assert(result.preflightPid > 0, 'Original AppService exited; preserve it and use a separately sealed diagnostic target');
  await checkpoint('input-verification');
  await verifyHashes(root, evidence.buildInputs); await verifyHashes(evidence.project, evidence.projectHashes);
  await checkpoint('connecting');
  mini = await bounded(automator.connect({ wsEndpoint: `ws://127.0.0.1:${port}` }), 'Connect observation control');
  mini.on('exception', e => result.exceptions.push(String(e)));
  mini.on('benchmark:rpc-recovery', e => result.recoveries.push(e));
  for (let round = 0; round < 2; round++) for (let index = 0; index < names.length; index++) {
    const name = names[(index + round) % names.length], arm = componentArms.find(a => a.name === name);
    for (const enabled of round === 0 ? [true, false] : [false, true]) {
      await checkpoint('navigation');
      await navigate(mini, `/pages/${name}/index`);
      await checkpoint('engine-check');
      const engine = await readWeChatComponentEngine(mini, evidence.project, evidence.buildId);
      assert.equal(engine.app.id, observer.engine.app.id); assert.equal(engine.context.id, observer.engine.context.id);
      assert.equal(engine.logical.framework, 'glass-easel'); assert.equal(engine.nativeView.framework, 'glass-easel');
      result.engines.push({ round, arm: name, enabled, engine });
      active = { engine, round, name, enabled, unsettled: false, pid: await processId(engine.app.id) };
      await checkpoint('observation-baseline');
      assert(active.pid > 0); active.before = await treeState();
      assert.equal(active.before.shared, true); assert.equal(active.before.dom, true);
      result.active = { engine, round, name, enabled, pid: active.pid, before: active.before,
        observationChange: 'requested' };
      await checkpoint('changing-observation');
      await evaluate(`(()=>{const t=__inspectee__._inspectee.adapters.DOM.tree;
        t.${enabled ? 'enableObservation' : 'disableObservation'}();return true;})()`);
      assertState(await treeState());
      await checkpoint('installing-probe');
      await mini.evaluate(() => {
        const page = getCurrentPages().slice(-1)[0];
        page.__glassObservationMeasure = async (...args) => {
          await page.windowSettle();
          const heartbeat = [], started = Date.now(), timer = setInterval(() => heartbeat.push(Date.now()), 10);
          try { return { trace: await page.windowMeasure(...args), started, ended: Date.now(), heartbeat }; }
          finally { clearInterval(timer); }
        };
        page.__glassObservationCleanup = () => {
          delete page.__glassObservationMeasure; delete page.__glassObservationCleanup;
        };
      });
      for (const n of [100, 1000, 5000]) {
        const state = { rows: componentFixture(n), start: 0, visible: true }, replay = {};
        for (const step of [{ id: 'install', operation: state.rows, install: true }, ...componentSteps(n)]) {
          if (!step.install) applyWindowOperation(state, step.operation);
          result.pending = { round, arm: name, enabled, n, id: step.id, phase: 'preparing' }; await save();
          let prime, sample;
          const profiled = n === 5000 && step.install;
          if (profiled) {
            // Identical document registration removes inspector expansion as a hidden variable.
            await substage('prime-document'); prime = await primeDocument();
            assert.equal(prime.observation, enabled); assert(prime.sent > 1000 && prime.children > 1000);
            assertState(await treeState());
            await substage('operation'); sample = await tracked('__glassObservationMeasure', step.operation, true);
          }
          if (profiled) assert(sample?.trace, 'Never resubmit a profiled business operation');
          if (!profiled) await substage('operation');
          const trace = profiled ? sample.trace : await tracked('windowMeasure', step.operation, !!step.install);
          await substage('snapshot'); const snapshot = await tracked('windowSnapshot');
          await substage('component-model'); const model = arm.component ? await tracked('windowComponentRows') : null;
          await substage('check');
          const check = checkComponentSample(snapshot, trace, arm, state, replay, step.id, model);
          await substage('identity');
          const identity = arm.component ? await readGlassEaselIdentity(mini, engine, snapshot.rows.map(r => r.dataset)) : null;
          await substage('observation');
          const after = await treeState(); assertState(after);
          result.checks.push({ ...result.pending, ...check, nativeHosts: identity?.hosts ?? null, observation: after });
          if (profiled) {
            const file = `sample-${round}-${name}-${enabled ? 'on' : 'off'}.json`;
            await writeFile(path.join(run.results, file), JSON.stringify({ ...sample, prime, after, snapshot, model, identity }) + '\n', { flag: 'wx' });
            result.samples.push({ ...result.pending, trace, prime, after, file });
            console.log(JSON.stringify({ ...result.pending, callbackMs: trace.callbackMs,
              componentCallbackMs: trace.componentCallbackMs, prime, observation: after }));
          }
          delete result.pending; await save();
        }
      }
      await restore();
    }
  }
  await checkpoint('final-verification');
  assert.equal(result.samples.length, 16); assert.equal(result.checks.length, 432);
  assert.equal(result.cleanup.length, 16); assert.deepEqual(result.exceptions, []);
  await verifyHashes(root, result.inputs); await verifyHashes(root, evidence.buildInputs);
  await verifyHashes(evidence.project, evidence.projectHashes);
  result.artifacts = await hashFiles(run.results, result.samples.map(s => s.file));
  await verifyHashes(run.results, result.jobArtifacts);
  result.state = 'complete'; await save(); completeRun(run);
  console.log(JSON.stringify({ directory: run.results, state: result.state, samples: result.samples.length, checks: result.checks.length }));
} catch (error) {
  result.state = 'failed'; result.error = error.stack;
  result.failure = error.benchmarkLongCall ?? { phase: result.phase ?? 'setup' };
  if (active) result.deferredCleanup = { app: active.engine.app.id, pid: active.pid,
    before: active.before, unsettled: active.unsettled,
    reason: 'Failure leaves asynchronous work uncertain; preserve target and inspect independently before any restoration.' };
  await save(); failRun(run, error); throw error;
} finally { mini?.disconnect(); relay?.disconnect(); }
