import assert from 'node:assert/strict';
import { cp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { bounded } from './wechat-appservice.mjs';
import { verifyWeChatBuild } from './shared/wechat-evidence.mjs';
import { runWeChatCli } from './shared/wechat-launch.mjs';
import { requireWeChatCliSuccess, waitForAbsentWeChatTargets } from './shared/wechat-cli-control.mjs';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), [source, auditSource] = process.argv.slice(2), relayPort = Number(process.argv[4]);
assert(source && auditSource && Number.isInteger(relayPort));
const run = runPaths(root, 'inspector-consumers-release'); await reserveRun(run);
const result = { state: 'running', source, auditSource, relayPort,
  limits: 'Close only the restored and independently audited owned consumer success after exact build, input, artifact and PID checks. Other project targets and PIDs must remain unchanged. No failed project is closed or restarted.' };
const save = () => writeFile(path.join(run.results, 'release.json'), JSON.stringify(result, null, 2) + '\n');
let mini, own;
try {
  const p = JSON.parse(await readFile(source)), audit = JSON.parse(await readFile(auditSource));
  assert.equal(p.state, 'complete'); assert.equal(audit.state, 'complete');
  const route = Array.isArray(audit.legs) && audit.sources?.includes(source);
  assert.equal(route ? audit.legs.at(-1).source : audit.source, source);
  const callback = Array.isArray(p.steps);
  if (p.performanceOnly) {
    assert.equal(audit.projects.length, 1); assert.equal(audit.projects[0].buildId, p.project.buildId);
    assert.equal(audit.projects[0].jobs, 192); assert.equal(audit.formalSamples, 144);
  }
  const childList = !route && Array.isArray(audit.replay) && audit.arm === p.arm;
  if (childList) {
    assert.equal(p.checks.length, 42); assert.equal(audit.replay.length, 42);
    assert.equal(p.viewListenerSource, null); assert.equal(p.listenerBindingSource, null);
    assert.equal(p.restored.restored, true); assert.deepEqual(p.exceptions, []);
    assert.deepEqual(p.recoveries, []); assert.deepEqual(p.pidsAfter, p.pidsBefore);
    for (const key of ['renderRequest', 'queueTiming', 'viewRender', 'backendRender', 'pseudoQuery', 'nativeStyle', 'pseudoReply']) {
      assert.equal(p[key + 'Restored'].restored, true);
      assert.equal(p[key + 'Restored'].errors, 0);
      if ('pending' in p[key + 'Restored']) assert.equal(p[key + 'Restored'].pending, 0);
    }
    assert.equal(p.restored.attributeProbe.restored, true);
    assert.equal(p.restored.attributeProbe.failures, 0);
    assert.equal(p.restored.attributeProbe.cache.pendingDocuments, 0);
  } else if (route) {
    assert.equal(p.checks.length, 42); assert.equal(p.viewListenerRestored.restored, true);
    assert.equal(p.restored.restored, true); assert(p.viewListenerHandlesReleased && p.viewListenerFinalDebuggerDisabled);
    assert.deepEqual(p.exceptions, []); assert.equal(p.recoveries.length, 0);
    assert.equal(p.project.buildId, audit.project.buildId); assert.deepEqual(p.pidsAfter, audit.project.pids);
  } else if (callback) {
    assert.equal(audit.steps, p.steps.length); assert([2, 3].includes(audit.steps)); assert.deepEqual(p.exceptions, []);
    const labels = p.steps.length === 3 ? ['before-discovery', 'leaf-before-discovery', 'after-discovery'] : ['before-discovery', 'after-discovery'];
    assert.deepEqual(p.steps.map(s => [s.label, s.complete]), labels.map(l => [l, true]));
    assert.equal(p.steps.at(-1).data.rows.length, 0);
  } else {
  assert.deepEqual(p.legs.map(l => l.routed), p.performanceOnly
    ? (p.reverseOrder ? [true, false, false, true] : [false, true, true, false]) : [false, true, false]);
  assert(p.legs.every(l => l.restored.restored && l.restored.activeCalls === 0));
  assert(p.handlesReleased && p.finalDebuggerDisabled && p.sinkRemoved); assert.equal(p.final.rows.length, 0);
  }
  await verifyHashes(path.join(path.dirname(source), 'sources'), p.inputs); await verifyHashes(root, audit.inputs);
  if (p.artifacts) await verifyHashes(path.dirname(source), p.artifacts);
  await verifyHashes(path.dirname(auditSource), audit.artifacts);
  await verifyHashes(p.project.project, p.project.projectHashes);
  await verifyHashes(path.join(path.dirname(source), 'artifacts'), p.project.projectHashes);
  result.inputs = await hashFiles(root, [source, auditSource, 'benchmarks/release-audited-inspector-consumers.mjs',
    'benchmarks/wechat-appservice.mjs', 'benchmarks/shared/wechat-evidence.mjs', 'benchmarks/shared/wechat-launch.mjs',
    'benchmarks/shared/wechat-cli-control.mjs', 'benchmarks/shared/evidence.mjs']);
  await cp('benchmarks/release-audited-inspector-consumers.mjs', path.join(run.results, 'release.mjs'), { errorOnExist: true });
  own = await bounded(automator.connect({ wsEndpoint: `ws://127.0.0.1:${p.port}` }), 'Verify successful consumer build');
  await verifyWeChatBuild(own, p.project.buildId, bounded);
  if (childList) result.livePage = JSON.parse(await bounded(own.evaluate(() => {
    const page = getCurrentPages().at(-1);
    return JSON.stringify({ route: page.route, pending: page.__window.pending, data: page.data });
  }), 'Read successful child-list public page'));
  own.disconnect(); own = null;
  mini = await bounded(automator.connect({ wsEndpoint: `ws://127.0.0.1:${relayPort}` }), 'Connect release relay');
  const service = async (name, method, ...args) => JSON.parse(await bounded(mini.evaluate(async (name, method, args) =>
    JSON.stringify({ value: await top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', name, method, ...args) }), name, method, args), method)).value;
  const snapshot = () => service('IProxyService', 'getWebContentsSnapshot');
  const witness = async targets => {
    const rows = [];
    for (const t of targets) rows.push({ id: t.id, url: t.url, pid: await service('IWebviewManagerServiceMain', 'getProcessId', t.id) });
    return rows;
  };
  result.before = await witness(await snapshot()); const ids = ['app', 'view', 'ui'].map(k => p.engine[k].id);
  for (const key of ['app', 'view', 'ui']) {
    const live = result.before.find(t => t.id === p.engine[key].id); assert(live?.pid > 0);
    assert.deepEqual(result.before.find(t => t.id === p.engine[key].id),
      { id: p.engine[key].id, url: p.engine[key].url, pid: callback ? live.pid : p.pidsAfter[key] });
  }
  result.historicalPidsAvailable = !callback;
  assert.equal(new URL(p.engine.ui.url).searchParams.get('projectpath'), p.project.project);
  if (childList) {
    const evaluate = async (id, expression, contextId) => {
      const out = await service('IWebviewManagerServiceMain', 'sendDebuggerCommand', id, 'Runtime.evaluate',
        { expression, ...(contextId ? { contextId } : {}), returnByValue: true });
      assert(!out.exceptionDetails, JSON.stringify(out.exceptionDetails)); return out.result.value;
    };
    result.liveApp = await evaluate(p.engine.app.id, `(()=>{
      const a=__inspectee__._inspectee.adapters,t=a.DOM.tree;
      return {
        owners:Reflect.ownKeys(globalThis).filter(k=>typeof k==='string'&&k.startsWith('__solidMini')),
        dom:a.DOM.enabled,exparser:a.Exparser.enabled,observation:t._enableObservation,
        shared:a.DOM.tree===a.Exparser.tree,observers:t._rootObservers.length,roots:t.roots.length};})()`, p.engine.context.id);
    result.liveView = await evaluate(p.engine.view.id, `({rows:document.querySelectorAll('.window-row').length,
      owners:Reflect.ownKeys(globalThis).filter(k=>typeof k==='string'&&k.startsWith('__solidMini'))})`);
    assert.equal(result.livePage.route, p.engine.current.route); assert.equal(result.livePage.pending, 0);
    assert.deepEqual(result.liveApp.owners, []); assert.deepEqual(result.liveView.owners, []);
    assert.equal(result.liveView.rows, 0); assert.equal(result.liveApp.shared, true);
    for (const key of ['dom', 'exparser', 'observation', 'observers', 'roots'])
      assert.equal(result.liveApp[key], p.restored[key]);
    assert(Array.isArray(result.livePage.data.listData)); assert.equal(result.livePage.data.listData.length, 0);
    result.liveReviewComplete = true; await save();
  }
  result.project = p.project.project; result.ids = ids; result.closeRequested = true; await save();
  result.output = requireWeChatCliSuccess(await runWeChatCli(['close', '--project', p.project.project], 'Close audited consumer success')); await save();
  result.after = await witness(await waitForAbsentWeChatTargets(snapshot, ids));
  for (const t of result.before.filter(t => !ids.includes(t.id) && !t.url.startsWith('devtools:')))
    assert.deepEqual(result.after.find(a => a.id === t.id), t);
  await verifyHashes(root, result.inputs); result.artifacts = await hashFiles(run.results, ['release.mjs']);
  result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
finally { own?.disconnect(); mini?.disconnect(); await save();
  console.log(JSON.stringify({ directory: run.results, state: result.state, error: result.error })); }
