import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { buildColumnComponentProject } from './build-wechat-column-component.mjs';
import { bounded, navigate, callBounded } from './wechat-appservice.mjs';
import { callLongRunning } from './wechat-long-call.mjs';
import { runWeChatCli, openWeChatProject } from './shared/wechat-launch.mjs';
import { prepareWeChatProject, verifyWeChatBuild } from './shared/wechat-evidence.mjs';
import { componentArms, componentFixture, componentSteps, componentStructureSteps, checkComponentSample } from './shared/wechat-component.mjs';
import { applyWindowOperation } from './shared/wechat-window.mjs';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd();
const previous = path.join(root, 'benchmarks/.generated/component-scale-build/2026-10-14T13-26-37-143Z-d299117e/project');
const previousBuild = '73237326-51ba-4252-b948-f3a2ef01a6be';
const run = runPaths(root, 'component-identity-guards'); await reserveRun(run);
const result = { state: 'running', checks: [], transitions: [], exceptions: [], recoveries: [],
  scope: 'Fresh guarded default-engine fixture; full model/replay/props/native row and branch gates, one pass, not a performance comparison or historical root-cause proof.' };
const save = () => writeFile(path.join(run.results, 'probe.json'), JSON.stringify(result, null, 2) + '\n');
let mini;
try {
  result.inputs = await hashFiles(root, ['benchmarks/probe-component-identity-guards.mjs']);
  result.projectEvidence = await prepareWeChatProject(root, run, buildColumnComponentProject);
  mini = await openWeChatProject({ project: previous, port: 9515, buildId: previousBuild, open: false });
  mini.disconnect(); mini = undefined;
  result.transitions.push(await runWeChatCli(['close', '--project', previous], 'Close previous owned project once'));
  result.transitions.push(await runWeChatCli(['auto', '--project', result.projectEvidence.project, '--auto-port', '9515', '--trust-project'], 'Open guarded fixture once'));
  mini = await openWeChatProject({ project: result.projectEvidence.project, port: 9515, buildId: result.projectEvidence.buildId, open: false });
  mini.on('exception', error => result.exceptions.push(String(error)));
  mini.on('benchmark:rpc-recovery', event => result.recoveries.push(event));
  await mkdir(path.join(run.results, 'checks'));
  for (const name of ['native-value-component', 'public-component', 'public-list-component']) {
    const arm = componentArms.find(arm => arm.name === name);
    await navigate(mini, `/pages/${name}/index`);
    for (const n of [100, 1000, 5000]) {
      const state = { rows: componentFixture(n), start: 0, visible: true }, replay = {};
      for (const step of [{ id: 'install', operation: state.rows, install: true }, ...componentSteps(n), ...componentStructureSteps(n)]) {
        result.pending = { arm: name, n, step: step.id }; await save();
        if (!step.install) applyWindowOperation(state, step.operation);
        const trace = await callLongRunning(mini, 'windowMeasure', 300000, step.operation, !!step.install);
        const snapshot = await callLongRunning(mini, 'windowSnapshot', 300000);
        const model = await callBounded(mini, 'windowComponentRows', 300000);
        const file = `checks/${name}-${n}-${step.id}.json`;
        await writeFile(path.join(run.results, file), JSON.stringify({ trace, snapshot, model }) + '\n');
        const view = checkComponentSample(snapshot, trace, arm, state, replay, step.id, model);
        assert.equal(snapshot.componentIdentity.witnesses, view.wxmlRows);
        assert.equal(snapshot.componentIdentity.nativeIds, view.wxmlRows, 'Record real legacy host node IDs');
        assert.equal(snapshot.componentIdentity.uniqueNativeIds, view.wxmlRows);
        result.checks.push({ ...result.pending, rows: view.wxmlRows, identity: snapshot.componentIdentity,
          file, hashes: await hashFiles(run.results, [file]) });
        console.log(JSON.stringify(result.checks.at(-1)));
        delete result.pending; await save();
      }
    }
  }
  assert.equal(result.checks.length, 126); assert.deepEqual(result.exceptions, []);
  await verifyWeChatBuild(mini, result.projectEvidence.buildId, bounded);
  await verifyHashes(root, { ...result.inputs, ...result.projectEvidence.buildInputs, ...result.projectEvidence.bundleHashes });
  await verifyHashes(result.projectEvidence.project, result.projectEvidence.projectHashes);
  mini.disconnect(); mini = undefined;
  result.transitions.push(await runWeChatCli(['close', '--project', result.projectEvidence.project], 'Close guarded fixture once'));
  result.transitions.push(await runWeChatCli(['auto', '--project', previous, '--auto-port', '9515', '--trust-project'], 'Restore previous owned project once'));
  mini = await openWeChatProject({ project: previous, port: 9515, buildId: previousBuild, open: false });
  result.state = 'complete'; await save(); completeRun(run); console.log(run.results);
} catch (error) {
  result.state = 'failed'; result.error = String(error.stack ?? error);
  if (mini) {
    try {
      const failure = await bounded(mini.evaluate(() => getCurrentPages().slice(-1)[0]?.__componentWitnessFailure), 'Preserve rejected identity witness');
      if (failure) {
        const file = 'component-witness-failure.json';
        await writeFile(path.join(run.results, file), JSON.stringify(failure) + '\n');
        result.witnessFailure = { file, hashes: await hashFiles(run.results, [file]) };
      }
    } catch (captureError) { result.witnessCaptureError = String(captureError); }
  }
  await save(); failRun(run, error); throw error;
} finally { mini?.disconnect(); }
