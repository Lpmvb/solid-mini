// Connect-only causal controls; temporary timing wrappers are restored per step.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import automator from 'miniprogram-automator';
import { bounded, callBounded, navigate } from './wechat-appservice.mjs';
import { componentArms, componentFixture, checkComponentSample } from './shared/wechat-component.mjs';
import { prepareWeChatProject, verifyWeChatBuild } from './shared/wechat-evidence.mjs';
import { runPaths, reserveRun, hashFiles, verifyHashes, completeRun, failRun } from './shared/evidence.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const rounds = Number(process.env.WECHAT_MIXED_ROUNDS ?? 3);
assert(Number.isInteger(rounds) && rounds >= 1 && rounds <= 3);
const run = runPaths(root, 'component-mixed-updates');
await reserveRun(run);
const result = { runId: run.id, state: 'running', samples: [], checks: [], exceptions: [],
  methodology: { rounds, prefix: 100, final: 1000, clock: 'Date.now',
    cases: ['update-only', 'append-only', 'mixed', 'update-then-append'],
    scope: 'Identical initial rows and final fixture; old-instance and page submission timelines.',
    limits: ['Component counters timestamp dispatch and completion; they do not measure the native setData return.',
      'Native components may dispatch before registering; those calls are counted at registration, not assigned a dispatch timestamp.',
      'Two stages have a full correctness/callback fence between them; their sum excludes that fence and RPC time.',
      'Native engine internals and Solid compute phases are not directly timed. Not a runtime before/after comparison.'] } };
let mini;
const save = name => writeFile(path.join(run.results, name), JSON.stringify(result, null, 2) + '\n',
  name === 'probe.json' ? { flag: 'wx' } : {});

async function startTimeline() {
  return bounded(mini.evaluate(() => {
    const page = getCurrentPages().slice(-1)[0];
    if (page.__mixedTiming) throw Error('Timing probe already installed');
    const instances = page.__componentInstances;
    const previous = new Set(instances);
    if (previous.size !== 100) throw Error(`Expected 100 existing records, got ${previous.size}`);
    const records = [], restores = [];
    const nativeTiming = getApp().__componentTiming;
    if (nativeTiming) {
      if (nativeTiming.active || nativeTiming.hosts.size !== 100) throw Error('Native timing host precondition failed');
      nativeTiming.active = { previous: new Set(nativeTiming.hosts.values()), events: [] };
      restores.push(() => { nativeTiming.active = null; });
    }
    let serial = 0;
    const mark = (phase, id = null) => records.push({ phase, id, at: Date.now() });
    const wrap = (host, label, id) => {
      const own = Object.getOwnPropertyDescriptor(host, 'setData');
      const original = host.setData;
      const wrapped = function(patch, callback) {
        mark(`${label}:submit`, id);
        if (label === 'page') Promise.resolve().then(() => mark('page:microtask'));
        try {
          return original.call(this, patch, function(...args) {
            mark(`${label}:callback`, id);
            return callback?.apply(this, args);
          });
        } finally { mark(`${label}:return`, id); }
      };
      host.setData = wrapped;
      restores.push(() => {
        if (host.setData !== wrapped) throw Error('Timing wrapper was replaced');
        if (own) Object.defineProperty(host, 'setData', own);
        else delete host.setData;
      });
    };
    const observe = (instance, old) => {
      const id = serial++;
      if (!old) records.push({ phase: 'new:registered', id, at: Date.now(), priorCalls: instance.calls });
      for (const field of ['calls', 'lastCallback']) {
        const descriptor = Object.getOwnPropertyDescriptor(instance, field);
        if (!descriptor?.configurable || !('value' in descriptor)) throw Error(`Unsupported counter ${field}`);
        let value = descriptor.value;
        Object.defineProperty(instance, field, { configurable: true, enumerable: descriptor.enumerable,
          get: () => value, set(next) {
            if (next !== value) mark(`${old ? 'old' : 'new'}:${field === 'calls' ? 'submit' : 'callback'}`, id);
            value = next;
          } });
        restores.push(() => Object.defineProperty(instance, field, { ...descriptor, value }));
      }
    };
    page.__mixedTiming = { records, previous, restore() { for (const restore of restores.reverse()) restore(); } };
    try {
      wrap(page, 'page', null);
      for (const instance of previous) observe(instance, true);
      const add = instances.add;
      const intercepted = instances.add = function(instance) { observe(instance, false); return add.call(this, instance); };
      restores.push(() => {
        if (instances.add !== intercepted) throw Error('Registration wrapper was replaced');
        instances.add = add;
      });
    } catch (error) { page.__mixedTiming.restore(); delete page.__mixedTiming; throw error; }
    return { instances: previous.size };
  }), 'Install timing wrappers');
}

async function stopTimeline() {
  return bounded(mini.evaluate(() => {
    const page = getCurrentPages().slice(-1)[0], probe = page?.__mixedTiming;
    if (!probe) return null;
    try {
      const current = new Set(page.__componentInstances);
      const origin = probe.records.find(event => event.phase === 'page:submit')?.at;
      return { retained: [...probe.previous].filter(instance => current.has(instance)).length,
        events: probe.records.map(event => ({ ...event, at: event.at - origin })),
        nativeEvents: getApp().__componentTiming?.active?.events
          .map(event => ({ ...event, at: event.at - origin })) ?? null };
    } finally { probe.restore(); delete page.__mixedTiming; }
  }), 'Restore timing wrappers');
}

try {
  assert.equal(process.env.WECHAT_CONNECT, '1');
  assert.equal(process.env.WECHAT_SKIP_BUILD, '1');
  const evidence = await prepareWeChatProject(root, run, () => { throw Error('Build forbidden'); });
  result.projectEvidence = evidence;
  result.inputs = { ...evidence.buildInputs, ...await hashFiles(root, [
    'benchmarks/probe-component-mixed-updates.mjs', 'benchmarks/shared/wechat-component.mjs',
    'benchmarks/shared/component-rows.mjs', 'benchmarks/wechat-appservice.mjs',
  ]) };
  await writeFile(path.join(run.results, 'probe-source.mjs'), await readFile(fileURLToPath(import.meta.url)), { flag: 'wx' });
  const port = Number(process.env.WECHAT_COLUMN_COMPONENT_PORT);
  assert(Number.isInteger(port) && port > 0 && port < 65536);
  mini = await bounded(automator.connect({ wsEndpoint: `ws://127.0.0.1:${port}` }), 'Connect mixed-update probe');
  mini.on('exception', event => result.exceptions.push(event));
  await verifyWeChatBuild(mini, evidence.buildId, bounded);
  result.tool = await bounded(mini.send('Tool.getInfo'), 'Tool info');
  const arms = ['native-value-component', 'vue-split-component', 'public-component']
    .map(name => componentArms.find(arm => arm.name === name));
  console.log(`Mixed-update probe ${run.id}`);
  for (let round = 0; round < rounds; round++) {
    const order = [...arms.slice(round), ...arms.slice(0, round)];
    for (const arm of order) for (const variant of result.methodology.cases) {
      await navigate(mini, `/pages/${arm.name}/index`);
      const replay = {};
      const measure = async (rows, label, timed = false) => {
        result.pending = { round, arm: arm.name, variant, label };
        if (timed) await startTimeline();
        let trace, timeline;
        try { trace = await callBounded(mini, 'windowMeasure', 300000, rows, true); }
        finally { if (timed) timeline = await stopTimeline(); }
        result.pending.trace = trace;
        const snapshot = await callBounded(mini, 'windowSnapshot', 300000);
        const model = await callBounded(mini, 'windowComponentRows', 300000);
        checkComponentSample(snapshot, trace, arm, { rows, start: 0, visible: true }, replay, 'install', model);
        if (timed) assert.equal(timeline.retained, 100, 'Existing component records retained');
        result.checks.push({ round, arm: arm.name, variant, label, rows: rows.length,
          model: true, wxml: true, replay: true, callbacks: true });
        return { trace, timeline };
      };
      const prefix = componentFixture(100), target = componentFixture(1000);
      await measure(prefix, 'prefix');
      const stages = [];
      if (variant === 'update-only') stages.push(await measure(target.slice(0, 100), 'update', true));
      else if (variant === 'append-only') {
        stages.push(await measure([...prefix, ...target.slice(100)], 'append', true));
      } else if (variant === 'mixed') stages.push(await measure(target, 'mixed', true));
      else {
        stages.push(await measure(target.slice(0, 100), 'update', true));
        stages.push(await measure(target, 'append', true));
      }
      const callbackMs = stages.reduce((sum, stage) => sum + stage.trace.componentCallbackMs, 0);
      result.samples.push({ round, arm: arm.name, variant, callbackMs, stages });
      delete result.pending;
      await save('progress.json');
      console.log(JSON.stringify({ round, arm: arm.name, variant, callbackMs }));
    }
  }
  assert.equal(result.samples.length, rounds * 12);
  assert.equal(result.checks.length, rounds * 27);
  assert.equal(result.exceptions.length, 0);
  result.summary = arms.flatMap(arm => result.methodology.cases.map(variant => {
    const values = result.samples.filter(s => s.arm === arm.name && s.variant === variant)
      .map(s => s.callbackMs).sort((a, b) => a - b);
    assert.equal(values.length, rounds);
    return { arm: arm.name, variant, minMs: values[0], medianMs: values[Math.floor(rounds / 2)], maxMs: values.at(-1) };
  }));
  await verifyHashes(root, result.inputs);
  await verifyHashes(root, evidence.bundleHashes);
  await verifyHashes(evidence.project, evidence.projectHashes);
  result.state = 'passed'; await save('probe.json');
  completeRun(run, { samples: result.samples.length, checks: result.checks.length });
  console.log(`Saved ${run.results}`);
} catch (error) {
  result.state = 'failed'; result.error = error.stack ?? String(error);
  console.error(result.error);
  await save('probe.json'); failRun(run, error); process.exitCode = 1;
} finally {
  if (mini) { await stopTimeline().catch(() => {}); mini.disconnect(); }
}
