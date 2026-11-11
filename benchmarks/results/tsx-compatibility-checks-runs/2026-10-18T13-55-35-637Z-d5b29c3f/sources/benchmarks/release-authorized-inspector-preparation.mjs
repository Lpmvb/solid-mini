import assert from 'node:assert/strict';
import { cp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { bounded } from './wechat-appservice.mjs';
import { verifyWeChatBuild } from './shared/wechat-evidence.mjs';
import { runWeChatCli } from './shared/wechat-launch.mjs';
import { requireWeChatCliSuccess, waitForAbsentWeChatTargets } from './shared/wechat-cli-control.mjs';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

// A single user-authorized exception; this is not a general failed-window cleaner.
const source = 'benchmarks/results/inspector-consumers-runs/2026-10-16T13-03-27-102Z-a754668c/probe.json';
const root = process.cwd(), captureSource = process.argv[2];
assert(captureSource);
const run = runPaths(root, 'inspector-authorized-preparation-release'); await reserveRun(run);
const result = { state: 'running', source, captureSource,
  authorization: { date: '2026-10-17', instruction: '关闭并继续', scope: 'Only the previously proposed owned 9550 preparation failure, after archiving and exact identity checks.' },
  limits: 'Explicit exception for one exact preparation failure. Does not authorize releasing any other failed project or changing the original failure result.' };
const save = () => writeFile(path.join(run.results, 'release.json'), JSON.stringify(result, null, 2) + '\n');
let own, relay;
try {
  const p = JSON.parse(await readFile(source)), capture = JSON.parse(await readFile(captureSource));
  assert.equal(p.state, 'failed'); assert.equal(p.port, 9550); assert.deepEqual(p.legs, []);
  assert.equal(p.project.buildId, '20934c48-656c-483e-b52b-2817ca04e59e');
  assert.deepEqual(p.pidsBefore, { app: 87153, view: 87212, ui: 87129 });
  assert.equal(p.runtime, undefined); assert.equal(p.acquisition, undefined); assert.equal(p.submissions, undefined);
  assert.match(p.error, /1 !== 2/); assert.match(p.error, /probe-inspector-consumers\.mjs:86:58/);
  assert.equal(capture.source, source); assert.equal(capture.state, 'complete');
  assert.deepEqual(capture.pidsBefore, p.pidsBefore); assert.deepEqual(capture.pidsAfter, p.pidsBefore);
  assert.equal(capture.handlesReleased, true); assert.equal(capture.dom.rows.length, 0);
  assert.deepEqual(capture.ibReadiness.state, { enabled: false, extend: false, framework: 'glass-easel', select: false });
  await verifyHashes(path.join(path.dirname(source), 'sources'), p.inputs);
  await verifyHashes(path.join(path.dirname(source), 'artifacts'), p.project.projectHashes);
  await verifyHashes(p.project.project, p.project.projectHashes);
  await verifyHashes(root, capture.inputs); await verifyHashes(path.dirname(captureSource), capture.artifacts);
  const script = 'benchmarks/release-authorized-inspector-preparation.mjs';
  result.inputs = await hashFiles(root, [source, captureSource, script, 'benchmarks/wechat-appservice.mjs',
    'benchmarks/shared/wechat-evidence.mjs', 'benchmarks/shared/wechat-launch.mjs',
    'benchmarks/shared/wechat-cli-control.mjs', 'benchmarks/shared/evidence.mjs']);
  await cp(path.dirname(source), path.join(run.results, 'failure-archive'), { recursive: true, errorOnExist: true, force: false });
  await cp(path.dirname(captureSource), path.join(run.results, 'capture-archive'), { recursive: true, errorOnExist: true, force: false });
  await cp(script, path.join(run.results, 'release.mjs'), { errorOnExist: true });
  await verifyHashes(path.join(run.results, 'failure-archive', 'sources'), p.inputs);
  await verifyHashes(path.join(run.results, 'failure-archive', 'artifacts'), p.project.projectHashes);
  result.archived = { inputs: Object.keys(p.inputs).length, projectArtifacts: Object.keys(p.project.projectHashes).length };
  own = await bounded(automator.connect({ wsEndpoint: 'ws://127.0.0.1:9550' }), 'Verify authorized preparation build');
  await verifyWeChatBuild(own, p.project.buildId, bounded); own.disconnect(); own = null;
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
  assert.deepEqual(ids, [63, 67, 62]);
  for (const key of ['app', 'view', 'ui']) assert.deepEqual(result.before.find(t => t.id === p.engine[key].id),
    { id: p.engine[key].id, url: p.engine[key].url, pid: p.pidsBefore[key] });
  assert.equal(new URL(p.engine.ui.url).searchParams.get('projectpath'), p.project.project);
  assert.equal(new URL(p.engine.ui.url).searchParams.get('autoPort'), '9550');
  result.ids = ids; result.project = p.project.project; result.closeRequested = true; await save();
  result.output = requireWeChatCliSuccess(await runWeChatCli(['close', '--project', p.project.project], 'Close authorized 9550 preparation failure')); await save();
  result.after = await witness(await waitForAbsentWeChatTargets(snapshot, ids));
  for (const target of result.before.filter(t => !ids.includes(t.id) && !t.url.startsWith('devtools:')))
    assert.deepEqual(result.after.find(t => t.id === target.id), target);
  const projects = targets => targets.filter(t => t.url.startsWith('file:') && t.url.includes('/electron-project.html?')).length;
  assert.equal(projects(result.after), projects(result.before) - 1);
  result.capacity = { before: projects(result.before), after: projects(result.after) };
  await verifyHashes(root, result.inputs);
  assert.equal(JSON.parse(await readFile(source)).state, 'failed');
  result.artifacts = await hashFiles(run.results, ['release.mjs', 'failure-archive/probe.json', 'capture-archive/capture.json']);
  result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
finally { own?.disconnect(); relay?.disconnect(); await save();
  console.log(JSON.stringify({ directory: run.results, state: result.state, archived: result.archived, capacity: result.capacity, error: result.error })); }
