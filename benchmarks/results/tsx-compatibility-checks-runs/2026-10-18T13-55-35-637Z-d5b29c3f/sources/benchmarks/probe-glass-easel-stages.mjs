import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { bounded, callBounded, navigate } from './wechat-appservice.mjs';
import { callLongRunning } from './wechat-long-call.mjs';
import { componentArms, componentFixture, componentSteps, checkComponentSample } from './shared/wechat-component.mjs';
import { applyWindowOperation } from './shared/wechat-window.mjs';
import { readWeChatComponentEngine } from './shared/wechat-component-engine.mjs';
import { readGlassEaselIdentity } from './shared/glass-easel-identity.mjs';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), source = process.argv[2], port = Number(process.argv[3] ?? 9526);
assert(source && Number.isInteger(port) && port > 1024 && port < 65536 && ![9515, 9516, 9573].includes(port));
const baseline = JSON.parse(await readFile(source));
assert.equal(baseline.state, 'passed');
assert.equal(baseline.methodology.engine.requiredActual, 'glass-easel');
const evidence = baseline.projectEvidence;
const run = runPaths(root, 'glass-easel-stages'); await reserveRun(run);
const names = ['flat-local', 'native-value-component', 'vue-split-component', 'public-component'];
const result = { state: 'running', source, port, samples: [], checks: [], engines: [], recoveries: [], exceptions: [], cleanup: [],
  scope: 'Diagnostic only: same sealed project and per-page 100/1000/5000 nine-step history; four arms, three rotating rounds. Profile only the 5000-row install with AppService/view/UI CPU, AppService/view allocation sampling, update stages and 10ms heartbeats. Instrumentation and reduced cross-page history exclude benchmark comparisons. No rebuild, SDK patch, GC, debug-record release, threshold change or source-result rewrite.' };
const save = () => writeFile(path.join(run.results, 'probe.json'), JSON.stringify(result, null, 2) + '\n');
let mini, activeEngine;
const profilers = [];
const command = async (id, method, params = {}) => JSON.parse(await bounded(mini.evaluate(async (id, method, params) =>
  JSON.stringify(await top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', 'IWebviewManagerServiceMain',
    'sendDebuggerCommand', id, method, params)), id, method, params), `Stage CDP ${method}`, 30000));
const evaluate = async (id, expression) => {
  const response = await command(id, 'Runtime.evaluate', { expression, returnByValue: true });
  assert(!response.exceptionDetails, JSON.stringify(response.exceptionDetails)); return response.result.value;
};
const stopProfiles = async (prefix, interrupted = false) => {
  const records = [];
  for (const item of [...profilers]) {
    const entry = { target: item.target, id: item.id, interrupted };
    if (item.cpu) {
      const { profile } = await command(item.id, 'Profiler.stop'); item.cpu = false;
      assert(profile?.nodes?.length); entry.cpu = `${prefix}-${item.target}.cpuprofile`;
      await writeFile(path.join(run.results, entry.cpu), JSON.stringify(profile) + '\n', { flag: 'wx' });
      await command(item.id, 'Profiler.disable');
    }
    if (item.heap) {
      const { profile } = await command(item.id, 'HeapProfiler.stopSampling'); item.heap = false;
      assert(profile?.head); entry.allocation = `${prefix}-${item.target}.heapprofile`;
      await writeFile(path.join(run.results, entry.allocation), JSON.stringify(profile) + '\n', { flag: 'wx' });
    }
    entry.heapAfter = await command(item.id, 'Runtime.getHeapUsage');
    records.push(entry); profilers.splice(profilers.indexOf(item), 1);
  }
  return records;
};
try {
  const files = [source, 'benchmarks/probe-glass-easel-stages.mjs', 'benchmarks/wechat-appservice.mjs',
    'benchmarks/wechat-long-call.mjs', 'benchmarks/shared/wechat-component.mjs', 'benchmarks/shared/wechat-window.mjs',
    'benchmarks/shared/wechat-component-engine.mjs', 'benchmarks/shared/glass-easel-identity.mjs', 'benchmarks/shared/evidence.mjs'];
  result.inputs = await hashFiles(root, files);
  await mkdir(path.join(run.results, 'sources'));
  for (const file of files.filter(file => file.endsWith('.mjs'))) {
    const target = path.join(run.results, 'sources', file); await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, await readFile(file), { flag: 'wx' });
  }
  await verifyHashes(root, evidence.buildInputs); await verifyHashes(evidence.project, evidence.projectHashes);
  mini = await bounded(automator.connect({ wsEndpoint: `ws://127.0.0.1:${port}` }), 'Connect sealed stage project');
  mini.on('exception', e => result.exceptions.push(String(e)));
  mini.on('benchmark:rpc-recovery', e => result.recoveries.push(e));
  for (let round = 0; round < 3; round++) for (let index = 0; index < names.length; index++) {
    const name = names[(index + round) % names.length], arm = componentArms.find(a => a.name === name);
    await navigate(mini, `/pages/${name}/index`);
    const engine = activeEngine = await readWeChatComponentEngine(mini, evidence.project, evidence.buildId);
    assert.equal(engine.logical.framework, 'glass-easel'); assert.equal(engine.nativeView.framework, 'glass-easel');
    result.engines.push({ round, arm: name, engine }); await save();
    await mini.evaluate(() => {
      const page = getCurrentPages().slice(-1)[0]; let active;
      const supported = typeof page.setUpdatePerformanceListener === 'function';
      if (supported) page.setUpdatePerformanceListener({ withDataPaths: true }, record => {
        if (active) active.performance.push({ observed: Date.now(), ...record });
      });
      page.__glassStageMeasure = async (...args) => {
        await page.windowSettle();
        const record = active = { started: Date.now(), performanceSupported: supported, performance: [], heartbeat: [] };
        const timer = setInterval(() => record.heartbeat.push(Date.now()), 10);
        try { return { trace: await page.windowMeasure(...args), stage: record, ended: Date.now() }; }
        finally { clearInterval(timer); active = null; }
      };
      page.__glassStageCleanup = () => {
        if (supported) page.setUpdatePerformanceListener({ withDataPaths: false }, () => {});
        delete page.__glassStageMeasure; delete page.__glassStageCleanup;
      };
    });
    for (const n of [100, 1000, 5000]) {
      const state = { rows: componentFixture(n), start: 0, visible: true }, replay = {};
      for (const step of [{ id: 'install', operation: state.rows, install: true }, ...componentSteps(n)]) {
        if (!step.install) applyWindowOperation(state, step.operation);
        result.pending = { round, arm: name, n, id: step.id }; await save();
        const profiled = n === 5000 && step.install, prefix = `sample-${round}-${name}`;
        let before, sample;
        if (profiled) {
          before = await evaluate(engine.view.id, `(()=>{if(globalThis.__glassStageHeartbeat)throw Error('Diagnostic timer exists');
            const s=globalThis.__glassStageHeartbeat={started:Date.now(),ticks:[],visibility:document.visibilityState,focused:document.hasFocus()};
            s.timer=setInterval(()=>s.ticks.push(Date.now()),10);return{started:s.started,visibility:s.visibility,focused:s.focused};})()`);
          for (const [target, id] of [['app', engine.app.id], ['view', engine.view.id], ['ui', engine.ui.id]]) {
            const item = { target, id, cpu: false, heap: false }; profilers.push(item);
            item.heapBefore = await command(id, 'Runtime.getHeapUsage');
            await command(id, 'Profiler.enable'); await command(id, 'Profiler.setSamplingInterval', { interval: 1000 });
            await command(id, 'Profiler.start'); item.cpu = true;
            if (target !== 'ui') { await command(id, 'HeapProfiler.startSampling', { samplingInterval: 32768 }); item.heap = true; }
          }
          const profileBefore = profilers.map(({ target, id, heapBefore }) => ({ target, id, heapBefore }));
          sample = await callLongRunning(mini, '__glassStageMeasure', 300000, step.operation, true);
          sample.profileBefore = profileBefore; sample.profiles = await stopProfiles(prefix);
          sample.viewHeartbeat = await evaluate(engine.view.id, `(()=>{const s=globalThis.__glassStageHeartbeat;
            clearInterval(s.timer);delete globalThis.__glassStageHeartbeat;return{started:s.started,ended:Date.now(),ticks:s.ticks,
              visibility:s.visibility,visibilityAfter:document.visibilityState,focused:s.focused};})()`);
          sample.viewBefore = before;
        }
        if (profiled) assert(sample?.trace, 'Profiled operation must return its original trace');
        const trace = profiled ? sample.trace : await callLongRunning(mini, 'windowMeasure', 300000, step.operation, !!step.install);
        const snapshot = await callLongRunning(mini, 'windowSnapshot', 300000);
        const model = arm.component ? await callBounded(mini, 'windowComponentRows', 300000) : null;
        const check = checkComponentSample(snapshot, trace, arm, state, replay, step.id, model);
        const identity = arm.component ? await readGlassEaselIdentity(mini, engine, snapshot.rows.map(r => r.dataset)) : null;
        result.checks.push({ ...result.pending, ...check, nativeHosts: identity?.hosts ?? null });
        if (profiled) {
          const file = `${prefix}.json`;
          await writeFile(path.join(run.results, file), JSON.stringify({ ...sample, snapshot, model, identity }) + '\n', { flag: 'wx' });
          result.samples.push({ ...result.pending, trace, stage: sample.stage, ended: sample.ended,
            viewBefore: before, profiles: sample.profiles, profileBefore: sample.profileBefore, file });
          console.log(JSON.stringify({ ...result.pending, callbackMs: trace.callbackMs, componentCallbackMs: trace.componentCallbackMs,
            native: trace.submissions, heartbeat: sample.stage.heartbeat.length, stages: sample.stage.performance }));
        }
        delete result.pending; await save();
      }
    }
    await mini.evaluate(() => getCurrentPages().slice(-1)[0].__glassStageCleanup());
    result.cleanup.push({ round, arm: name, instrumentationRemoved: true }); activeEngine = undefined; await save();
  }
  assert.equal(result.samples.length, 12); assert.equal(result.checks.length, 324); assert.deepEqual(result.exceptions, []);
  await verifyHashes(root, result.inputs); await verifyHashes(root, evidence.buildInputs);
  await verifyHashes(evidence.project, evidence.projectHashes);
  const artifacts = result.samples.flatMap(s => [s.file, ...s.profiles.flatMap(p => [p.cpu, p.allocation].filter(Boolean))]);
  result.artifacts = await hashFiles(run.results, artifacts);
  result.state = 'complete'; await save(); completeRun(run);
  console.log(JSON.stringify({ directory: run.results, state: result.state, samples: result.samples.length, checks: result.checks.length }));
} catch (error) {
  result.state = 'failed'; result.error = error.stack;
  try { if (profilers.length) result.interruptedProfiles = await stopProfiles('interrupted', true); }
  catch (cleanup) { result.profileCleanupError = cleanup.stack; }
  if (mini && activeEngine) {
    try {
      await evaluate(activeEngine.view.id, `(()=>{const s=globalThis.__glassStageHeartbeat;if(s){clearInterval(s.timer);delete globalThis.__glassStageHeartbeat}return true})()`);
      await mini.evaluate(() => getCurrentPages().slice(-1)[0].__glassStageCleanup?.());
      result.cleanup.push({ interrupted: true, instrumentationRemoved: true });
    } catch (cleanup) { result.instrumentationCleanupError = cleanup.stack; }
  }
  await save(); failRun(run, error); throw error;
} finally { mini?.disconnect(); }
