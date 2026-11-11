// Same live build, alternating native capability: no runtime or payload rebuild.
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
const run = runPaths(root, 'component-grouping');
await reserveRun(run);
const result = { runId: run.id, state: 'running', samples: [], checks: [], exceptions: [],
  methodology: { rounds: 3, prefix: 100, final: 1000, clock: 'Date.now',
    control: 'Same live candidate build; groupSetData disabled only on the 100 retained hosts, then restored. Alternating order.',
    limits: ['Diagnostic app.js wraps native setData. No device measurement.',
      'Native call return and native group return are timed; internal engine phases are not separated.',
      'This tests capability fallback, not an independently rebuilt old runtime.'] } };
let mini;
const save = () => writeFile(path.join(run.results, 'probe.json'), JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });

async function capture(enabled) {
  return bounded(mini.evaluate(enabled => {
    const app = getApp(), timing = app.__componentTiming;
    if (!timing || timing.active || app.__groupControlProbe || timing.hosts.size !== 100) throw Error('Timing precondition');
    const restores = [], groupEvents = [];
    const probe = app.__groupControlProbe = { restores, groupEvents };
    timing.active = { previous: new Set(timing.hosts.values()), events: [] };
    try {
      for (const [host, id] of timing.hosts) {
        const own = Object.getOwnPropertyDescriptor(host, 'groupSetData');
        const original = host.groupSetData;
        const setData = host.setData;
        if (typeof original !== 'function') throw Error('Expected native groupSetData');
        // SDK 3.16.2's groupSetData setter replaces setData. Shadow the
        // accessor instead, and verify the submission method stays intact.
        Object.defineProperty(host, 'groupSetData', { configurable: true, writable: true,
          value: enabled ? function(callback) {
          groupEvents.push({ phase: 'group:submit', id, at: Date.now() });
          try { return original.call(this, function(...args) {
            groupEvents.push({ phase: 'group:enter', id, at: Date.now() });
            try { return callback.apply(this, args); }
            finally { groupEvents.push({ phase: 'group:exit', id, at: Date.now() }); }
          }); }
          finally { groupEvents.push({ phase: 'group:return', id, at: Date.now() }); }
        } : undefined });
        restores.push(() => {
          if (own) Object.defineProperty(host, 'groupSetData', own);
          else delete host.groupSetData;
        });
        if (host.setData !== setData) throw Error('Grouping control changed setData');
      }
    } catch (error) {
      for (const restore of restores.reverse()) restore();
      timing.active = null; delete app.__groupControlProbe; throw error;
    }
    return { hosts: timing.hosts.size, enabled };
  }, enabled), 'Configure native grouping control');
}

async function restore() {
  return bounded(mini.evaluate(() => {
    const app = getApp(), probe = app.__groupControlProbe;
    if (!probe) return null;
    try { return { events: app.__componentTiming.active.events, groupEvents: probe.groupEvents }; }
    finally {
      for (const restore of probe.restores.reverse()) restore();
      app.__componentTiming.active = null; delete app.__groupControlProbe;
    }
  }), 'Restore native grouping capability');
}

try {
  assert.equal(process.env.WECHAT_CONNECT, '1'); assert.equal(process.env.WECHAT_SKIP_BUILD, '1');
  const evidence = await prepareWeChatProject(root, run, () => { throw Error('Build forbidden'); });
  result.projectEvidence = evidence;
  result.inputs = { ...evidence.buildInputs, ...await hashFiles(root, ['benchmarks/probe-component-grouping.mjs']) };
  await writeFile(path.join(run.results, 'probe-source.mjs'), await readFile(fileURLToPath(import.meta.url)), { flag: 'wx' });
  const port = Number(process.env.WECHAT_COLUMN_COMPONENT_PORT);
  assert(Number.isInteger(port) && port > 0 && port < 65536);
  mini = await bounded(automator.connect({ wsEndpoint: `ws://127.0.0.1:${port}` }), 'Connect grouping probe');
  mini.on('exception', event => result.exceptions.push(event));
  await verifyWeChatBuild(mini, evidence.buildId, bounded);
  result.tool = await bounded(mini.send('Tool.getInfo'), 'Grouping tool info');
  const arm = componentArms.find(arm => arm.name === 'public-component');
  for (let round = 0; round < 3; round++) for (const enabled of round % 2 ? [false, true] : [true, false]) {
    await navigate(mini, `/pages/${arm.name}/index`);
    const replay = {};
    const measure = async (rows, stage) => {
      result.pending = { round, enabled, stage };
      const trace = result.pending.trace = await callBounded(mini, 'windowMeasure', 300000, rows, true);
      const snapshot = result.pending.snapshot = await callBounded(mini, 'windowSnapshot', 300000);
      const model = result.pending.model = await callBounded(mini, 'windowComponentRows', 300000);
      checkComponentSample(snapshot, trace, arm, { rows, start: 0, visible: true }, replay, 'install', model);
      result.checks.push({ round, enabled, stage, model: true, wxml: true, replay: true, callbacks: true });
      return trace;
    };
    await measure(componentFixture(100), 'prefix');
    await capture(enabled);
    let trace, timeline;
    try { trace = await measure(componentFixture(1000), 'mixed'); }
    finally { timeline = await restore(); if (result.pending) result.pending.timeline = timeline; }
    assert.equal(timeline.groupEvents.length, enabled ? 4 : 0);
    assert.equal(trace.componentCalls, 1000);
    result.samples.push({ round, enabled, trace, timeline }); delete result.pending;
    console.log(JSON.stringify({ runId: run.id, round, enabled, callbackMs: trace.componentCallbackMs }));
  }
  assert.equal(result.checks.length, 12); assert.equal(result.samples.length, 6); assert.equal(result.exceptions.length, 0);
  result.summary = [true, false].map(enabled => {
    const values = result.samples.filter(s => s.enabled === enabled).map(s => s.trace.componentCallbackMs).sort((a, b) => a - b);
    return { enabled, minMs: values[0], medianMs: values[1], maxMs: values[2] };
  });
  await verifyHashes(root, result.inputs); await verifyHashes(root, evidence.bundleHashes);
  await verifyHashes(evidence.project, evidence.projectHashes);
  result.state = 'passed'; await save(); completeRun(run, { samples: 6, checks: 12 });
  console.log(`Saved ${run.results}`);
} catch (error) {
  result.state = 'failed'; result.error = error.stack ?? String(error); await save(); failRun(run, error);
  console.error(result.error); process.exitCode = 1;
} finally { if (mini) { await restore().catch(() => {}); mini.disconnect(); } }
