// Connect-only reproduction against immutable artifacts, including old builds.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { bounded, navigate, callBounded } from './wechat-appservice.mjs';
import { callLongRunning } from './wechat-long-call.mjs';
import { componentArms, componentFixture, componentSteps, componentStructureSteps,
  checkComponentSample } from './shared/wechat-component.mjs';
import { applyWindowOperation } from './shared/wechat-window.mjs';
import { runPaths, reserveRun, hashFiles, verifyHashes, completeRun, failRun } from './shared/evidence.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const args = process.argv.slice(2);
assert(args.every(arg => /^--(?:source-run|arms|sizes)=[a-z0-9,-]+$/i.test(arg)));
const option = name => args.find(arg => arg.startsWith(`--${name}=`))?.split('=')[1];
const sourceRun = option('source-run');
assert(sourceRun, 'Pass --source-run=<sealed-component-run-id>');
const arms = (option('arms') ?? 'framework-split-component,vue-split-component,native-deferred-component')
  .split(',').map(name => { const arm = componentArms.find(a => a.name === name); assert(arm); return arm; });
const sizes = (option('sizes') ?? '1000').split(',').map(Number);
assert(sizes.every(n => [100, 1000, 5000].includes(n)));
const run = runPaths(root, 'component-scale-probe');
await reserveRun(run);
const result = { runId: run.id, state: 'running', arms, sizes, samples: [], checks: [],
  exceptions: [], recoveries: [], methodology: 'Original page operations and full independent WXML/model/patch/callback gates. Diagnostic only; one sample, no performance ranking. Connect only; no rebuild, retry or window recovery.' };
const save = final => writeFile(path.join(run.results, final ? 'probe.json' : 'progress.json'),
  JSON.stringify(result, null, 2) + '\n', final ? { flag: 'wx' } : {});
let mini;
try {
  const sourceFile = `benchmarks/results/wechat-column-component-runs/${sourceRun}/results.json`;
  const source = JSON.parse(await readFile(path.join(root, sourceFile)));
  result.source = await hashFiles(root, [sourceFile]);
  result.projectEvidence = source.projectEvidence;
  const evidence = source.projectEvidence;
  result.inputs = await hashFiles(root, ['benchmarks/probe-component-scale.mjs',
    'benchmarks/wechat-appservice.mjs', 'benchmarks/wechat-long-call.mjs',
    'benchmarks/shared/wechat-component.mjs', 'benchmarks/shared/component-rows.mjs',
    'benchmarks/shared/wechat-column-layout.mjs', 'benchmarks/shared/wechat-window.mjs',
    'benchmarks/shared/evidence.mjs']);
  await verifyHashes(evidence.project, evidence.projectHashes);
  await verifyHashes(root, evidence.bundleHashes);
  mini = await bounded(automator.connect({ wsEndpoint: 'ws://127.0.0.1:9515' }), 'Connect scale probe');
  assert.equal(await mini.evaluate(() => getApp().__benchmarkBuild), evidence.buildId);
  mini.on('exception', event => result.exceptions.push(event));
  mini.on('benchmark:rpc-recovery', event => result.recoveries.push(event));
  result.tool = await mini.send('Tool.getInfo');
  console.log(`Component scale probe ${run.id}`);
  for (const arm of arms) {
    await navigate(mini, `/pages/${arm.name}/index`);
    for (const n of sizes) {
      const state = { rows: componentFixture(n), start: 0, visible: true }, replay = {};
      for (const entry of [{ id: 'install', operation: state.rows, install: true },
        ...componentSteps(n), ...componentStructureSteps(n)]) {
        result.pending = { arm: arm.name, n, id: entry.id };
        await save(false);
        if (!entry.install) applyWindowOperation(state, entry.operation);
        const trace = await callLongRunning(mini, 'windowMeasure', 300000, entry.operation, !!entry.install);
        result.pending.trace = trace;
        const snapshot = await callLongRunning(mini, 'windowSnapshot', 300000);
        const model = await callBounded(mini, 'windowComponentRows', 300000);
        const view = checkComponentSample(snapshot, trace, arm, state, replay, entry.id, model);
        result.samples.push({ arm: arm.name, n, id: entry.id, trace });
        result.checks.push({ arm: arm.name, n, id: entry.id, ...view,
          model: true, wxml: true, branches: true, replay: true, patchKeys: true, callback: true });
        console.log(JSON.stringify({ arm: arm.name, n, id: entry.id,
          componentCalls: trace.componentCalls, componentCallbackMs: trace.componentCallbackMs }));
        delete result.pending;
        await save(false);
      }
    }
  }
  assert.equal(result.exceptions.length, 0);
  await verifyHashes(root, result.inputs);
  await verifyHashes(evidence.project, evidence.projectHashes);
  await verifyHashes(root, evidence.bundleHashes);
  await verifyHashes(root, result.source);
  result.state = 'passed'; await save(true); completeRun(run);
  console.log(`Saved ${run.results}`);
} catch (error) {
  result.state = 'failed'; result.error = error.stack ?? String(error);
  await save(true); failRun(run, error); process.exitCode = 1;
} finally { mini?.disconnect(); }
