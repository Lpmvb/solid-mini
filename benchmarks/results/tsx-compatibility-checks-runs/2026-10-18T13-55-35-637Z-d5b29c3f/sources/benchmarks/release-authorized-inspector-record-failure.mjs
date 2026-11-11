import assert from 'node:assert/strict';
import { cp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { bounded } from './wechat-appservice.mjs';
import { verifyWeChatBuild } from './shared/wechat-evidence.mjs';
import { runWeChatCli } from './shared/wechat-launch.mjs';
import { requireWeChatCliSuccess, waitForAbsentWeChatTargets } from './shared/wechat-cli-control.mjs';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd();
const reviewSource = 'benchmarks/results/inspector-record-release-review-runs/2026-10-17T01-22-01-679Z-6e038764/review.json';
const script = 'benchmarks/release-authorized-inspector-record-failure.mjs';
assert.equal(process.argv[2], '--close-authorized-9568');
const run = runPaths(root, 'inspector-record-authorized-release'); await reserveRun(run);
const result = { state: 'running', reviewSource, closeRequested: false,
  authorization: { date: '2026-10-17', instruction: '仅关闭 9568 并继续', port: 9568 },
  limits: 'Only the pinned 9568 failed scene. Close ends its recording hook; no stop, restore, replay or other project close. Original failed result stays failed.' };
const save = () => writeFile(path.join(run.results, 'release.json'), JSON.stringify(result, null, 2) + '\n');
let own, relay;
try {
  const review = JSON.parse(await readFile(reviewSource));
  assert.equal(review.state, 'complete'); assert.equal(review.closeRequested, false);
  await verifyHashes(root, review.inputs); await verifyHashes(path.dirname(reviewSource), review.artifacts);
  const p = JSON.parse(await readFile(review.source));
  assert.equal(p.state, 'failed'); assert.equal(p.port, 9568); assert.equal(p.pending, 'record-tap');
  assert.equal(p.project.buildId, 'f08a444d-42b5-48a7-b129-83d4960d4f49');
  assert.deepEqual(p.pidsBefore, { app: 44649, view: 44740, ui: 44608 });
  assert.deepEqual(review.ids, [158, 161, 157]); assert.equal(p.steps.length, 1);
  assert.equal(p.steps[0].polls.length, 126);
  assert.deepEqual(review.business[0].jobs, [{ id: 0, state: 'complete', type: 'tap', target: 'record-tap', patch: { tapCount: 1 } }]);
  assert.deepEqual(review.business[0].data, { tapCount: 1, inputValue: '', __webviewId__: 4 });
  for (const base of [path.dirname(review.source), path.join(path.dirname(reviewSource), 'failure-archive')]) {
    await verifyHashes(path.join(base, 'sources'), p.inputs);
    await verifyHashes(path.join(base, 'artifacts'), p.project.projectHashes);
  }
  await verifyHashes(p.project.project, p.project.projectHashes);
  result.inputs = await hashFiles(root, [script, reviewSource, review.source, 'benchmarks/wechat-appservice.mjs',
    'benchmarks/shared/wechat-evidence.mjs', 'benchmarks/shared/wechat-launch.mjs',
    'benchmarks/shared/wechat-cli-control.mjs', 'benchmarks/shared/evidence.mjs']);
  await cp(path.dirname(reviewSource), path.join(run.results, 'review-archive'), { recursive: true, errorOnExist: true, force: false });
  await cp(script, path.join(run.results, 'release.mjs'), { errorOnExist: true, force: false });
  await verifyHashes(path.join(run.results, 'review-archive', 'failure-archive', 'sources'), p.inputs);
  await verifyHashes(path.join(run.results, 'review-archive', 'failure-archive', 'artifacts'), p.project.projectHashes);
  result.archived = { inputs: Object.keys(p.inputs).length, projectArtifacts: Object.keys(p.project.projectHashes).length };
  own = await bounded(automator.connect({ wsEndpoint: 'ws://127.0.0.1:9568' }), 'Verify exact authorized recording failure');
  await verifyWeChatBuild(own, p.project.buildId, bounded);
  result.business = JSON.parse(await bounded(own.evaluate(() => JSON.stringify(getCurrentPages().map(page => ({
    route: page.route, data: page.data, jobs: page.__recordJobs ?? [] })))), 'Read preserved recording business'));
  assert.deepEqual(result.business, review.business);
  const recorder = JSON.parse(await bounded(own.evaluate(async id => JSON.stringify(await top.__global__.__messager__.invoke(
    'RENDERER_PROJECT', '13', 'IWebviewManagerServiceMain', 'sendDebuggerCommand', id, 'Runtime.evaluate', {
      returnByValue: true, expression: `({patched:!!uiRecorder.originEventDispatch,stopped:uiRecorder.isStop,
        witnesses:Object.keys(globalThis).filter(k=>k.startsWith('__solidMiniRecord_')).map(k=>({key:k,state:globalThis[k].state()}))})`,
    })), p.engine.view.id), 'Read preserved recorder'));
  assert(!recorder.exceptionDetails); result.recorder = recorder.result.value;
  assert(result.recorder.patched && !result.recorder.stopped); assert.equal(result.recorder.witnesses.length, 1);
  assert.equal(result.recorder.witnesses[0].key, review.recorder.witnesses[0].key);
  assert.deepEqual(result.recorder.witnesses[0].state.messages, []);
  assert.equal(result.recorder.witnesses[0].state.restored, false);
  own.disconnect(); own = null;
  relay = await bounded(automator.connect({ wsEndpoint: 'ws://127.0.0.1:9564' }), 'Connect independent release relay');
  const service = async (name, method, ...args) => JSON.parse(await bounded(relay.evaluate(async (name, method, args) =>
    JSON.stringify({ value: await top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', name, method, ...args) }), name, method, args), method)).value;
  const snapshot = () => service('IProxyService', 'getWebContentsSnapshot');
  const witness = async targets => {
    const rows = [];
    for (const t of targets) rows.push({ id: t.id, url: t.url, pid: await service('IWebviewManagerServiceMain', 'getProcessId', t.id) });
    return rows;
  };
  result.before = await witness(await snapshot());
  const ids = ['app', 'view', 'ui'].map(k => p.engine[k].id);
  assert.deepEqual(ids, review.ids);
  for (const key of ['app', 'view', 'ui']) assert.deepEqual(result.before.find(t => t.id === p.engine[key].id),
    { id: p.engine[key].id, url: p.engine[key].url, pid: p.pidsBefore[key] });
  assert.equal(new URL(p.engine.ui.url).searchParams.get('projectpath'), p.project.project);
  assert.equal(new URL(p.engine.ui.url).searchParams.get('autoPort'), '9568');
  result.project = p.project.project; result.ids = ids; result.closeRequested = true; await save();
  result.output = requireWeChatCliSuccess(await runWeChatCli(['close', '--project', p.project.project], 'Close only authorized 9568 recording failure')); await save();
  result.after = await witness(await waitForAbsentWeChatTargets(snapshot, ids));
  for (const target of result.before.filter(t => !ids.includes(t.id) && !t.url.startsWith('devtools:')))
    assert.deepEqual(result.after.find(t => t.id === target.id), target);
  const projects = targets => targets.filter(t => t.url.startsWith('file:') && t.url.includes('/electron-project.html?')).length;
  result.capacity = { before: projects(result.before), after: projects(result.after) };
  assert.equal(result.capacity.after, result.capacity.before - 1);
  await verifyHashes(root, result.inputs); assert.equal(JSON.parse(await readFile(review.source)).state, 'failed');
  result.artifacts = await hashFiles(run.results, ['release.mjs', 'review-archive/review.json', 'review-archive/failure-archive/probe.json']);
  result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
finally { own?.disconnect(); relay?.disconnect(); await save();
  console.log(JSON.stringify({ directory: run.results, state: result.state, archived: result.archived, capacity: result.capacity, error: result.error })); }
