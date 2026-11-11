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
const reviewSource = 'benchmarks/results/inspector-input-seed-release-review-runs/2026-10-17T04-23-54-429Z-09584083/review.json';
const script = 'benchmarks/release-authorized-inspector-input-seed-failure.mjs';
assert.equal(process.argv[2], '--close-authorized-9570');
const run = runPaths(root, 'inspector-input-seed-authorized-release'); await reserveRun(run);
const result = { state: 'running', reviewSource, closeRequested: false,
  authorization: { date: '2026-10-17', instruction: '仅关闭 9570 并继续', port: 9570 },
  limits: 'Only the pinned 9570 failed scene. Close ends its lifecycle and preload witnesses; no stop, restore, replay or other project close. Original failed result stays failed.' };
const save = () => writeFile(path.join(run.results, 'release.json'), JSON.stringify(result, null, 2) + '\n');
let own, relay;
try {
  const review = JSON.parse(await readFile(reviewSource));
  assert.equal(review.state, 'complete'); assert.equal(review.closeRequested, false);
  await verifyHashes(root, review.inputs); await verifyHashes(path.dirname(reviewSource), review.artifacts);
  const p = JSON.parse(await readFile(review.source));
  assert.equal(p.state, 'failed'); assert.equal(p.port, 9570); assert.equal(p.pending, 'record-input');
  assert.equal(p.project.buildId, '2aecd6d9-8a61-4119-8868-0aac3de4b357');
  assert.deepEqual(p.pidsBefore, { app: 98806, view: 98886, ui: 98781 });
  assert.deepEqual(review.ids, [170, 173, 169]); assert.equal(p.steps.length, 2);
  assert.equal(review.buildId, p.project.buildId); assert.equal(review.project, p.project.project);
  assert.deepEqual(review.pids, p.pidsBefore);
  assert.equal(review.business[0].jobs.length, 2);
  assert.deepEqual(review.business[0].jobs.map(job => job.patch),
    [{ tapCount: 1 }, { inputValue: 'recorded-value' }]);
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
  own = await bounded(automator.connect({ wsEndpoint: 'ws://127.0.0.1:9570' }), 'Verify exact authorized recording failure');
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
  const key = result.recorder.witnesses[0].key;
  assert.equal(key, review.recorder.witnesses[0].key);
  const { at: liveTime, ...liveState } = result.recorder.witnesses[0].state;
  const { at: reviewedTime, ...reviewedState } = review.recorder.witnesses[0].state;
  assert.deepEqual(liveState, reviewedState); assert.equal(liveState.restored, false);
  const raw = JSON.parse(await bounded(own.evaluate(async (id, handle, key) => JSON.stringify(
    await top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', 'IWebviewManagerServiceMain',
      'sendDebuggerCommand', id, 'Runtime.callFunctionOn', { objectId: handle, returnByValue: true,
        functionDeclaration: 'function(key){return this[key].state()}', arguments: [{ value: key }] })),
    p.engine.view.id, p.acquisition.handle, key), 'Read preserved preload witness'));
  assert(!raw.exceptionDetails); result.messages = raw.result.value;
  assert.deepEqual(result.messages, review.messages); assert.equal(result.messages.restored, false);
  assert.deepEqual(result.messages.errors, []);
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
  assert.equal(new URL(p.engine.ui.url).searchParams.get('autoPort'), '9570');
  result.project = p.project.project; result.ids = ids; result.closeRequested = true; await save();
  result.output = requireWeChatCliSuccess(await runWeChatCli(['close', '--project', p.project.project], 'Close only authorized 9570 recording failure')); await save();
  result.after = await witness(await waitForAbsentWeChatTargets(snapshot, ids));
  for (const target of result.before.filter(t => !ids.includes(t.id) && !t.url.startsWith('devtools:')))
    assert.deepEqual(result.after.find(t => t.id === target.id), target);
  result.removedTargets = result.before.filter(t => !result.after.some(a => a.id === t.id));
  result.addedTargets = result.after.filter(t => !result.before.some(b => b.id === t.id));
  result.targetComparison = 'All other non-devtools targets retain URL and PID. Removed devtools ownership is unproved; every removed target is listed.';
  const projects = targets => targets.filter(t => t.url.startsWith('file:') && t.url.includes('/electron-project.html?')).length;
  result.capacity = { before: projects(result.before), after: projects(result.after) };
  assert.equal(result.capacity.after, result.capacity.before - 1);
  await verifyHashes(root, result.inputs); assert.equal(JSON.parse(await readFile(review.source)).state, 'failed');
  result.artifacts = await hashFiles(run.results, ['release.mjs', 'review-archive/review.json', 'review-archive/failure-archive/probe.json']);
  result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
finally { own?.disconnect(); relay?.disconnect(); await save();
  console.log(JSON.stringify({ directory: run.results, state: result.state, archived: result.archived, capacity: result.capacity, removedTargets: result.removedTargets?.map(t => ({id:t.id,pid:t.pid,devtools:t.url.startsWith('devtools:')})), error: result.error })); }
