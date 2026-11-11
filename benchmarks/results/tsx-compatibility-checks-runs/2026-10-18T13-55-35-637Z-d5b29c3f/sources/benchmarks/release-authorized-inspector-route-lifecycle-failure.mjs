import assert from 'node:assert/strict';
import { cp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { bounded } from './wechat-appservice.mjs';
import { verifyWeChatBuild } from './shared/wechat-evidence.mjs';
import { runWeChatCli } from './shared/wechat-launch.mjs';
import { requireWeChatCliSuccess, waitForAbsentWeChatTargets } from './shared/wechat-cli-control.mjs';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

// Invoke only after the human explicitly authorizes closing this failed port.
const root = process.cwd(), captureSource = path.relative(root, path.resolve(process.argv[2]));
const authorizedPort = Number(process.argv[3]), relayPort = Number(process.argv[4]);
assert(Number.isInteger(authorizedPort) && authorizedPort > 0 && Number.isInteger(relayPort) && relayPort !== authorizedPort);
assert(process.argv[5] === undefined || process.argv[5] === '--review-only');
const reviewOnly = process.argv[5] === '--review-only';
const run = runPaths(root, reviewOnly ? 'inspector-route-lifecycle-release-review' : 'inspector-route-lifecycle-authorized-release'); await reserveRun(run);
const result = { state: 'running', captureSource, authorizedPort, relayPort, closeRequested: false,
  limits: 'Single-port authorized closure only, following read-only failure archival. No business retry, stop or restoration. Other non-devtools targets/URLs/PIDs must remain unchanged; removed devtools ownership is not established.' };
const save = () => writeFile(path.join(run.results, 'release.json'), JSON.stringify(result, null, 2) + '\n');
let own, relay;
try {
  const capture = JSON.parse(await readFile(captureSource));
  assert.equal(capture.state, 'complete'); assert.equal(capture.closeRequested, false);
  await verifyHashes(root, capture.inputs); await verifyHashes(path.join(path.dirname(captureSource), 'sources'), capture.inputs);
  const p = JSON.parse(await readFile(capture.source));
  assert.equal(p.state, 'failed'); assert.equal(p.port, authorizedPort); assert.equal(p.documents.length, 1);
  const d = p.documents[0];
  assert(p.project.project.startsWith(path.join(root, 'benchmarks/.generated/inspector-route-lifecycle') + path.sep));
  assert.deepEqual(capture.pids, d.pids);
  for (const directory of [path.dirname(capture.source), path.join(path.dirname(captureSource), 'failure-archive')]) {
    await verifyHashes(path.join(directory, 'sources'), p.inputs);
    await verifyHashes(path.join(directory, 'artifacts'), p.project.projectHashes);
    if (p.artifacts) await verifyHashes(directory, p.artifacts);
  }
  await verifyHashes(p.project.project, p.project.projectHashes);
  result.inputs = await hashFiles(root, [captureSource, capture.source, 'benchmarks/release-authorized-inspector-route-lifecycle-failure.mjs',
    'benchmarks/wechat-appservice.mjs', 'benchmarks/shared/wechat-evidence.mjs', 'benchmarks/shared/wechat-launch.mjs',
    'benchmarks/shared/wechat-cli-control.mjs', 'benchmarks/shared/evidence.mjs']);
  await cp('benchmarks/release-authorized-inspector-route-lifecycle-failure.mjs', path.join(run.results, 'release.mjs'), { force: false, errorOnExist: true });
  own = await bounded(automator.connect({ wsEndpoint: `ws://127.0.0.1:${authorizedPort}` }), 'Verify authorized public failure');
  await verifyWeChatBuild(own, p.project.buildId, bounded);
  result.business = JSON.parse(await bounded(own.evaluate(() => JSON.stringify(getCurrentPages().map(page => ({
    route: page.route, data: page.data, ready: page.__renderReady,
    jobs: page.__recordJobs ?? [],
  })))), 'Verify failed business without retry'));
  assert.deepEqual(result.business, capture.business); own.disconnect(); own = null;
  relay = await bounded(automator.connect({ wsEndpoint: `ws://127.0.0.1:${relayPort}` }), 'Connect release observer');
  const service = async (name, method, ...args) => JSON.parse(await bounded(relay.evaluate(async (name, method, args) =>
    JSON.stringify({ value: await top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', name, method, ...args) }), name, method, args), method)).value;
  const snapshot = () => service('IProxyService', 'getWebContentsSnapshot');
  const witness = async targets => {
    const out = [];
    for (const t of targets) out.push({ id: t.id, url: t.url, pid: await service('IWebviewManagerServiceMain', 'getProcessId', t.id) });
    return out;
  };
  result.before = await witness(await snapshot());
  const ids = result.ids = ['app', 'view', 'ui'].map(key => d.engine[key].id);
  for (const key of ['app', 'view', 'ui']) assert.deepEqual(result.before.find(t => t.id === d.engine[key].id),
    { id: d.engine[key].id, url: d.engine[key].url, pid: capture.pids[key] });
  assert.equal(new URL(d.engine.ui.url).searchParams.get('projectpath'), p.project.project);
  assert.equal(new URL(d.engine.ui.url).searchParams.get('autoPort'), String(authorizedPort));
  const live = await service('IWebviewManagerServiceMain', 'sendDebuggerCommand', d.engine.view.id, 'Runtime.evaluate', {
    returnByValue: true, expression: `({tap:document.getElementById('record-tap')?.textContent,
      input:document.getElementById('record-value')?.textContent,patched:!!uiRecorder.originEventDispatch,stopped:uiRecorder.isStop,
      owners:Reflect.ownKeys(globalThis).filter(k=>typeof k==='string'&&k.startsWith('__solidMiniLifecycle_'))})` });
  assert(!live.exceptionDetails); assert.deepEqual(live.result.value, capture.view); result.view = live.result.value;
  result.project = p.project.project; result.reviewOnly = reviewOnly; result.readyForAuthorizedClose = true; await save();
  if (!reviewOnly) {
  result.closeRequested = true; await save();
  result.output = requireWeChatCliSuccess(await runWeChatCli(['close', '--project', p.project.project], 'Close explicitly authorized public failure')); await save();
  result.after = await witness(await waitForAbsentWeChatTargets(snapshot, ids));
  for (const target of result.before.filter(t => !ids.includes(t.id) && !t.url.startsWith('devtools:')))
    assert.deepEqual(result.after.find(t => t.id === target.id), target);
  result.removedTargets = result.before.filter(t => !result.after.some(a => a.id === t.id));
  const projects = targets => targets.filter(t => t.url.startsWith('file:') && t.url.includes('/electron-project.html?')).length;
  result.capacity = { before: projects(result.before), after: projects(result.after) };
  assert.equal(result.capacity.after, result.capacity.before - 1);
  }
  await verifyHashes(root, result.inputs); result.artifacts = await hashFiles(run.results, ['release.mjs']);
  result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
finally { own?.disconnect(); relay?.disconnect(); await save();
  console.log(JSON.stringify({ directory: run.results, state: result.state, capacity: result.capacity, error: result.error })); }
