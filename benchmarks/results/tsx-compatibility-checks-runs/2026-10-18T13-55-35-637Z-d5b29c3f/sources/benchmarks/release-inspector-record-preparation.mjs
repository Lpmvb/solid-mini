import assert from 'node:assert/strict';
import { cp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { bounded } from './wechat-appservice.mjs';
import { verifyWeChatBuild } from './shared/wechat-evidence.mjs';
import { runWeChatCli } from './shared/wechat-launch.mjs';
import { requireWeChatCliSuccess, waitForAbsentWeChatTargets } from './shared/wechat-cli-control.mjs';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

// Only this exact untouched recording preparation can be reviewed; closing requires a new explicit authorization.
const source = 'benchmarks/results/inspector-record-replay-runs/2026-10-17T01-02-22-651Z-6b3ce679/probe.json';
const root = process.cwd(), captureSource = process.argv[2];
const closeAuthorized = process.argv[3] === '--close-authorized', authorization = process.argv[4];
assert(captureSource && (!closeAuthorized || authorization));
const run = runPaths(root, 'inspector-record-preparation-release'); await reserveRun(run);
const result = { state: 'running', source, captureSource,
  action: closeAuthorized ? 'close-authorized' : 'prepare-review',
  authorization: closeAuthorized ? { date: '2026-10-17', instruction: authorization, scope: 'Only the exact owned 9567 recording preparation failure; no recording hook or business has started.' } : null,
  limits: 'Explicit exception for one exact preparation failure. Does not authorize releasing any other failed project or changing the original failure result.' };
const save = () => writeFile(path.join(run.results, 'release.json'), JSON.stringify(result, null, 2) + '\n');
let own, relay;
try {
  const p = JSON.parse(await readFile(source)), capture = JSON.parse(await readFile(captureSource));
  assert.equal(p.state, 'failed'); assert.equal(p.port, 9567); assert.deepEqual(p.steps, []);
  assert.equal(p.project.buildId, 'c72f2c3e-1385-44e1-a7e2-e4f8680d3762');
  assert.deepEqual(p.pidsBefore, { app: 34636, view: 34762, ui: 34612 });
  assert.equal(p.acquisition, undefined); assert.equal(p.installed, undefined); assert.equal(p.pending, undefined);
  assert.deepEqual(p.initialBusiness.jobs, []);
  assert.deepEqual(p.initial, { assertMode: '', framework: 'exparser', patched: false, stopped: false });
  assert.deepEqual(p.initialBusiness.data, { tapCount: 0, inputValue: '', __webviewId__: p.engine.logical.pageId });
  assert.match(p.error, /__webviewId__/); assert.match(p.error, /probe-inspector-record-replay\.mjs:93:61/);
  assert.equal(capture.source, source); assert.equal(capture.state, 'complete');
  assert.deepEqual(capture.pidsBefore, p.pidsBefore); assert.deepEqual(capture.pidsAfter, p.pidsBefore);
  assert.equal(capture.handlesReleased, true); assert.equal(capture.dom.rows.length, 0);
  assert.deepEqual(capture.ibReadiness.state, { enabled: false, extend: false, framework: 'exparser', select: false });
  await verifyHashes(path.join(path.dirname(source), 'sources'), p.inputs);
  await verifyHashes(path.join(path.dirname(source), 'artifacts'), p.project.projectHashes);
  await verifyHashes(p.project.project, p.project.projectHashes);
  await verifyHashes(root, capture.inputs); await verifyHashes(path.dirname(captureSource), capture.artifacts);
  const script = 'benchmarks/release-inspector-record-preparation.mjs';
  result.inputs = await hashFiles(root, [source, captureSource, script, 'benchmarks/wechat-appservice.mjs',
    'benchmarks/shared/wechat-evidence.mjs', 'benchmarks/shared/wechat-launch.mjs',
    'benchmarks/shared/wechat-cli-control.mjs', 'benchmarks/shared/evidence.mjs']);
  await cp(path.dirname(source), path.join(run.results, 'failure-archive'), { recursive: true, errorOnExist: true, force: false });
  await cp(path.dirname(captureSource), path.join(run.results, 'capture-archive'), { recursive: true, errorOnExist: true, force: false });
  await cp(script, path.join(run.results, 'release.mjs'), { errorOnExist: true });
  await verifyHashes(path.join(run.results, 'failure-archive', 'sources'), p.inputs);
  await verifyHashes(path.join(run.results, 'failure-archive', 'artifacts'), p.project.projectHashes);
  result.archived = { inputs: Object.keys(p.inputs).length, projectArtifacts: Object.keys(p.project.projectHashes).length };
  own = await bounded(automator.connect({ wsEndpoint: 'ws://127.0.0.1:9567' }), 'Verify authorized preparation build');
  await verifyWeChatBuild(own, p.project.buildId, bounded);
  result.liveBusiness = JSON.parse(await bounded(own.evaluate(() => {
    const page = getCurrentPages().at(-1);
    return JSON.stringify({ route: page.route, data: page.data, jobs: page.__recordJobs || [] });
  }), 'Read untouched recording preparation'));
  assert.equal(result.liveBusiness.route, p.engine.logical.route);
  assert.deepEqual(result.liveBusiness.data, p.initialBusiness.data); assert.deepEqual(result.liveBusiness.jobs, []);
  const recorder = JSON.parse(await bounded(own.evaluate(async id => JSON.stringify(await top.__global__.__messager__.invoke(
    'RENDERER_PROJECT', '13', 'IWebviewManagerServiceMain', 'sendDebuggerCommand', id, 'Runtime.evaluate', {
      returnByValue: true, expression: "({assertMode:uiRecorder.assertMode,framework:globalThis.__componentFramework__,patched:!!uiRecorder.originEventDispatch,stopped:uiRecorder.isStop})",
    })), p.engine.view.id), 'Read untouched SDK recorder'));
  assert(!recorder.exceptionDetails); result.liveRecorder = recorder.result.value;
  assert.deepEqual(result.liveRecorder, p.initial);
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
  assert.deepEqual(ids, [152, 156, 151]);
  for (const key of ['app', 'view', 'ui']) assert.deepEqual(result.before.find(t => t.id === p.engine[key].id),
    { id: p.engine[key].id, url: p.engine[key].url, pid: p.pidsBefore[key] });
  assert.equal(new URL(p.engine.ui.url).searchParams.get('projectpath'), p.project.project);
  assert.equal(new URL(p.engine.ui.url).searchParams.get('autoPort'), '9567');
  result.ids = ids; result.project = p.project.project; result.closeRequested = closeAuthorized; await save();
  if (closeAuthorized) {
    result.output = requireWeChatCliSuccess(await runWeChatCli(['close', '--project', p.project.project], 'Close authorized 9567 recording preparation failure')); await save();
    result.after = await witness(await waitForAbsentWeChatTargets(snapshot, ids));
    for (const target of result.before.filter(t => !ids.includes(t.id) && !t.url.startsWith('devtools:')))
      assert.deepEqual(result.after.find(t => t.id === target.id), target);
    const projects = targets => targets.filter(t => t.url.startsWith('file:') && t.url.includes('/electron-project.html?')).length;
    assert.equal(projects(result.after), projects(result.before) - 1);
    result.capacity = { before: projects(result.before), after: projects(result.after) };
  } else result.readyForReview = true;
  await verifyHashes(root, result.inputs);
  assert.equal(JSON.parse(await readFile(source)).state, 'failed');
  result.artifacts = await hashFiles(run.results, ['release.mjs', 'failure-archive/probe.json', 'capture-archive/capture.json']);
  result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
finally { own?.disconnect(); relay?.disconnect(); await save();
  console.log(JSON.stringify({ directory: run.results, state: result.state, archived: result.archived, capacity: result.capacity, error: result.error })); }
