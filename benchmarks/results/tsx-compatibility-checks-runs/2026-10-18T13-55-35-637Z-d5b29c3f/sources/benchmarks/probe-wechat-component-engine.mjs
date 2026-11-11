import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { buildColumnComponentProject } from './build-wechat-column-component.mjs';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';
import { prepareWeChatProject, verifyWeChatBuild } from './shared/wechat-evidence.mjs';
import { launchOrConnectWeChat } from './shared/wechat-launch.mjs';
import { readWeChatComponentEngine } from './shared/wechat-component-engine.mjs';
import { componentArms, componentFixture, componentSteps, componentStructureSteps, checkComponentSample } from './shared/wechat-component.mjs';
import { applyWindowOperation } from './shared/wechat-window.mjs';
import { bounded, navigate, callBounded } from './wechat-appservice.mjs';
import { callLongRunning } from './wechat-long-call.mjs';

const root = process.cwd(), port = Number(process.argv[2]);
assert(Number.isInteger(port) && port > 0 && port < 65536, 'Pass a free port for the distinct engine candidate');
const arm = componentArms.find(a => a.name === 'native-value-component');
const run = runPaths(root, 'component-engine'); await reserveRun(run);
const requested = { componentFramework: 'glass-easel', glassEaselWebview: true,
  lazyCodeLoading: 'requiredComponents', pageGlassEaselWebview: true };
const result = { state: 'running', port, requested, checks: [], exceptions: [],
  scope: 'Supported component-framework candidate in a new sealed project. Business, templates, callback fences, full row identity and correctness gates unchanged. Verify the actual engine and backend before workload. Diagnostic correctness only, not a full matrix or formal performance result; no SDK patch.' };
const save = () => writeFile(path.join(run.results, 'probe.json'), JSON.stringify(result, null, 2) + '\n');
let mini;
try {
  result.inputs = await hashFiles(root, ['benchmarks/probe-wechat-component-engine.mjs',
    'benchmarks/shared/wechat-component-engine.mjs', 'benchmarks/build-wechat-column-component.mjs']);
  result.project = await prepareWeChatProject(root, run, project => buildColumnComponentProject(project, requested));
  await save();
  const launched = await launchOrConnectWeChat({ project: result.project.project, port, reconnect: false,
    timeout: 120000, probeTimeout: 15000 }, { buildId: result.project.buildId });
  mini = launched.mini; result.launch = { method: launched.method, port: launched.port };
  mini.on('exception', e => result.exceptions.push(e));
  await verifyWeChatBuild(mini, result.project.buildId, bounded);
  await navigate(mini, `/pages/${arm.name}/index`);
  result.engineBefore = await readWeChatComponentEngine(mini, result.project.project, result.project.buildId);
  await save();
  assert.equal(result.engineBefore.logical.framework, 'glass-easel', 'Requested engine must actually run');
  assert(result.engineBefore.logical.generator && result.engineBefore.logical.genMethod,
    'Read the actual active backend allocator, not a different bundled module');
  for (const n of [100, 1000, 5000]) {
    const state = { rows: componentFixture(n), start: 0, visible: true }, replay = {};
    const check = async (id, operation, install = false) => {
      result.pending = { n, id }; await save();
      const trace = await callLongRunning(mini, 'windowMeasure', 300000, operation, install);
      const snapshot = await callLongRunning(mini, 'windowSnapshot', 300000);
      const model = await callBounded(mini, 'windowComponentRows', 300000);
      const verified = checkComponentSample(snapshot, trace, arm, state, replay, id, model);
      const file = `check-${n}-${id}.json`;
      await writeFile(path.join(run.results, file), JSON.stringify({ trace, snapshot, model }) + '\n', { flag: 'wx' });
      result.checks.push({ n, id, ...verified, file, hashes: await hashFiles(run.results, [file]) });
      delete result.pending; await save();
      console.log(JSON.stringify({ n, id, rows: verified.wxmlRows }));
    };
    await check('install', state.rows, true);
    for (const step of [...componentSteps(n), ...componentStructureSteps(n)]) {
      applyWindowOperation(state, step.operation); await check(step.id, step.operation);
    }
  }
  result.engineAfter = await readWeChatComponentEngine(mini, result.project.project, result.project.buildId);
  assert.equal(result.engineAfter.logical.framework, 'glass-easel');
  assert.deepEqual(result.engineAfter.logical.generator, result.engineBefore.logical.generator);
  assert.equal(result.checks.length, 42); assert.equal(result.exceptions.length, 0);
  await verifyHashes(root, result.inputs); await verifyHashes(root, result.project.buildInputs);
  await verifyHashes(result.project.project, result.project.projectHashes);
  result.state = 'complete'; await save(); completeRun(run);
  console.log(JSON.stringify({ directory: run.results, state: result.state, checks: result.checks.length,
    engine: result.engineBefore.logical }));
} catch (error) { result.state = 'failed'; result.error = error.stack; await save(); failRun(run, error); throw error; }
finally { mini?.disconnect(); }
