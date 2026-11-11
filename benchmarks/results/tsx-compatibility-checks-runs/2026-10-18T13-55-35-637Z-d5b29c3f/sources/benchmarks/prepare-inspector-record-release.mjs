import assert from 'node:assert/strict';
import { cp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { bounded } from './wechat-appservice.mjs';
import { verifyWeChatBuild } from './shared/wechat-evidence.mjs';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd();
const source = 'benchmarks/results/inspector-record-replay-runs/2026-10-17T01-13-25-250Z-4a2242b5/probe.json';
const captureSource = path.relative(root, path.resolve(process.argv[2]));
const run = runPaths(root, 'inspector-record-release-review'); await reserveRun(run);
const result = { state: 'running', action: 'prepare-review', source, captureSource, closeRequested: false,
  limits: 'Archive and read only the exact failed 9568 scene. One native tap completed; recording and message witness hooks remain installed. No stop, restore, replay, close, navigation or debugger toggle. Closing later requires separate explicit authorization.' };
let mini;
try {
  const p = JSON.parse(await readFile(source)), capture = JSON.parse(await readFile(captureSource));
  assert.equal(p.state, 'failed'); assert.equal(p.port, 9568); assert.equal(p.pending, 'record-tap');
  assert.equal(p.project.buildId, 'f08a444d-42b5-48a7-b129-83d4960d4f49');
  assert.equal(capture.state, 'complete'); assert.equal(capture.source, source);
  assert.deepEqual(capture.pidsAfter, p.pidsBefore); assert.deepEqual(p.exceptions, []);
  assert.equal(p.steps.length, 1); assert.equal(p.steps[0].polls.length, 126);
  const last = p.steps[0].polls.at(-1);
  assert.deepEqual(last.business.jobs, [{ id: 0, state: 'complete', type: 'tap', target: 'record-tap', patch: { tapCount: 1 } }]);
  assert.equal(last.dom.tap, 'taps:1'); assert.deepEqual(last.witness.messages, []);
  assert(last.witness.patched && !last.witness.stopped && !last.witness.restored);
  await verifyHashes(path.join(path.dirname(source), 'sources'), p.inputs);
  await verifyHashes(path.join(path.dirname(source), 'artifacts'), p.project.projectHashes);
  await verifyHashes(p.project.project, p.project.projectHashes);
  await verifyHashes(root, capture.inputs); await verifyHashes(path.dirname(captureSource), capture.artifacts);
  result.inputs = await hashFiles(root, [source, captureSource, 'benchmarks/prepare-inspector-record-release.mjs',
    'benchmarks/wechat-appservice.mjs', 'benchmarks/shared/wechat-evidence.mjs', 'benchmarks/shared/evidence.mjs']);
  await cp(path.dirname(source), path.join(run.results, 'failure-archive'), { recursive: true, errorOnExist: true });
  await cp(path.dirname(captureSource), path.join(run.results, 'capture-archive'), { recursive: true, errorOnExist: true });
  await cp('benchmarks/prepare-inspector-record-release.mjs', path.join(run.results, 'prepare.mjs'), { errorOnExist: true });
  await verifyHashes(path.join(run.results, 'failure-archive', 'sources'), p.inputs);
  await verifyHashes(path.join(run.results, 'failure-archive', 'artifacts'), p.project.projectHashes);
  mini = await bounded(automator.connect({ wsEndpoint: 'ws://127.0.0.1:9568' }), 'Read exact failed recording fixture');
  await verifyWeChatBuild(mini, p.project.buildId, bounded);
  const service = async (method, ...args) => JSON.parse(await bounded(mini.evaluate(async (method, args) =>
    JSON.stringify({ value: await top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', 'IWebviewManagerServiceMain', method, ...args) }), method, args), method)).value;
  result.pids = Object.fromEntries(await Promise.all(['app', 'view', 'ui'].map(async key =>
    [key, await service('getProcessId', p.engine[key].id)])));
  assert.deepEqual(result.pids, p.pidsBefore);
  result.business = JSON.parse(await bounded(mini.evaluate(() => JSON.stringify(getCurrentPages().map(page => ({
    route: page.route, data: page.data, jobs: page.__recordJobs ?? [] })))), 'Read original recording business'));
  assert.equal(result.business.length, 1); assert.deepEqual(result.business[0].jobs, last.business.jobs);
  assert.deepEqual(result.business[0].data, last.business.data);
  const r = await service('sendDebuggerCommand', p.engine.view.id, 'Runtime.evaluate', { returnByValue: true,
    expression: `({patched:!!uiRecorder.originEventDispatch,stopped:uiRecorder.isStop,
      witnesses:Object.keys(globalThis).filter(k=>k.startsWith('__solidMiniRecord_')).map(k=>({key:k,state:globalThis[k].state()}))})` });
  assert(!r.exceptionDetails); result.recorder = r.result.value;
  assert(result.recorder.patched && !result.recorder.stopped); assert.equal(result.recorder.witnesses.length, 1);
  assert.deepEqual(result.recorder.witnesses[0].state.messages, []);
  result.targets = JSON.parse(await bounded(mini.evaluate(async () => JSON.stringify(await top.__global__.__messager__.invoke(
    'RENDERER_PROJECT', '13', 'IProxyService', 'getWebContentsSnapshot'))), 'Read current project capacity'));
  result.projects = result.targets.filter(t => t.url.includes('/electron-project.html?')).length;
  for (const key of ['app', 'view', 'ui']) assert.equal(result.targets.find(t => t.id === p.engine[key].id)?.url, p.engine[key].url);
  result.archived = { inputs: Object.keys(p.inputs).length, projectArtifacts: Object.keys(p.project.projectHashes).length };
  result.project = p.project.project; result.ids = ['app', 'view', 'ui'].map(key => p.engine[key].id);
  await verifyHashes(root, result.inputs); result.artifacts = await hashFiles(run.results, ['prepare.mjs']);
  result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
finally {
  mini?.disconnect(); await writeFile(path.join(run.results, 'review.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ directory: run.results, state: result.state, archived: result.archived,
    projects: result.projects, closeRequested: result.closeRequested, error: result.error }));
}
