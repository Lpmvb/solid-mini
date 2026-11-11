import assert from 'node:assert/strict';
import { cp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { bounded } from './wechat-appservice.mjs';
import { verifyWeChatBuild } from './shared/wechat-evidence.mjs';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd();
const auditSource = path.relative(root, path.resolve(process.argv[2]));
const script = 'benchmarks/prepare-inspector-input-seed-release.mjs';
const run = runPaths(root, 'inspector-input-seed-release-review'); await reserveRun(run);
const result = { state: 'running', action: 'prepare-review', auditSource, closeRequested: false,
  limits: 'Read-only archive and live review of the exact failed 9570 input replay. SDK recording remains active with lifecycle and preload message witnesses. Closing would end this scene. No command, event, restoration, close or retry. Any later close needs explicit authorization for this scene.' };
let mini;
try {
  const audit = JSON.parse(await readFile(auditSource)); assert.equal(audit.state, 'complete');
  await verifyHashes(root, audit.inputs); await verifyHashes(path.join(path.dirname(auditSource), 'sources'), audit.inputs);
  const p = JSON.parse(await readFile(audit.source)), capture = JSON.parse(await readFile(audit.captureSource));
  assert.equal(p.state, 'failed'); assert.equal(p.pending, 'record-input'); assert.equal(p.port, 9570);
  assert.deepEqual(p.pidsBefore, { app: 98806, view: 98886, ui: 98781 });
  result.source = audit.source; result.captureSource = audit.captureSource;
  await verifyHashes(path.join(path.dirname(audit.source), 'sources'), p.inputs);
  await verifyHashes(path.join(path.dirname(audit.source), 'artifacts'), p.project.projectHashes);
  await verifyHashes(p.project.project, p.project.projectHashes);
  result.inputs = await hashFiles(root, [script, auditSource, audit.source, audit.captureSource,
    'benchmarks/wechat-appservice.mjs', 'benchmarks/shared/wechat-evidence.mjs', 'benchmarks/shared/evidence.mjs']);
  await cp(path.dirname(audit.source), path.join(run.results, 'failure-archive'), { recursive: true, errorOnExist: true, force: false });
  await cp(path.dirname(audit.captureSource), path.join(run.results, 'capture-archive'), { recursive: true, errorOnExist: true, force: false });
  await cp(path.dirname(auditSource), path.join(run.results, 'audit-archive'), { recursive: true, errorOnExist: true, force: false });
  await cp(script, path.join(run.results, 'prepare.mjs'), { errorOnExist: true, force: false });
  await verifyHashes(path.join(run.results, 'failure-archive', 'sources'), p.inputs);
  await verifyHashes(path.join(run.results, 'failure-archive', 'artifacts'), p.project.projectHashes);
  mini = await bounded(automator.connect({ wsEndpoint: 'ws://127.0.0.1:9570' }), 'Read exact input replay failure');
  await verifyWeChatBuild(mini, p.project.buildId, bounded);
  const service = async (method, ...args) => JSON.parse(await bounded(mini.evaluate(async (method, args) =>
    JSON.stringify({ value: await top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', 'IWebviewManagerServiceMain', method, ...args) }), method, args), method)).value;
  result.pids = Object.fromEntries(await Promise.all(['app', 'view', 'ui'].map(async key =>
    [key, await service('getProcessId', p.engine[key].id)])));
  assert.deepEqual(result.pids, p.pidsBefore);
  result.business = JSON.parse(await bounded(mini.evaluate(() => JSON.stringify(getCurrentPages().map(page => ({
    data: page.data, jobs: page.__recordJobs ?? [], route: page.route })))), 'Read preserved input replay business'));
  assert.deepEqual(result.business, capture.business);
  const life = await service('sendDebuggerCommand', p.engine.view.id, 'Runtime.evaluate', { returnByValue: true,
    expression: `({stopped:uiRecorder.isStop,patched:!!uiRecorder.originEventDispatch,
      witnesses:Object.keys(globalThis).filter(k=>k.startsWith('__solidMiniRecord_')).map(key=>({key,state:globalThis[key].state()}))})` });
  assert(!life.exceptionDetails); result.recorder = life.result.value;
  assert(!result.recorder.stopped && result.recorder.patched); assert.equal(result.recorder.witnesses.length, 1);
  const key = result.recorder.witnesses[0].key;
  assert.equal(key, capture.input.witnesses[0].key); assert.equal(result.recorder.witnesses[0].state.restored, false);
  const raw = await service('sendDebuggerCommand', p.engine.view.id, 'Runtime.callFunctionOn', {
    objectId: p.acquisition.handle, returnByValue: true, functionDeclaration: 'function(key){return this[key].state()}',
    arguments: [{ value: key }],
  });
  assert(!raw.exceptionDetails); result.messages = raw.result.value; assert.deepEqual(result.messages, capture.messages);
  result.targets = JSON.parse(await bounded(mini.evaluate(async () => JSON.stringify(await top.__global__.__messager__.invoke(
    'RENDERER_PROJECT', '13', 'IProxyService', 'getWebContentsSnapshot'))), 'Read input failure capacity'));
  for (const k of ['app', 'view', 'ui']) assert.equal(result.targets.find(t => t.id === p.engine[k].id)?.url, p.engine[k].url);
  result.projects = result.targets.filter(t => t.url.includes('/electron-project.html?')).length;
  result.project = p.project.project; result.buildId = p.project.buildId;
  result.ids = ['app', 'view', 'ui'].map(k => p.engine[k].id);
  result.archived = { inputs: Object.keys(p.inputs).length, projectArtifacts: Object.keys(p.project.projectHashes).length };
  await verifyHashes(root, result.inputs); result.artifacts = await hashFiles(run.results, ['prepare.mjs', 'failure-archive/probe.json', 'capture-archive/capture.json', 'audit-archive/audit.json']);
  result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
finally { mini?.disconnect(); await writeFile(path.join(run.results, 'review.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ directory: run.results, state: result.state, archived: result.archived, projects: result.projects, closeRequested: result.closeRequested, error: result.error })); }
