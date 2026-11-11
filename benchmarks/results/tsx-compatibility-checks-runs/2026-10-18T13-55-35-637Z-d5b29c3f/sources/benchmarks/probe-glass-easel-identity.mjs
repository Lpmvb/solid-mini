import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';
import { verifyWeChatBuild } from './shared/wechat-evidence.mjs';
import { readGlassEaselIdentity } from './shared/glass-easel-identity.mjs';
import { readWeChatComponentEngine } from './shared/wechat-component-engine.mjs';
import { componentArms, componentFixture, componentSteps, componentStructureSteps, checkComponentSample } from './shared/wechat-component.mjs';
import { applyWindowOperation } from './shared/wechat-window.mjs';
import { bounded, callBounded } from './wechat-appservice.mjs';
import { callLongRunning } from './wechat-long-call.mjs';

const root = process.cwd(), source = process.argv[2];
assert(source, 'Pass the sealed engine probe.json');
const original = JSON.parse(await readFile(source));
assert.equal(original.state, 'failed');
assert.equal(original.checks.length, 0);
assert.equal(original.engineBefore.logical.framework, 'glass-easel');
const { project, buildId, projectHashes } = original.project;
const run = runPaths(root, 'glass-easel-identity'); await reserveRun(run);
const result = { state: 'running', source, port: original.port, project, buildId, checks: [], exceptions: [],
  scope: 'Verify actual dual-end native IDs and DOM on the same loaded sealed glass-easel project. No rebuild, relaunch, SDK patch, threshold change or source-result rewrite. Full original correctness and identity gates; diagnostic only.' };
const save = () => writeFile(path.join(run.results, 'probe.json'), JSON.stringify(result, null, 2) + '\n');
let mini;
try {
  result.inputs = await hashFiles(root, [source, 'benchmarks/probe-glass-easel-identity.mjs', 'benchmarks/shared/glass-easel-identity.mjs',
    'benchmarks/shared/wechat-component-engine.mjs', 'benchmarks/shared/wechat-component.mjs',
    'benchmarks/shared/wechat-window.mjs', 'benchmarks/wechat-appservice.mjs', 'benchmarks/wechat-long-call.mjs']);
  await verifyHashes(project, projectHashes);
  mini = await bounded(automator.connect({ wsEndpoint: `ws://127.0.0.1:${original.port}` }), 'Connect sealed candidate');
  mini.on('exception', error => result.exceptions.push(error));
  await verifyWeChatBuild(mini, buildId, bounded);
  result.engineBefore = await readWeChatComponentEngine(mini, project, buildId); await save();
  assert.equal(result.engineBefore.current.route, original.engineBefore.current.route);
  assert.equal(result.engineBefore.logical.framework, 'glass-easel');
  assert.equal(result.engineBefore.nativeView.framework, 'glass-easel');
  assert(result.engineBefore.logical.generator && result.engineBefore.logical.genMethod);
  const arm = componentArms.find(a => a.name === 'native-value-component');
  for (const n of [100, 1000, 5000]) {
    const state = { rows: componentFixture(n), start: 0, visible: true }, replay = {};
    const check = async (id, operation, install = false) => {
      result.pending = { n, id }; await save();
      const trace = await callLongRunning(mini, 'windowMeasure', 300000, operation, install);
      const snapshot = await callLongRunning(mini, 'windowSnapshot', 300000);
      const model = await callBounded(mini, 'windowComponentRows', 300000);
      const verified = checkComponentSample(snapshot, trace, arm, state, replay, id, model);
      const identity = await readGlassEaselIdentity(mini, result.engineBefore, snapshot.rows.map(row => row.dataset));
      const file = `check-${n}-${id}.json`;
      await writeFile(path.join(run.results, file), JSON.stringify({ trace, snapshot, model, identity }) + '\n', { flag: 'wx' });
      result.checks.push({ n, id, ...verified, nativeHosts: identity.hosts, uniqueNativeIds: identity.uniqueNativeIds, file, hashes: await hashFiles(run.results, [file]) });
      delete result.pending; await save();
      console.log(JSON.stringify({ n, id, rows: verified.wxmlRows }));
    };
    await check('install', state.rows, true);
    for (const step of [...componentSteps(n), ...componentStructureSteps(n)]) {
      applyWindowOperation(state, step.operation); await check(step.id, step.operation);
    }
  }
  result.engineAfter = await readWeChatComponentEngine(mini, project, buildId);
  assert.equal(result.engineAfter.logical.framework, 'glass-easel');
  assert.deepEqual(result.engineAfter.logical.generator, result.engineBefore.logical.generator);
  assert.equal(result.checks.length, 42); assert.equal(result.exceptions.length, 0);
  await verifyHashes(root, result.inputs); await verifyHashes(project, projectHashes);
  result.state = 'complete'; await save(); completeRun(run);
  console.log(JSON.stringify({ directory: run.results, checks: result.checks.length, state: result.state }));
} catch (error) { result.state = 'failed'; result.error = error.stack; await save(); failRun(run, error); throw error; }
finally { mini?.disconnect(); }
