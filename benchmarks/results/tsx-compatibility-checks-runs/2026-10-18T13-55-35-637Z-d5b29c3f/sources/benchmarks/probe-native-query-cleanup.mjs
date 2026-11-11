import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { bounded } from './wechat-appservice.mjs';
import { callLongRunning } from './wechat-long-call.mjs';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd();
const source = 'benchmarks/results/native-identity-collision-runs/2026-10-15T01-32-38-910Z-bcb4a975/capture.json';
const collision = JSON.parse(await readFile(source));
const expected = JSON.parse(await readFile(path.join(path.dirname(source), 'repeated.json')));
const experiment = JSON.parse(await readFile(JSON.parse(await readFile(collision.source)).source));
const view = experiment.context.views.find(item => item.url.includes('/__pageframe__/pages/native-value-component/index'));
const run = runPaths(root, 'native-query-cleanup'); await reserveRun(run);
const result = { state: 'running', source, samples: [], scans: [],
  scope: 'Twelve fixed-generation scans with console disposal before each forced-GC sample. Full query results must reproduce the existing natural collision. No navigation, rows, SDK methods or DOM inspector indexes are changed. Diagnostic only, not a correctness pass or formal timing benchmark.' };
let mini, sampling = false, group;
const save = () => writeFile(path.join(run.results, 'probe.json'), JSON.stringify(result, null, 2) + '\n');
const command = (method, params = {}) => bounded(mini.evaluate((id, method, params) =>
  top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', 'IWebviewManagerServiceMain', 'sendDebuggerCommand', id, method, params),
view.id, method, params), `Query cleanup ${method}`);
const evaluate = async expression => {
  const response = await command('Runtime.evaluate', { expression, returnByValue: true });
  assert(!response.exceptionDetails); return response.result.value;
};
const appState = () => mini.evaluate(() => ({ origin: location.origin, build: getApp().__benchmarkBuild,
  route: getCurrentPages().slice(-1)[0].route, stats: getCurrentPages().slice(-1)[0].__componentStats() }));
const checkRows = async () => {
  const rows = await evaluate(`[...document.querySelectorAll('.window-row')].map(n=>({...n.dataset}))`);
  assert.equal(rows.length, 5000);
  for (let i = 0; i < rows.length; i++) for (const [key, value] of Object.entries({ ...expected.props[i].meta, amount: expected.props[i].amount }))
    assert.equal(rows[i][key], String(value));
  return rows.length;
};
const sample = async phase => {
  await command('Runtime.discardConsoleEntries'); await command('HeapProfiler.collectGarbage');
  const inspector = await evaluate(`(()=>{const d=globalThis.__inspectee__._inspectee.adapters.DOM;
    return{enabled:d.enabled,nodeIds:d.tree.nodeIdMap.size,reverseIds:d.tree.idNodeMap.size};})()`);
  const registry = await command('Runtime.callFunctionOn', { objectId: group.objectId, returnByValue: true,
    functionDeclaration: 'function(){const keys=Object.keys(this).filter(k=>/^\\d+$/.test(k));return {count:keys.length,first:keys.slice(0,3),last:keys.slice(-3)}}' });
  assert(!registry.exceptionDetails);
  const entry = { phase, at: new Date().toISOString(), inspector, registry: registry.result.value,
    heap: await command('Runtime.getHeapUsage'), dom: await command('Memory.getDOMCounters') };
  result.samples.push(entry); await save(); console.log(JSON.stringify(entry));
  assert(entry.heap.usedSize < 512 * 1024 * 1024, 'Diagnostic heap ceiling');
};
try {
  result.inputs = await hashFiles(root, ['benchmarks/probe-native-query-cleanup.mjs', source,
    'benchmarks/wechat-appservice.mjs', 'benchmarks/wechat-long-call.mjs', 'benchmarks/shared/evidence.mjs']);
  await verifyHashes(experiment.project.path, experiment.project.hashes);
  mini = await bounded(automator.connect({ wsEndpoint: `ws://127.0.0.1:${experiment.port}` }), 'Connect fixed-generation cleanup');
  result.before = await appState(); assert.equal(result.before.origin, experiment.context.origin);
  assert.equal(result.before.build, experiment.project.buildId);
  // This snapshot ID was independently traced to the live invoke callback map.
  const registry = await command('HeapProfiler.getObjectByHeapObjectId', { objectId: '13411761', objectGroup: 'solid-mini-cleanup-registry' });
  assert(registry.result?.objectId); group = registry.result;
  result.initialRows = await checkRows();
  for (let i = 0; i < 3; i++) await sample(`no-query-${i}`);
  await command('HeapProfiler.startSampling', { samplingInterval: 4096 }); sampling = true;
  for (let cycle = 0; cycle < 12; cycle++) {
    const raw = await callLongRunning(mini, '__nativeIdentityScan', 120000), file = `scan-${cycle}.json`;
    await writeFile(path.join(run.results, file), JSON.stringify(raw) + '\n');
    result.scans.push({ file, hashes: await hashFiles(run.results, [file]) });
    assert.deepEqual(raw.hosts, expected.hosts); assert.deepEqual(raw.props, expected.props); assert.deepEqual(raw.rows, expected.rows);
    await sample(`queries-${cycle}`);
  }
  const profile = await command('HeapProfiler.stopSampling'); sampling = false;
  await writeFile(path.join(run.results, 'queries.heapprofile'), JSON.stringify(profile.profile) + '\n');
  result.finalRows = await checkRows(); await sample('final');
  assert(result.samples.every(s => JSON.stringify(s.inspector) === JSON.stringify(result.samples[0].inspector)));
  result.after = await appState(); assert.deepEqual(result.after, result.before);
  await verifyHashes(root, result.inputs); await verifyHashes(experiment.project.path, experiment.project.hashes);
  result.artifacts = await hashFiles(run.results, ['queries.heapprofile']); result.state = 'complete';
} catch (error) { result.state = 'failed'; result.error = error.stack; }
finally {
  if (mini) try {
    if (sampling) { await command('HeapProfiler.stopSampling'); sampling = false; }
    if (group) await command('Runtime.releaseObjectGroup', { objectGroup: 'solid-mini-cleanup-registry' });
  } catch (error) { result.state = 'failed'; result.cleanupError = error.stack; }
  mini?.disconnect(); await save();
  if (result.state === 'complete') completeRun(run); else failRun(run, new Error(result.error ?? result.cleanupError));
  console.log(JSON.stringify({ directory: run.results, state: result.state, scans: result.scans.length, error: result.error }));
  if (result.state !== 'complete') process.exitCode = 1;
}
