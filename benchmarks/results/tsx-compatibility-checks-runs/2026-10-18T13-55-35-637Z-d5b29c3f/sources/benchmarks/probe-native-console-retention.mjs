import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { bounded } from './wechat-appservice.mjs';
import { callLongRunning } from './wechat-long-call.mjs';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd();
const source = 'benchmarks/results/native-identity-collision-runs/2026-10-15T01-32-38-910Z-bcb4a975/capture.json';
const collision = JSON.parse(await readFile(source)), expected = JSON.parse(await readFile(path.join(path.dirname(source), 'repeated.json')));
const experiment = JSON.parse(await readFile(JSON.parse(await readFile(collision.source)).source));
const view = experiment.context.views.find(item => item.url.includes('/__pageframe__/pages/native-value-component/index'));
const run = runPaths(root, 'native-console-retention'); await reserveRun(run);
const result = { state: 'running', source, samples: [],
  scope: 'Discard only Chromium console entries on the independent preserved view. Do not alter SDK DOM indexes, allocator, rows, route or application bundles. Compare forced-GC heap and repeat the known naturally incorrect query generation; no formal timing samples.' };
let mini;
const save = () => writeFile(path.join(run.results, 'probe.json'), JSON.stringify(result, null, 2) + '\n');
const command = (method, params = {}) => bounded(mini.evaluate((id, method, params) =>
  top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', 'IWebviewManagerServiceMain', 'sendDebuggerCommand', id, method, params),
view.id, method, params), `Console retention ${method}`);
const state = () => mini.evaluate(() => ({ origin: location.origin, build: getApp().__benchmarkBuild,
  route: getCurrentPages().slice(-1)[0].route, stats: getCurrentPages().slice(-1)[0].__componentStats() }));
const sample = async phase => {
  await command('HeapProfiler.collectGarbage');
  const value = await command('Runtime.evaluate', { expression: `(()=>{const d=globalThis.__inspectee__._inspectee.adapters.DOM;
    return{enabled:d.enabled,nodeIds:d.tree.nodeIdMap.size,reverseIds:d.tree.idNodeMap.size,
      rows:[...document.querySelectorAll('.window-row')].map(n=>({...n.dataset}))};})()`, returnByValue: true });
  assert(!value.exceptionDetails); const { rows, ...inspector } = value.result.value;
  assert.equal(rows.length, 5000);
  for (let i = 0; i < rows.length; i++) for (const [key, value] of Object.entries({ ...expected.props[i].meta, amount: expected.props[i].amount }))
    assert.equal(rows[i][key], String(value));
  const entry = { phase, at: new Date().toISOString(), inspector, rows: rows.length,
    heap: await command('Runtime.getHeapUsage'), dom: await command('Memory.getDOMCounters') };
  result.samples.push(entry); await save(); console.log(JSON.stringify(entry));
  assert(entry.heap.usedSize < 512 * 1024 * 1024, 'Diagnostic heap ceiling');
};
try {
  result.inputs = await hashFiles(root, ['benchmarks/probe-native-console-retention.mjs', source,
    'benchmarks/wechat-appservice.mjs', 'benchmarks/wechat-long-call.mjs', 'benchmarks/shared/evidence.mjs']);
  await verifyHashes(experiment.project.path, experiment.project.hashes);
  mini = await bounded(automator.connect({ wsEndpoint: `ws://127.0.0.1:${experiment.port}` }), 'Connect console diagnostic');
  result.before = await state(); assert.equal(result.before.origin, experiment.context.origin);
  assert.equal(result.before.build, experiment.project.buildId);
  await sample('before');
  await command('Runtime.discardConsoleEntries'); await sample('after-first-discard');
  for (let cycle = 0; cycle < 2; cycle++) {
    const raw = await callLongRunning(mini, '__nativeIdentityScan', 120000), file = `scan-${cycle}.json`;
    await writeFile(path.join(run.results, file), JSON.stringify(raw) + '\n');
    (result.scans ??= []).push({ file, hashes: await hashFiles(run.results, [file]) });
    assert.deepEqual(raw.hosts, expected.hosts); assert.deepEqual(raw.props, expected.props); assert.deepEqual(raw.rows, expected.rows);
    await sample(`after-queries-${cycle}`);
  }
  await command('Runtime.discardConsoleEntries'); await sample('after-second-discard');
  assert(result.samples.every(s => JSON.stringify(s.inspector) === JSON.stringify(result.samples[0].inspector)));
  result.after = await state(); assert.deepEqual(result.after, result.before);
  await verifyHashes(root, result.inputs); await verifyHashes(experiment.project.path, experiment.project.hashes);
  result.state = 'complete';
} catch (error) { result.state = 'failed'; result.error = error.stack; }
finally {
  mini?.disconnect(); await save();
  if (result.state === 'complete') completeRun(run); else failRun(run, new Error(result.error));
  console.log(JSON.stringify({ directory: run.results, state: result.state, error: result.error }));
  if (result.state !== 'complete') process.exitCode = 1;
}
