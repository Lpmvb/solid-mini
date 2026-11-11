import assert from 'node:assert/strict';
import { cp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { auditInspectorRouteLifecycle } from './audit-inspector-route-lifecycle.mjs';
import { bounded } from './wechat-appservice.mjs';
import { verifyWeChatBuild } from './shared/wechat-evidence.mjs';
import { runWeChatCli } from './shared/wechat-launch.mjs';
import { requireWeChatCliSuccess, waitForAbsentWeChatTargets } from './shared/wechat-cli-control.mjs';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), auditSource = path.relative(root, path.resolve(process.argv[2]));
const run = runPaths(root, 'inspector-route-lifecycle-release'); await reserveRun(run);
const result = { state: 'running', auditSource, closeRequested: false,
  limits: 'Release only the restored, independently audited owned two-page success. Both views must exit; every other non-devtools target/URL/PID stays unchanged. No failed fixture is changed.' };
const save = () => writeFile(path.join(run.results, 'release.json'), JSON.stringify(result, null, 2) + '\n');
let own, relay;
try {
  const audit = JSON.parse(await readFile(auditSource)); assert.equal(audit.state, 'complete');
  await verifyHashes(root, audit.inputs); await verifyHashes(path.join(path.dirname(auditSource), 'sources'), audit.inputs);
  const p = JSON.parse(await readFile(audit.source));
  assert.deepEqual(auditInspectorRouteLifecycle(p), audit.contract);
  assert(p.project.project.startsWith(path.join(root, 'benchmarks/.generated/inspector-route-lifecycle') + path.sep));
  await verifyHashes(root, p.inputs); await verifyHashes(path.join(path.dirname(audit.source), 'sources'), p.inputs);
  await verifyHashes(path.join(path.dirname(audit.source), 'artifacts'), p.project.projectHashes);
  await verifyHashes(p.project.project, p.project.projectHashes);
  const script = 'benchmarks/release-audited-inspector-route-lifecycle.mjs';
  result.inputs = await hashFiles(root, [auditSource, audit.source, script, ...Object.keys(audit.inputs),
    'benchmarks/shared/wechat-launch.mjs', 'benchmarks/shared/wechat-cli-control.mjs']);
  await cp(script, path.join(run.results, 'release.mjs'), { errorOnExist: true, force: false });
  await cp(path.dirname(auditSource), path.join(run.results, 'audit-archive'), { recursive: true, errorOnExist: true, force: false });
  own = await bounded(automator.connect({ wsEndpoint: `ws://127.0.0.1:${p.port}` }), 'Verify audited lifecycle success');
  await verifyWeChatBuild(own, p.project.buildId, bounded);
  result.business = JSON.parse(await bounded(own.evaluate(() => JSON.stringify(getCurrentPages().map(page => ({
    route: page.route, data: page.data, jobs: page.__recordJobs })))), 'Verify both restored pages'));
  assert.deepEqual(result.business, audit.liveBusiness);
  const invoke = async (mini, name, method, ...args) => JSON.parse(await bounded(mini.evaluate(async (name, method, args) =>
    JSON.stringify({ value: await top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', name, method, ...args) }), name, method, args), method)).value;
  result.documents = [];
  for (const d of p.documents) {
    const live = await invoke(own, 'IWebviewManagerServiceMain', 'sendDebuggerCommand', d.engine.view.id, 'Runtime.evaluate', {
      expression: `({keys:Object.keys(globalThis).filter(k=>k.startsWith('__solidMiniLifecycle_')),
        patched:!!uiRecorder.originEventDispatch,stopped:uiRecorder.isStop,tap:document.getElementById('record-tap').textContent})`, returnByValue: true });
    assert(!live.exceptionDetails); assert.deepEqual(live.result.value, d.final); result.documents.push(live.result.value);
  }
  own.disconnect(); own = null;
  relay = await bounded(automator.connect({ wsEndpoint: 'ws://127.0.0.1:9564' }), 'Observe lifecycle release');
  const service = (name, method, ...args) => invoke(relay, name, method, ...args);
  const snapshot = () => service('IProxyService', 'getWebContentsSnapshot');
  const witness = async targets => Promise.all(targets.map(async t => ({ id: t.id, url: t.url,
    pid: await service('IWebviewManagerServiceMain', 'getProcessId', t.id) })));
  result.before = await witness(await snapshot());
  const targets = [...new Map(p.documents.flatMap(d => ['app', 'view', 'ui'].map(k =>
    [d.engine[k].id, { id: d.engine[k].id, url: d.engine[k].url, pid: d.pids[k] }]))).values()];
  for (const target of targets) assert.deepEqual(result.before.find(t => t.id === target.id), target);
  const ui = new URL(p.documents[0].engine.ui.url);
  assert.equal(ui.searchParams.get('projectpath'), p.project.project); assert.equal(ui.searchParams.get('autoPort'), String(p.port));
  result.project = p.project.project; result.ids = targets.map(t => t.id); result.closeRequested = true; await save();
  result.output = requireWeChatCliSuccess(await runWeChatCli(['close', '--project', p.project.project], 'Release audited lifecycle success')); await save();
  result.after = await witness(await waitForAbsentWeChatTargets(snapshot, result.ids));
  for (const t of result.before.filter(t => !result.ids.includes(t.id) && !t.url.startsWith('devtools:')))
    assert.deepEqual(result.after.find(a => a.id === t.id), t);
  result.removedTargets = result.before.filter(t => !result.after.some(a => a.id === t.id));
  const projects = targets => targets.filter(t => t.url.startsWith('file:') && t.url.includes('/electron-project.html?')).length;
  result.capacity = { before: projects(result.before), after: projects(result.after) };
  assert.equal(result.capacity.after, result.capacity.before - 1);
  await verifyHashes(root, result.inputs); result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
finally { own?.disconnect(); relay?.disconnect(); await save();
  console.log(JSON.stringify({ directory: run.results, state: result.state, capacity: result.capacity, error: result.error })); }
