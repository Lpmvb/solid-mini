import assert from 'node:assert/strict';
import { readFile, writeFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { bounded } from './wechat-appservice.mjs';
import { callLongRunning } from './wechat-long-call.mjs';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), source = process.argv[2];
assert(source, 'Pass the independent native-view-memory probe.json');
const prior = JSON.parse(await readFile(source));
assert.equal(prior.state, 'failed');
assert.match(prior.error, /Diagnostic heap ceiling/);
const view = prior.context.views.find(view => view.url.includes('/__pageframe__/pages/native-value-component/index'));
assert(view?.pid > 0 && ![9515, 9573].includes(prior.port));
const run = runPaths(root, 'native-inspector-retention'); await reserveRun(run);
const result = { state: 'running', source, samples: [], scans: [],
  scope: 'Controlled diagnostic on the existing independent view only. Delete disconnected entries using the SDK inspector tree deleteNode method initially and at every arm boundary, then compare DOM observation enabled/disabled/enabled with identical native hide/show and full 5000-row queries. Installed SDK, application bundles and retained 9515 failure are untouched. This is not a production SDK patch or formal performance measurement.' };
const save = () => writeFile(path.join(run.results, 'probe.json'), JSON.stringify(result, null, 2) + '\n');
let mini, retained, initialEnabled;
const command = (method, params = {}) => bounded(mini.evaluate((id, method, params) =>
  top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', 'IWebviewManagerServiceMain', 'sendDebuggerCommand', id, method, params),
view.id, method, params), `Inspector diagnostic ${method}`, 30000);
const evaluate = async expression => {
  const response = await command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  assert(!response.exceptionDetails, JSON.stringify(response.exceptionDetails));
  return response.result.value;
};
const census = `const adapter=globalThis.__inspectee__._inspectee.adapters.DOM,tree=adapter.tree;
  const cache=new Map(tree.roots.map(node=>[node,true]));
  const attached=node=>{if(!node)return false;if(cache.has(node))return cache.get(node);
    cache.set(node,false);const value=attached(tree.treeViewer.getParent(node,tree.getMode()));cache.set(node,value);return value;};
  const detached=[...tree.nodeIdMap.keys()].filter(node=>!attached(node));`;
const state = () => evaluate(`(()=>{${census}return{enabled:adapter.enabled,nodeIds:tree.nodeIdMap.size,
  reverseIds:tree.idNodeMap.size,connected:tree.nodeIdMap.size-detached.length,detached:detached.length}})()`);
const sample = async (arm, cycle, enforceCeiling = true) => {
  await command('HeapProfiler.collectGarbage');
  const entry = { at: new Date().toISOString(), arm, cycle, inspector: await state(),
    heap: await command('Runtime.getHeapUsage'), dom: await command('Memory.getDOMCounters') };
  result.samples.push(entry); await save(); console.log(JSON.stringify(entry));
  if (enforceCeiling) assert(entry.heap.usedSize < 512 * 1024 * 1024, 'Stop controlled diagnostic before heap pressure');
  return entry;
};
const retainedState = () => retained.evaluate(() => ({ build: getApp().__benchmarkBuild,
  route: getCurrentPages().slice(-1)[0].route,
  jobs: Object.entries(getApp().__benchmarkLongCalls ?? {}).map(([id, job]) => ({ id, state: job.state })) }));
try {
  result.inputs = await hashFiles(root, ['benchmarks/probe-native-inspector-retention.mjs', source,
    'benchmarks/wechat-appservice.mjs', 'benchmarks/wechat-long-call.mjs', 'benchmarks/shared/evidence.mjs']);
  await verifyHashes(prior.project.path, prior.project.hashes);
  retained = await bounded(automator.connect({ wsEndpoint: 'ws://127.0.0.1:9515' }), 'Connect original for preservation check');
  result.retainedBefore = await retainedState();
  assert(result.retainedBefore.jobs.some(job => job.id === 'd69409c6-1a62-4348-9647-7618ef7a533c' && job.state === 'running'));
  mini = await bounded(automator.connect({ wsEndpoint: `ws://127.0.0.1:${prior.port}` }), 'Connect independent experiment');
  assert.equal(await mini.evaluate(() => location.origin), prior.context.origin);
  assert.equal(await mini.evaluate(() => getApp().__benchmarkBuild), prior.project.buildId);
  const before = await sample('existing-retention', -1, false); initialEnabled = before.inspector.enabled;
  assert.equal(initialEnabled, true); assert(before.inspector.detached > 0);
  result.pruned = await evaluate(`(()=>{${census}const before=tree.nodeIdMap.size;
    for(const node of detached)tree.deleteNode(node);
    return{removed:detached.length,before,after:tree.nodeIdMap.size,reverseIds:tree.idNodeMap.size};})()`);
  const pruned = await sample('after-disconnected-cache-prune', -1);
  assert.equal(pruned.inspector.detached, 0);
  assert.equal(pruned.inspector.connected, before.inspector.connected);
  assert.equal(result.pruned.removed, before.inspector.detached);
  for (const [arm, enabled, cycles] of [['enabled', true, 3], ['disabled', false, 6], ['enabled-reversal', true, 3]]) {
    result.phase = arm; await save();
    // Give every arm the same disconnected-cache cleanup at its boundary.
    // This bounds the diagnostic without deleting any current rendered node.
    const boundary = await evaluate(`(()=>{${census}for(const node of detached)tree.deleteNode(node);
      return{removed:detached.length,remaining:tree.nodeIdMap.size};})()`);
    (result.boundaryPrunes ??= []).push({ arm, ...boundary });
    await evaluate(`(async()=>{const d=globalThis.__inspectee__._inspectee.adapters.DOM;
      await d.${enabled ? 'enable' : 'disable'}();
      ${enabled ? 'await d.getDocument({depth:-1});' : ''}
      return d.enabled;})()`);
    await sample(arm, -1);
    for (let cycle = 0; cycle < cycles; cycle++) {
      await callLongRunning(mini, 'windowMeasure', 120000, { type: 'visible', visible: false }, false);
      assert.equal(await mini.evaluate(() => getCurrentPages().slice(-1)[0].__componentInstances.size), 0);
      await callLongRunning(mini, 'windowMeasure', 120000, { type: 'visible', visible: true }, false);
      const raw = await callLongRunning(mini, '__nativeIdentityScan', 120000);
      const file = `${arm}-${cycle}.json`;
      await writeFile(path.join(run.results, file), JSON.stringify(raw) + '\n');
      result.scans.push({ arm, cycle, file, completed: raw.completed,
        hashes: await hashFiles(run.results, [file]) }); await save();
      assert.equal(raw.completed, 5000); assert.equal(raw.pending, 0);
      assert.equal(new Set(raw.hosts.map(host => host.nativeId)).size, 5000);
      for (let i = 0; i < 5000; i++) {
        assert.equal(raw.hosts[i].expectedId, raw.rows[i]?.row?.dataset?.id);
        assert(raw.rows[i].row.width > 0 && raw.rows[i].row.height > 0);
      }
      const snapshot = await sample(arm, cycle);
      assert.equal(snapshot.inspector.enabled, enabled);
    }
  }
  result.state = 'complete';
} catch (error) { result.state = 'failed'; result.error = error.stack; }
finally {
  if (mini && typeof initialEnabled === 'boolean') try {
    result.restoredEnabled = await evaluate(`(async()=>{const d=globalThis.__inspectee__._inspectee.adapters.DOM;
      await d.${initialEnabled ? 'enable' : 'disable'}();return d.enabled;})()`);
    assert.equal(result.restoredEnabled, initialEnabled);
    result.after = await sample('final', -1, false);
  } catch (error) { result.state = 'failed'; result.cleanupError = error.stack; }
  try {
    if (retained) { result.retainedAfter = await retainedState(); assert.deepEqual(result.retainedAfter, result.retainedBefore); }
    await verifyHashes(root, result.inputs);
    await verifyHashes(prior.project.path, prior.project.hashes);
    result.artifacts = await hashFiles(run.results, (await readdir(run.results)).filter(file => !['run.json', 'probe.json'].includes(file)));
  } catch (error) { result.state = 'failed'; result.verificationError = error.stack; }
  mini?.disconnect(); retained?.disconnect(); await save();
  if (result.state === 'complete') completeRun(run); else failRun(run, new Error(result.error ?? result.cleanupError ?? result.verificationError));
  console.log(JSON.stringify({ directory: run.results, state: result.state, scans: result.scans.length,
    error: result.error, cleanupError: result.cleanupError, verificationError: result.verificationError }));
  if (result.state !== 'complete') process.exitCode = 1;
}
