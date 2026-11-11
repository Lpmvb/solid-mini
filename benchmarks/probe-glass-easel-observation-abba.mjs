import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { buildColumnComponentProject } from './build-wechat-column-component.mjs';
import { bounded, navigate } from './wechat-appservice.mjs';
import { callLongRunningTracked } from './wechat-long-call.mjs';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';
import { prepareWeChatProject, verifyWeChatBuild } from './shared/wechat-evidence.mjs';
import { openWeChatProject, runWeChatCli } from './shared/wechat-launch.mjs';
import { requireWeChatCliSuccess, waitForAbsentWeChatTargets } from './shared/wechat-cli-control.mjs';
import { readWeChatComponentEngine } from './shared/wechat-component-engine.mjs';
import { componentArms, componentFixture, componentSteps, checkComponentSample } from './shared/wechat-component.mjs';
import { applyWindowOperation } from './shared/wechat-window.mjs';

const root = process.cwd(), firstPort = Number(process.argv[2]);
const releaseCompletedPair = process.argv.includes('--release-completed-pair');
assert(Number.isInteger(firstPort) && firstPort > 0 && firstPort < 65532, 'Pass four consecutive free ports');
assert.equal(Number(process.env.WECHAT_COLUMN_COMPONENT_SETTLE_MS ?? 45000), 45000, 'Keep the original callback budget');
const run = runPaths(root, 'glass-easel-observation-abba'); await reserveRun(run);
const arm = componentArms.find(a => a.name === 'flat-local');
const requested = { componentFramework: 'glass-easel', glassEaselWebview: true,
  lazyCodeLoading: 'requiredComponents', pageGlassEaselWebview: true };
const result = { state: 'running', firstPort, requested, legs: [], jobs: [], jobArtifacts: {}, checks: [],
  releaseCompletedPair,
  recoveries: [], exceptions: [], fences: [],
  scope: 'Diagnostic flat-local ON/OFF, OFF/ON with four distinct sealed projects/processes. Original 100/1000/5000 nine-step history, business patches and callback budgets. Prime the empty inspector document once per leg, never a populated tree. Count existing tree events without retaining payloads or replacing SDK functions. A fence witnesses two actual backend render callbacks and 200 ms without emitted tree messages; it is not proof of globally drained inspector/UI queues. No CPU/heap profiling, GC, console clearing or SDK patch. Host results archived before job release. Successful legs restore only their original observation flag and remove their own listener; failure preserves the target, jobs and restoration baseline. Timings are diagnostic, not a normal benchmark or a device result.' };
let mini, relay, active;
const save = () => writeFile(path.join(run.results, 'probe.json'), JSON.stringify(result, null, 2) + '\n');
const phase = async name => { result.phase = name; await save(); };
const service = async (name, method, ...args) => JSON.parse(await bounded(relay.evaluate(async (name, method, args) =>
  JSON.stringify(await top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', name, method, ...args)),
name, method, args), `Independent ${method}`));
const pid = id => service('IWebviewManagerServiceMain', 'getProcessId', id);
const retained = async () => {
  const rows = [];
  for (const id of [875, 948, 874]) rows.push({ id, pid: await pid(id) });
  return rows;
};
const evaluate = async expression => {
  const r = await service('IWebviewManagerServiceMain', 'sendDebuggerCommand', active.engine.app.id,
    'Runtime.evaluate', { expression, returnByValue: true, contextId: active.engine.context.id });
  assert(!r.exceptionDetails, JSON.stringify(r.exceptionDetails)); return r.result.value;
};
const state = () => evaluate(`(()=>{const a=__inspectee__._inspectee.adapters,t=a.DOM.tree,s=globalThis.__glassAbba;
  return{observation:t._enableObservation,dom:a.DOM.enabled,exparser:a.Exparser.enabled,
    shared:t===a.Exparser.tree,mode:t.getMode(),observers:t._rootObservers.length,roots:t.roots.length,
    sent:t.sentNodeIdSet.size,children:t.sentChildNodeIdSet.size,listeners:t._listeners.length,
    ownListener:!!s&&t._listeners.includes(s.listener),events:s?.events??0,lastEvent:s?.lastEvent??null};})()`);
const assertObservation = s => {
  assert.equal(s.observation, active.enabled); assert.equal(s.shared, true);
  for (const key of ['dom', 'exparser', 'mode']) assert.equal(s[key], active.before[key]);
  assert.equal(s.observers, active.enabled ? s.roots : 0); assert.equal(s.ownListener, true);
};
const fence = async label => {
  await phase(`fence:${label}`); const id = randomUUID();
  await evaluate(`(()=>{const s=__glassAbba;if(s.fence)throw Error('Owned fence still exists');
    const a=__glassEaselAdapter__,p=a.getAppServiceEngine().getCurrentPages().slice(-1)[0],
      b=a.getEnv().pages.get(p.__wxWebviewId__).renderBackend,
      f=s.fence={id:${JSON.stringify(id)},started:Date.now(),callbacks:[]};
    setTimeout(()=>b.channel.render(()=>{f.callbacks.push(Date.now());
      setTimeout(()=>b.channel.render(()=>f.callbacks.push(Date.now())),0)}),0);return true;})()`);
  const deadline = Date.now() + 30000;
  let previousEvents, stableReads = 0;
  while (Date.now() < deadline) {
    const value = await evaluate(`(()=>{const s=__glassAbba;return{...s.fence,now:Date.now(),events:s.events,
      lastEvent:s.lastEvent,prime:s.prime?{...s.prime}:null};})()`);
    assert.equal(value.id, id); assert.notEqual(value.prime?.state, 'failed', value.prime?.error);
    stableReads = value.events === previousEvents ? stableReads + 1 : 0; previousEvents = value.events;
    if (value.callbacks.length === 2 && (!value.prime || value.prime.state === 'complete') && stableReads >= 1 &&
      value.now - Math.max(value.lastEvent, value.callbacks[1]) >= 200) {
      await evaluate(`delete __glassAbba.fence`);
      const record = { leg: active.index, label, ...value }; result.fences.push(record); await save(); return record;
    }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw Error(`Render/message fence ${label} did not reach its explicit acknowledgement/quiet conditions`);
};
const tracked = async (method, ...args) => {
  const record = { leg: active.index, step: { ...result.pending }, method }; result.jobs.push(record); active.unsettled = true;
  const value = await callLongRunningTracked(mini, method, 300000, {
    async onStage(status) { record.status = status; result.pending.job = status; await save(); },
    async onResult(value, status) {
      record.file = `job-${status.id}.json`;
      await writeFile(path.join(run.results, record.file), JSON.stringify({ status, value }) + '\n', { flag: 'wx' });
      Object.assign(result.jobArtifacts, await hashFiles(run.results, [record.file])); await save();
    },
  }, ...args);
  active.unsettled = false; return value;
};
const freePort = port => new Promise((resolve, reject) => {
  const server = net.createServer(); server.once('error', reject);
  server.listen({ host: '127.0.0.1', port, exclusive: true }, () => server.close(resolve));
});
try {
  const files = ['benchmarks/probe-glass-easel-observation-abba.mjs', 'benchmarks/build-wechat-column-component.mjs',
    'benchmarks/wechat-long-call.mjs', 'benchmarks/wechat-appservice.mjs', 'benchmarks/shared/wechat-component.mjs',
    'benchmarks/shared/wechat-window.mjs', 'benchmarks/shared/wechat-column-layout.mjs', 'benchmarks/shared/wechat-component-engine.mjs',
    'benchmarks/shared/wechat-launch.mjs', 'benchmarks/shared/wechat-cli-control.mjs',
    'benchmarks/shared/wechat-evidence.mjs', 'benchmarks/shared/evidence.mjs'];
  result.inputs = await hashFiles(root, files);
  for (const file of files) {
    const dest = path.join(run.results, 'sources', file); await mkdir(path.dirname(dest), { recursive: true });
    await writeFile(dest, await readFile(file), { flag: 'wx' });
  }
  for (let i = 0; i < 4; i++) await freePort(firstPort + i);
  relay = await bounded(automator.connect({ wsEndpoint: 'ws://127.0.0.1:9518' }), 'Connect independent ABBA relay');
  result.retainedBefore = await retained(); await save();
  for (const [index, enabled] of [true, false, false, true].entries()) {
    const leg = { index, enabled, port: firstPort + index, state: 'running' }; result.legs.push(leg);
    await phase('build');
    const legRun = { generated: path.join(run.generated, `leg-${index}`), results: path.join(run.results, `leg-${index}`) };
    await mkdir(legRun.results);
    leg.project = await prepareWeChatProject(root, legRun, project => buildColumnComponentProject(project, requested));
    await phase('launch');
    // Capture CLI output rather than the SDK launcher's discarded stderr.
    leg.cli = { state: 'running' }; await save();
    leg.cli.output = await runWeChatCli(['auto', '--project', leg.project.project,
      '--auto-port', String(leg.port), '--trust-project'], 'ABBA CLI auto');
    requireWeChatCliSuccess(leg.cli.output);
    leg.cli.state = 'complete'; await save();
    mini = await openWeChatProject({ project: leg.project.project, port: leg.port, open: false,
      timeout: 120000, probeTimeout: 15000, buildId: leg.project.buildId });
    leg.launch = { method: 'cli-open-connect-wait', port: leg.port };
    mini.on('exception', e => result.exceptions.push({ leg: index, error: String(e) }));
    mini.on('benchmark:rpc-recovery', e => result.recoveries.push({ leg: index, ...e }));
    await verifyWeChatBuild(mini, leg.project.buildId, bounded);
    await navigate(mini, '/pages/flat-local/index'); await phase('engine-check');
    leg.engine = await readWeChatComponentEngine(mini, leg.project.project, leg.project.buildId);
    assert.equal(leg.engine.logical.framework, 'glass-easel'); assert.equal(leg.engine.nativeView.framework, 'glass-easel');
    assert.equal(leg.engine.nativeView.rows, 0);
    leg.pids = { app: await pid(leg.engine.app.id), view: await pid(leg.engine.view.id), ui: await pid(leg.engine.ui.id) };
    assert(Object.values(leg.pids).every(p => p > 0));
    assert(!result.legs.slice(0, -1).some(l => l.pids.app === leg.pids.app), 'Independent AppService process per leg');
    active = { ...leg, unsettled: false }; active.before = await state(); leg.before = active.before;
    assert.equal(leg.before.shared, true); assert.equal(leg.before.dom, true);
    await phase('install-owned-listener');
    const code = await evaluate(`(()=>{if(globalThis.__glassAbba)throw Error('Diagnostic already exists');
      const t=__inspectee__._inspectee.adapters.DOM.tree,
        s=globalThis.__glassAbba={phase:'empty-prime',events:0,lastEvent:Date.now(),buckets:{}};
      s.listener=name=>{const now=Date.now();s.events++;s.lastEvent=now;
        const key=s.phase+'/'+name,b=s.buckets[key]??={count:0,first:now,last:now};b.count++;b.last=now};
      t.addEventListener(s.listener);return{emit:String(t.emitCDPMessage),observe:String(t.observeRoots),
        node:String(t._getCDPNode),enable:String(t.enableObservation),disable:String(t.disableObservation)};})()`);
    leg.functionHashes = Object.fromEntries(Object.entries(code).map(([key, value]) => [key, createHash('sha256').update(value).digest('hex')]));
    if (index) assert.deepEqual(leg.functionHashes, result.legs[0].functionHashes);
    await phase('change-observation');
    await evaluate(`(()=>{const t=__inspectee__._inspectee.adapters.DOM.tree;
      t.${enabled ? 'enableObservation' : 'disableObservation'}();return true;})()`);
    assertObservation(await state());
    await phase('prime-empty-document');
    await evaluate(`(()=>{const s=__glassAbba,t=__inspectee__._inspectee.adapters.DOM.tree;
      const p=s.prime={state:'running',started:Date.now()};
      t.getDocument({depth:-1}).then(()=>{p.state='complete';p.ended=Date.now();p.sent=t.sentNodeIdSet.size;
        p.children=t.sentChildNodeIdSet.size},e=>{p.state='failed';p.error=String(e)});return true;})()`);
    leg.prime = await fence('empty-prime'); leg.afterPrime = await state(); assertObservation(leg.afterPrime);
    if (index) {
      assert.equal(leg.afterPrime.sent, result.legs[0].afterPrime.sent);
      assert.equal(leg.afterPrime.children, result.legs[0].afterPrime.children);
    }
    await mini.evaluate(() => {
      const page = getCurrentPages().slice(-1)[0];
      page.__glassAbbaMeasure = async (...args) => {
        await page.windowSettle(); const heartbeat = [], started = Date.now();
        const timer = setInterval(() => heartbeat.push(Date.now()), 10);
        try { return { trace: await page.windowMeasure(...args), started, ended: Date.now(), heartbeat }; }
        finally { clearInterval(timer); }
      };
    });
    for (const n of [100, 1000, 5000]) {
      const model = { rows: componentFixture(n), start: 0, visible: true }, replay = {};
      for (const step of [{ id: 'install', operation: model.rows, install: true }, ...componentSteps(n)]) {
        if (!step.install) applyWindowOperation(model, step.operation);
        result.pending = { leg: index, enabled, n, id: step.id }; await phase('operation');
        const label = `${n}/${step.id}`;
        await evaluate(`__glassAbba.phase=${JSON.stringify(label + '/operation')}`);
        const sampled = n === 5000 && step.install;
        const measured = await tracked(sampled ? '__glassAbbaMeasure' : 'windowMeasure', step.operation, !!step.install);
        const trace = sampled ? measured.trace : measured;
        await evaluate(`__glassAbba.phase=${JSON.stringify(label + '/after-operation')}`);
        const afterOperation = await fence(label + '/after-operation');
        await phase('snapshot'); const snapshot = await tracked('windowSnapshot');
        await phase('check'); const check = checkComponentSample(snapshot, trace, arm, model, replay, step.id, null);
        await phase('observation-state'); const observation = await state(); assertObservation(observation);
        const file = `check-${index}-${n}-${step.id}.json`;
        await writeFile(path.join(run.results, file), JSON.stringify({ trace, snapshot, measured: sampled ? measured : null,
          observation, afterOperation }) + '\n', { flag: 'wx' });
        result.checks.push({ ...result.pending, ...check, file }); delete result.pending; await save();
        console.log(JSON.stringify({ leg: index, enabled, n, id: step.id, callbackMs: trace.callbackMs, rows: check.wxmlRows }));
      }
    }
    leg.finalFence = await fence('before-restore'); await phase('restore-process-check');
    assert.equal(active.unsettled, false); assert.equal(await pid(leg.engine.app.id), leg.pids.app);
    await phase('restore-observation');
    await evaluate(`(()=>{const t=__inspectee__._inspectee.adapters.DOM.tree;
      t.${leg.before.observation ? 'enableObservation' : 'disableObservation'}();return true;})()`);
    leg.afterRestore = await state();
    for (const key of ['observation', 'dom', 'exparser', 'shared', 'mode']) assert.equal(leg.afterRestore[key], leg.before[key]);
    await phase('dispose-owned-listener');
    leg.dispose = await evaluate(`(()=>{const s=__glassAbba,t=__inspectee__._inspectee.adapters.DOM.tree,
      before=[...t._listeners],index=before.indexOf(s.listener);if(index<0)throw Error('Owned listener missing');
      t.removeEventListener(s.listener);const expected=before.filter(e=>e!==s.listener);
      if(expected.length!==t._listeners.length||expected.some((e,i)=>e!==t._listeners[i]))throw Error('Foreign listeners changed');
      const out={removed:true,remaining:t._listeners.length,events:s.events,buckets:s.buckets};
      delete globalThis.__glassAbba;return out;})()`);
    await mini.evaluate(() => { delete getCurrentPages().slice(-1)[0].__glassAbbaMeasure; });
    leg.finalPids = { app: await pid(leg.engine.app.id), view: await pid(leg.engine.view.id), ui: await pid(leg.engine.ui.id) };
    assert.deepEqual(leg.finalPids, leg.pids); leg.state = 'complete'; active = undefined;
    mini.disconnect(); mini = undefined; await save();
    if (releaseCompletedPair && index === 1) {
      await phase('release-completed-pair');
      result.pairRelease = { state: 'running', legs: [] }; await save();
      for (const completed of result.legs) {
        assert.equal(completed.state, 'complete');
        await verifyHashes(completed.project.project, completed.project.projectHashes);
        assert.equal(await pid(completed.engine.app.id), completed.pids.app);
        const released = { index: completed.index, project: completed.project.project,
          beforePid: completed.pids.app };
        result.pairRelease.legs.push(released); await save();
        released.output = await runWeChatCli(['close', '--project', completed.project.project], 'Close completed ABBA leg');
        requireWeChatCliSuccess(released.output);
        await waitForAbsentWeChatTargets(() => service('IProxyService', 'getWebContentsSnapshot'),
          [completed.engine.app.id, completed.engine.view.id, completed.engine.ui.id]);
        released.closed = true; await save();
      }
      result.pairRelease.state = 'complete';
      result.pairRelease.limit = 'Successful ON/OFF projects closed before OFF/ON to respect the IDE window limit. Pair order is crossed; cumulative open-project load is not identical. Failed targets remain untouched.';
      await save();
    }
  }
  await phase('final-verification'); assert.equal(result.checks.length, 108); assert.equal(result.jobs.length, 216);
  assert.deepEqual(result.exceptions, []); result.retainedAfter = await retained();
  assert.deepEqual(result.retainedAfter, result.retainedBefore);
  await verifyHashes(root, result.inputs); await verifyHashes(run.results, result.jobArtifacts);
  for (const leg of result.legs) {
    await verifyHashes(root, leg.project.buildInputs); await verifyHashes(leg.project.project, leg.project.projectHashes);
  }
  result.artifacts = await hashFiles(run.results, result.checks.map(c => c.file));
  result.state = 'complete'; await save(); completeRun(run);
  console.log(JSON.stringify({ directory: run.results, state: result.state, checks: result.checks.length }));
} catch (error) {
  result.state = 'failed'; result.error = error.stack; result.failure = error.benchmarkLongCall ?? { phase: result.phase };
  if (active) result.deferredCleanup = { leg: active.index, app: active.engine.app.id, pid: active.pids.app,
    before: active.before, unsettled: active.unsettled, reason: 'Preserve failed target; no mutation/restore after uncertain async work.' };
  await save(); failRun(run, error); throw error;
} finally { mini?.disconnect(); relay?.disconnect(); }
