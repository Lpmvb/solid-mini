import assert from 'node:assert/strict';
import { cp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { auditInspectorInputCandidate } from './audit-inspector-input-candidate.mjs';
import { bounded } from './wechat-appservice.mjs';
import { verifyWeChatBuild } from './shared/wechat-evidence.mjs';
import { runWeChatCli } from './shared/wechat-launch.mjs';
import { requireWeChatCliSuccess, waitForAbsentWeChatTargets } from './shared/wechat-cli-control.mjs';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), auditSource = path.relative(root, path.resolve(process.argv[2]));
const run = runPaths(root, 'inspector-input-candidate-release'); await reserveRun(run);
const result = { state: 'running', auditSource, closeRequested: false,
  limits: 'Close only this restored, independently audited owned success. No failed scene is changed. Compare all other non-devtools targets and list every removed target; removed devtools ownership is not established.' };
const save = () => writeFile(path.join(run.results, 'release.json'), JSON.stringify(result, null, 2) + '\n');
let own, relay;
try {
  const audit = JSON.parse(await readFile(auditSource)); assert.equal(audit.state, 'complete');
  await verifyHashes(root, audit.inputs); await verifyHashes(path.join(path.dirname(auditSource), 'sources'), audit.inputs);
  const p = JSON.parse(await readFile(audit.source)); assert.deepEqual(auditInspectorInputCandidate(p), audit.contract);
  assert(p.project.project.startsWith(path.join(root, 'benchmarks', '.generated', 'inspector-record-replay') + path.sep));
  assert.deepEqual(audit.pidsBefore, p.pidsBefore); assert.deepEqual(audit.pidsAfter, p.pidsBefore);
  assert(audit.handlesReleased && audit.debuggerStillDisabled);
  await verifyHashes(path.join(path.dirname(audit.source), 'sources'), p.inputs);
  await verifyHashes(path.join(path.dirname(audit.source), 'artifacts'), p.project.projectHashes);
  await verifyHashes(p.project.project, p.project.projectHashes);
  result.inputs = await hashFiles(root, [auditSource, audit.source, 'benchmarks/release-audited-inspector-input-candidate.mjs',
    'benchmarks/audit-inspector-input-candidate.mjs', 'benchmarks/wechat-appservice.mjs', 'benchmarks/shared/wechat-evidence.mjs',
    'benchmarks/shared/wechat-launch.mjs', 'benchmarks/shared/wechat-cli-control.mjs', 'benchmarks/shared/evidence.mjs']);
  await cp('benchmarks/release-audited-inspector-input-candidate.mjs', path.join(run.results, 'release.mjs'), { errorOnExist: true, force: false });
  await cp(path.dirname(auditSource), path.join(run.results, 'audit-archive'), { recursive: true, errorOnExist: true, force: false });
  own = await bounded(automator.connect({ wsEndpoint: `ws://127.0.0.1:${p.port}` }), 'Verify audited input success');
  await verifyWeChatBuild(own, p.project.buildId, bounded);
  result.business = JSON.parse(await bounded(own.evaluate(() => JSON.stringify(getCurrentPages().map(page => ({
    route: page.route, data: page.data, jobs: page.__recordJobs ?? [] })))), 'Verify successful scene business'));
  assert.deepEqual(result.business, audit.liveBusiness);
  const original = audit.liveRecorder;
  const state = JSON.parse(await bounded(own.evaluate(async (id, original) => JSON.stringify(await top.__global__.__messager__.invoke(
    'RENDERER_PROJECT', '13', 'IWebviewManagerServiceMain', 'sendDebuggerCommand', id, 'Runtime.evaluate', {
      returnByValue: true, expression: `({recordEvent:uiRecorder.recordEvent.toString()===${JSON.stringify(original.recordEvent)},
        formatInput:uiRecorder.formatInput.toString()===${JSON.stringify(original.formatInput)},
        ownRecordEvent:Object.hasOwn(uiRecorder,'recordEvent'),ownFormatInput:Object.hasOwn(uiRecorder,'formatInput'),
        patched:!!uiRecorder.originEventDispatch,stopped:uiRecorder.isStop,
        keys:Object.keys(globalThis).filter(k=>k.startsWith('__solidMiniRecord_'))})`,
    })), p.engine.view.id, original), 'Verify successful scene restoration'));
  assert(!state.exceptionDetails); result.restoration = state.result.value;
  assert.deepEqual(result.restoration, { recordEvent: true, formatInput: true, ownRecordEvent: false,
    ownFormatInput: false, patched: false, stopped: false, keys: [] });
  own.disconnect(); own = null;
  relay = await bounded(automator.connect({ wsEndpoint: 'ws://127.0.0.1:9564' }), 'Read release inventory');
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
  for (const key of ['app', 'view', 'ui']) assert.deepEqual(result.before.find(t => t.id === p.engine[key].id),
    { id: p.engine[key].id, url: p.engine[key].url, pid: p.pidsBefore[key] });
  assert.equal(new URL(p.engine.ui.url).searchParams.get('projectpath'), p.project.project);
  assert.equal(new URL(p.engine.ui.url).searchParams.get('autoPort'), String(p.port));
  result.project = p.project.project; result.ids = ids; result.closeRequested = true; await save();
  result.output = requireWeChatCliSuccess(await runWeChatCli(['close', '--project', p.project.project], 'Close restored audited input success')); await save();
  result.after = await witness(await waitForAbsentWeChatTargets(snapshot, ids));
  for (const target of result.before.filter(t => !ids.includes(t.id) && !t.url.startsWith('devtools:')))
    assert.deepEqual(result.after.find(t => t.id === target.id), target);
  result.removedTargets = result.before.filter(t => !result.after.some(a => a.id === t.id));
  result.addedTargets = result.after.filter(t => !result.before.some(b => b.id === t.id));
  const projects = targets => targets.filter(t => t.url.startsWith('file:') && t.url.includes('/electron-project.html?')).length;
  result.capacity = { before: projects(result.before), after: projects(result.after) };
  assert.equal(result.capacity.after, result.capacity.before - 1);
  await verifyHashes(root, result.inputs); result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
finally { own?.disconnect(); relay?.disconnect(); await save();
  console.log(JSON.stringify({ directory: run.results, state: result.state, capacity: result.capacity, error: result.error })); }
