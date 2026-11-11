import assert from 'node:assert/strict';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import automator from 'miniprogram-automator';
import { auditInspectorRecordRoute } from './inspector-record-route.mjs';
import { bounded } from './wechat-appservice.mjs';
import { verifyWeChatBuild } from './shared/wechat-evidence.mjs';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

export function auditInspectorRouteLifecycle(p) {
  assert.equal(p.state, 'complete'); assert.deepEqual(p.exceptions, []); assert.equal(p.navigationRequested, true);
  assert.deepEqual(p.documents.map(d => d.routeName), ['pages/flat-local/index', 'pages/route-next/index']);
  const expectedHashes = ['a24f76aae046edfa52ada63ce7805ef2497d6f9ec88941456483a3c971da331b',
    'a86494e7ef6657f0624424eaff0384b8b1ef93df87ef7e68e17d0b895996203b', 'e804cf9f7e53df29a1ab88b133fc401434e8f52805b533a97add505db52b2721'].sort();
  const contracts = p.documents.map(d => {
    assert(d.handlesReleased && d.finalDebuggerDisabled && d.document.connected);
    assert(!d.document.patched && !d.document.stopped);
    assert.equal(d.engine.current.route, d.routeName); assert.equal(d.engine.logical.route, d.routeName);
    assert.equal(d.engine.logical.framework, 'exparser'); assert.equal(d.engine.nativeView.framework, 'exparser');
    assert(Object.values(d.pids).every(pid => Number.isInteger(pid) && pid > 0));
    assert(d.discovery.disabled && d.discovery.disposed);
    assert.deepEqual(d.discovery.scripts.map(s => s.sha256).sort(), expectedHashes);
    assert.deepEqual(d.acquisition.errors, []); assert(d.acquisition.sourceMatched && d.acquisition.initialDebuggerDisabled);
    for (const field of ['breakpointRemoved', 'debuggerRestoredDisabled', 'subscriptionDisposed']) assert(d.acquisition.cleanup[field]);
    assert(d.polls.length > 0);
    const expectedJob = { id: 0, state: 'complete', type: 'tap', target: 'record-tap', patch: { tapCount: 1 } };
    for (const poll of d.polls) {
      assert.equal(poll.business.jobs.length, 1);
      const job = poll.business.jobs[0]; assert(['pending', 'complete'].includes(job.state));
      assert.deepEqual({ ...job, state: 'complete' }, expectedJob);
      assert.equal(poll.dom.input, ''); assert(['taps:0', 'taps:1'].includes(poll.dom.tap));
    }
    assert.deepEqual(d.polls.at(-1).business, { jobs: [expectedJob], data: { tapCount: 1, inputValue: '', __webviewId__: d.engine.logical.pageId } });
    assert.deepEqual(d.polls.at(-1).dom, { tap: 'taps:1', input: '' });
    const contract = auditInspectorRecordRoute(d.route, d.polls.map(poll => poll.route));
    assert.deepEqual(contract, d.contract);
    const o = d.ownership;
    assert(o.foreignUntouched && o.ownedMutationRestored && !o.candidateRestoredForeignState);
    assert.equal(o.forwardedRetainedCalls, 2);
    assert.equal(o.stopped.reason, 'ownership-changed'); assert.equal(o.stopped.enabled, false); assert.equal(o.stopped.restored, false);
    assert.equal(o.stopped.calls, 1); assert.equal(o.stopped.originalCalls, 1); assert.equal(o.stopped.skipped, 0);
    assert.equal(o.stopped.activeCalls, 0); assert.equal(o.stopped.failures, 0); assert.equal(o.stopped.pendingRestore, false);
    assert.equal(o.stopped.publisherSlot, d.route.publisherSlot); assert.deepEqual(o.retained, o.stopped);
    assert.deepEqual(d.final, { keys: [], patched: false, stopped: false, tap: 'taps:1' });
    for (const key of ['app', 'view', 'ui']) assert.deepEqual(p.targetsAfter.find(t => t.id === d.engine[key].id),
      { id: d.engine[key].id, url: d.engine[key].url, pid: d.pids[key] });
    return contract;
  });
  const [a, b] = p.documents;
  assert.notEqual(a.engine.logical.pageId, b.engine.logical.pageId);
  assert.notEqual(a.document.url, b.document.url);
  assert(a.document.timeOrigin !== b.document.timeOrigin || a.engine.view.id !== b.engine.view.id);
  for (const key of ['app', 'ui']) { assert.equal(a.engine[key].id, b.engine[key].id); assert.equal(a.pids[key], b.pids[key]); }
  for (const target of p.targetsBefore.filter(t => !t.url.startsWith('devtools:'))) assert.deepEqual(p.targetsAfter.find(t => t.id === target.id), target);
  assert.deepEqual(p.business, p.documents.map(d => ({ route: d.routeName, ...d.polls.at(-1).business })));
  return { documents: 2, freshBindings: contracts.reduce((n, c) => n + c.bindings, 0),
    explicitRestoreBeforeNavigation: true, ownershipLossChecks: 2, automaticNavigationCleanup: false,
    stablePerformanceVerified: false };
}

async function main() {
  const root = process.cwd(), source = path.relative(root, path.resolve(process.argv[2]));
  const run = runPaths(root, 'inspector-route-lifecycle-audit'); await reserveRun(run);
  const result = { state: 'running', source, limits: 'Independent sealed two-page evidence and readonly live PID/business/cleanup audit. Explicit deactivation before navigation only; no automatic lifecycle or performance claim.' };
  let mini;
  try {
    const p = JSON.parse(await readFile(source)); result.contract = auditInspectorRouteLifecycle(p);
    await verifyHashes(path.join(path.dirname(source), 'sources'), p.inputs);
    await verifyHashes(path.join(path.dirname(source), 'artifacts'), p.project.projectHashes);
    await verifyHashes(p.project.project, p.project.projectHashes);
    mini = await bounded(automator.connect({ wsEndpoint: `ws://127.0.0.1:${p.port}` }), 'Read successful lifecycle fixture');
    await verifyWeChatBuild(mini, p.project.buildId, bounded);
    result.liveBusiness = JSON.parse(await bounded(mini.evaluate(() => JSON.stringify(getCurrentPages().map(p => ({ route: p.route, data: p.data, jobs: p.__recordJobs })))), 'Read two-page business'));
    assert.deepEqual(result.liveBusiness, p.business);
    const invoke = async (name, method, ...args) => JSON.parse(await bounded(mini.evaluate(async (name, method, args) =>
      JSON.stringify({ value: await top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', name, method, ...args) }), name, method, args), method)).value;
    result.liveDocuments = [];
    for (const d of p.documents) {
      const live = await invoke('IWebviewManagerServiceMain', 'sendDebuggerCommand', d.engine.view.id, 'Runtime.evaluate', {
        expression: `({keys:Object.keys(globalThis).filter(k=>k.startsWith('__solidMiniLifecycle_')),
          patched:!!uiRecorder.originEventDispatch,stopped:uiRecorder.isStop,tap:document.getElementById('record-tap').textContent})`, returnByValue: true });
      assert(!live.exceptionDetails); assert.deepEqual(live.result.value, d.final); result.liveDocuments.push(live.result.value);
    }
    const snapshot = await invoke('IProxyService', 'getWebContentsSnapshot');
    result.liveTargets = await Promise.all(snapshot.map(async t => ({ id: t.id, url: t.url, pid: await invoke('IWebviewManagerServiceMain', 'getProcessId', t.id) })));
    for (const target of p.targetsAfter.filter(t => !t.url.startsWith('devtools:'))) assert.deepEqual(result.liveTargets.find(t => t.id === target.id), target);
    result.inputs = await hashFiles(root, [source, 'benchmarks/audit-inspector-route-lifecycle.mjs', 'benchmarks/inspector-record-route.mjs',
      'benchmarks/inspector-view-listeners.mjs', 'benchmarks/inspector-listener-bindings.mjs', 'benchmarks/inspector-pc13-consumer-probe.mjs',
      'benchmarks/experimental/inspector-pc13-route.mjs', 'benchmarks/shared/inspector-listener-events.mjs', 'benchmarks/shared/inspector-listener-sites.mjs',
      'benchmarks/wechat-appservice.mjs', 'benchmarks/shared/wechat-evidence.mjs', 'benchmarks/shared/evidence.mjs']);
    for (const file of Object.keys(result.inputs)) {
      const target = path.join(run.results, 'sources', file); await mkdir(path.dirname(target), { recursive: true }); await cp(file, target, { errorOnExist: true, force: false });
    }
    await verifyHashes(root, result.inputs); result.state = 'complete'; completeRun(run);
  } catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
  finally { mini?.disconnect(); await writeFile(path.join(run.results, 'audit.json'), JSON.stringify(result, null, 2) + '\n');
    console.log(JSON.stringify({ directory: run.results, state: result.state, contract: result.contract, error: result.error })); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) await main();
