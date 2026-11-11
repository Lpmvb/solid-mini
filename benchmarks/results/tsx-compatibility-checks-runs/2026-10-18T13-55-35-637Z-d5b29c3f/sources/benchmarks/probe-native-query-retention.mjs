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
const experiment = JSON.parse(await readFile(JSON.parse(await readFile(collision.source)).source));
const originalRows = JSON.parse(await readFile(path.join(path.dirname(source), 'repeated.json')));
const view = experiment.context.views.find(item => item.url.includes('/__pageframe__/pages/native-value-component/index'));
const run = runPaths(root, 'native-query-retention'); await reserveRun(run);
const result = { state: 'running', source, samples: [], scans: [],
  scope: 'Repeat queries on the SAME preserved natural-collision generation, without hide/show, navigation, SDK patches or inspector-cache cleanup. The known incorrect SDK result must remain identical; it is never accepted as a correct workload. Forced-GC allocation diagnostic, not a performance sample.' };
let mini, sampling = false;
const save = () => writeFile(path.join(run.results, 'probe.json'), JSON.stringify(result, null, 2) + '\n');
const command = (method, params = {}) => bounded(mini.evaluate((id, method, params) =>
  top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', 'IWebviewManagerServiceMain', 'sendDebuggerCommand', id, method, params),
view.id, method, params), `Query retention ${method}`);
const state = () => mini.evaluate(() => {
  const page = getCurrentPages().slice(-1)[0];
  return { build: getApp().__benchmarkBuild, origin: location.origin, route: page.route, stats: page.__componentStats() };
});
const sample = async (arm, cycle) => {
  await command('HeapProfiler.collectGarbage');
  const entry = { arm, cycle, at: new Date().toISOString(), heap: await command('Runtime.getHeapUsage'),
    dom: await command('Memory.getDOMCounters') };
  result.samples.push(entry); await save(); console.log(JSON.stringify(entry));
  assert(entry.heap.usedSize < 512 * 1024 * 1024, 'Diagnostic heap ceiling');
};
try {
  result.inputs = await hashFiles(root, ['benchmarks/probe-native-query-retention.mjs', source,
    path.join(path.dirname(source), 'repeated.json'), 'benchmarks/wechat-appservice.mjs',
    'benchmarks/wechat-long-call.mjs', 'benchmarks/shared/evidence.mjs']);
  await verifyHashes(experiment.project.path, experiment.project.hashes);
  mini = await bounded(automator.connect({ wsEndpoint: `ws://127.0.0.1:${experiment.port}` }), 'Connect preserved collision for allocation diagnostic');
  result.before = await state(); assert.equal(result.before.origin, experiment.context.origin);
  assert.equal(result.before.build, experiment.project.buildId);
  await sample('initial', -1);
  for (let cycle = 0; cycle < 3; cycle++) await sample('without-queries', cycle);
  await command('HeapProfiler.startSampling', { samplingInterval: 4096 }); sampling = true;
  for (let cycle = 0; cycle < 6; cycle++) {
    const raw = await callLongRunning(mini, '__nativeIdentityScan', 120000);
    const file = `scan-${cycle}.json`;
    await writeFile(path.join(run.results, file), JSON.stringify(raw) + '\n');
    result.scans.push({ cycle, file, hashes: await hashFiles(run.results, [file]) }); await save();
    assert.deepEqual(raw.hosts, originalRows.hosts); assert.deepEqual(raw.props, originalRows.props);
    assert.deepEqual(raw.rows, originalRows.rows); assert.equal(raw.completed, 5000); assert.equal(raw.pending, 0);
    await sample('with-queries', cycle);
  }
  const profile = await command('HeapProfiler.stopSampling'); sampling = false;
  await writeFile(path.join(run.results, 'queries.heapprofile'), JSON.stringify(profile.profile) + '\n');
  result.after = await state(); assert.deepEqual(result.after, result.before);
  await verifyHashes(root, result.inputs); await verifyHashes(experiment.project.path, experiment.project.hashes);
  result.artifacts = await hashFiles(run.results, ['queries.heapprofile']);
  result.state = 'complete';
} catch (error) { result.state = 'failed'; result.error = error.stack; }
finally {
  if (sampling) try {
    const profile = await command('HeapProfiler.stopSampling');
    await writeFile(path.join(run.results, 'interrupted.heapprofile'), JSON.stringify(profile.profile) + '\n');
  } catch (error) { result.cleanupError = error.stack; }
  mini?.disconnect(); await save();
  if (result.state === 'complete') completeRun(run); else failRun(run, new Error(result.error));
  console.log(JSON.stringify({ directory: run.results, state: result.state, scans: result.scans.length, error: result.error }));
  if (result.state !== 'complete') process.exitCode = 1;
}
