// Diagnose installation history on an already-open sealed project; never launch an IDE.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import automator from 'miniprogram-automator';
import { bounded, callBounded, navigate } from './wechat-appservice.mjs';
import { componentArms, componentFixture, componentSteps, componentStructureSteps,
  checkComponentSample } from './shared/wechat-component.mjs';
import { applyWindowOperation } from './shared/wechat-window.mjs';
import { prepareWeChatProject, verifyWeChatBuild } from './shared/wechat-evidence.mjs';
import { runPaths, reserveRun, hashFiles, verifyHashes, completeRun, failRun } from './shared/evidence.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const run = runPaths(root, 'component-install-history');
await reserveRun(run);
const armNames = (process.env.WECHAT_HISTORY_ARMS ??
  'native-value-component,vue-split-component,public-component').split(',');
const histories = (process.env.WECHAT_HISTORY_CASES ??
  'fresh-page,install-clear,grow-existing,full-sequence-grow').split(',');
const result = { runId: run.id, state: 'running', samples: [], checks: [], exceptions: [],
  methodology: { rounds: 3, sizes: { prefix: 100, final: 1000 },
    arms: armNames, histories,
    scope: 'Installation-history diagnostic with full per-step model, WXML and callback gates.',
    limits: 'Not a before/after runtime comparison or a device benchmark. No internal engine attribution.' } };
let mini;
const save = name => writeFile(path.join(run.results, name), JSON.stringify(result, null, 2) + '\n',
  name === 'probe.json' ? { flag: 'wx' } : {});
try {
  assert.equal(process.env.WECHAT_CONNECT, '1', 'This probe only connects to an existing IDE');
  assert.equal(process.env.WECHAT_SKIP_BUILD, '1', 'Use the original sealed project');
  const evidence = await prepareWeChatProject(root, run, () => { throw Error('Build forbidden'); });
  result.projectEvidence = evidence;
  result.inputs = { ...evidence.buildInputs,
    ...await hashFiles(root, ['benchmarks/probe-component-install-history.mjs']) };
  await writeFile(path.join(run.results, 'probe-source.mjs'),
    await readFile(fileURLToPath(import.meta.url)), { flag: 'wx' });
  const port = Number(process.env.WECHAT_COLUMN_COMPONENT_PORT);
  assert(Number.isInteger(port) && port > 0 && port < 65536);
  mini = await bounded(automator.connect({ wsEndpoint: `ws://127.0.0.1:${port}` }), 'Connect history probe');
  mini.on('exception', event => result.exceptions.push(event));
  await verifyWeChatBuild(mini, evidence.buildId, bounded);
  result.environment = await bounded(mini.evaluate(() => wx.getSystemInfoSync()), 'History environment');
  result.tool = await bounded(mini.send('Tool.getInfo'), 'Tool info');
  console.log(`Install history probe ${run.id}`);
  const arms = armNames.map(name => {
    const arm = componentArms.find(candidate => candidate.name === name);
    assert(arm, `Unknown arm ${name}`);
    return arm;
  });
  assert.equal(new Set(armNames).size, armNames.length);
  assert.equal(new Set(histories).size, histories.length);
  for (const history of histories) assert([
    'fresh-page', 'install-clear', 'grow-existing', 'full-sequence-grow', 'append-unchanged'
  ].includes(history), `Unknown history ${history}`);
  for (let round = 0; round < 3; round++) {
    const offset = round % arms.length;
    const order = [...arms.slice(offset), ...arms.slice(0, offset)];
    for (const arm of order) for (const history of histories) {
      await navigate(mini, `/pages/${arm.name}/index`);
      let state = { rows: [], start: 0, visible: true };
      const replay = {};
      const step = async (id, operation, install = false) => {
        if (install) state = { rows: operation, start: 0, visible: true };
        else applyWindowOperation(state, operation);
        result.pending = { round, arm: arm.name, history, id };
        const trace = await callBounded(mini, 'windowMeasure', 300000, operation, install);
        result.pending.trace = trace;
        const snapshot = await callBounded(mini, 'windowSnapshot', 300000);
        const model = await callBounded(mini, 'windowComponentRows', 300000);
        checkComponentSample(snapshot, trace, arm, state, replay, id, model);
        result.checks.push({ round, arm: arm.name, history, id, rows: snapshot.rows.length,
          model: true, wxml: true, branches: true, replay: true, callbacks: true });
        return trace;
      };
      if (history !== 'fresh-page') {
        await step('install', componentFixture(100), true);
        if (history === 'full-sequence-grow') {
          for (const entry of componentSteps(100)) {
            await step(entry.id, entry.operation);
          }
        } else if (history === 'install-clear') {
          const clear = componentStructureSteps(100).find(entry => entry.id === 'clear');
          await step(clear.id, clear.operation);
        }
        assert.equal(state.rows.length, history === 'install-clear' ? 0 : 100,
          'Control whether the next install reuses existing component instances');
      }
      const rows = componentFixture(1000);
      if (history === 'append-unchanged') rows.splice(0, 100, ...state.rows);
      const trace = await step('install', rows, true);
      result.samples.push({ round, arm: arm.name, history, trace });
      delete result.pending;
      await save('progress.json');
      console.log(JSON.stringify({ round, arm: arm.name, history,
        callbackMs: trace.callbackMs, componentCallbackMs: trace.componentCallbackMs }));
    }
  }
  assert.equal(result.samples.length, 3 * arms.length * histories.length);
  assert.equal(result.exceptions.length, 0);
  result.summary = arms.flatMap(arm => histories.map(history => {
    const values = result.samples.filter(s => s.arm === arm.name && s.history === history)
      .map(s => s.trace.componentCallbackMs).sort((a, b) => a - b);
    assert.equal(values.length, 3);
    return { arm: arm.name, history, medianMs: values[1], minMs: values[0], maxMs: values[2] };
  }));
  await verifyHashes(root, result.inputs);
  await verifyHashes(root, evidence.bundleHashes);
  await verifyHashes(evidence.project, evidence.projectHashes);
  result.state = 'passed';
  await save('probe.json');
  completeRun(run, { samples: result.samples.length, checks: result.checks.length });
  console.log(`Saved ${run.results}`);
} catch (error) {
  result.state = 'failed'; result.error = error.stack ?? String(error);
  await save('probe.json'); failRun(run, error); process.exitCode = 1;
} finally { mini?.disconnect(); }
