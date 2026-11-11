import assert from 'node:assert/strict';
import { readFile, writeFile, mkdtemp, open } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { bounded } from './wechat-appservice.mjs';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd();
const source = 'benchmarks/results/native-query-retention-runs/2026-10-15T01-40-11-943Z-5949fea3/probe.json';
const prior = JSON.parse(await readFile(source)); assert.equal(prior.state, 'complete');
const collision = JSON.parse(await readFile(prior.source));
const experiment = JSON.parse(await readFile(JSON.parse(await readFile(collision.source)).source));
const view = experiment.context.views.find(item => item.url.includes('/__pageframe__/pages/native-value-component/index'));
const run = runPaths(root, 'native-query-heap'); await reserveRun(run);
const result = { state: 'running', source,
  scope: 'Read-only renderer heap snapshot on the preserved benchmark view. Raw heap is kept outside the repository in a private temporary directory; repository evidence contains hashes and capture metadata only. No navigation, row update, SDK change or cache deletion.' };
let mini, file;
try {
  result.inputs = await hashFiles(root, ['benchmarks/capture-native-query-heap.mjs', source,
    'benchmarks/shared/evidence.mjs', 'benchmarks/wechat-appservice.mjs']);
  await verifyHashes(experiment.project.path, experiment.project.hashes);
  const directory = await mkdtemp(path.join(tmpdir(), 'solid-mini-query-heap-'));
  result.rawPath = path.join(directory, 'view.heapsnapshot');
  file = await open(result.rawPath, 'wx', 0o600);
  mini = await bounded(automator.connect({ wsEndpoint: `ws://127.0.0.1:${experiment.port}` }), 'Connect preserved query heap');
  result.before = await mini.evaluate(() => ({ build: getApp().__benchmarkBuild, origin: location.origin,
    route: getCurrentPages().slice(-1)[0].route, stats: getCurrentPages().slice(-1)[0].__componentStats() }));
  assert.equal(result.before.origin, experiment.context.origin);
  await bounded(mini.evaluate(async id => {
    const app = getApp(), msg = top.__global__.__messager__;
    if (app.__benchmarkHeapCapture) throw new Error('Heap capture already installed');
    const task = app.__benchmarkHeapCapture = { state: 'running', chunks: [], received: 0 };
    const event = await msg.invoke('RENDERER_PROJECT', '13', 'IWebviewManagerServiceMain', 'onDynamicEvent', id, 'debuggerMessage');
    task.disposer = await event(event => {
      if (event.method === 'HeapProfiler.addHeapSnapshotChunk') {
        task.chunks.push(event.params.chunk); task.received++;
      }
    });
    task.promise = msg.invoke('RENDERER_PROJECT', '13', 'IWebviewManagerServiceMain', 'sendDebuggerCommand',
      id, 'HeapProfiler.takeHeapSnapshot', { reportProgress: false, captureNumericValue: false }).then(
      () => { task.state = 'complete'; }, error => { task.state = 'failed'; task.error = String(error); });
    return true;
  }, view.id), 'Start streamed heap capture');
  const digest = createHash('sha256'), started = Date.now();
  result.bytes = 0; result.chunks = 0;
  while (true) {
    const batch = await bounded(mini.evaluate(() => {
      const task = getApp().__benchmarkHeapCapture;
      return { state: task.state, error: task.error, received: task.received, chunks: task.chunks.splice(0, 64), queued: task.chunks.length };
    }), 'Read heap chunks');
    for (const chunk of batch.chunks) {
      const bytes = Buffer.from(chunk); digest.update(bytes); await file.write(bytes);
      result.bytes += bytes.length; result.chunks++;
    }
    if (batch.state === 'failed') throw new Error(batch.error);
    if (batch.state === 'complete' && !batch.queued) { assert.equal(result.chunks, batch.received); break; }
    assert(Date.now() - started < 120000, 'Heap capture budget exceeded; retained task must be inspected before retry');
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert(result.bytes > 1000000 && result.chunks > 0);
  result.sha256 = digest.digest('hex');
  result.after = await mini.evaluate(() => ({ build: getApp().__benchmarkBuild, origin: location.origin,
    route: getCurrentPages().slice(-1)[0].route, stats: getCurrentPages().slice(-1)[0].__componentStats() }));
  assert.deepEqual(result.after, result.before);
  await verifyHashes(root, result.inputs); await verifyHashes(experiment.project.path, experiment.project.hashes);
  result.state = 'complete';
} catch (error) { result.state = 'failed'; result.error = error.stack; }
finally {
  await file?.close();
  if (mini) try {
    result.cleanup = await bounded(mini.evaluate(async () => {
      const app = getApp(), task = app.__benchmarkHeapCapture;
      if (!task) return { absent: true };
      if (task.state === 'running') return { preservedRunning: true, queued: task.chunks.length };
      await task.disposer.dispose(); const state = task.state;
      delete app.__benchmarkHeapCapture; return { state, disposed: true };
    }), 'Release completed heap subscription');
  } catch (error) { result.cleanupError = error.stack; result.state = 'failed'; }
  mini?.disconnect();
  await writeFile(path.join(run.results, 'capture.json'), JSON.stringify(result, null, 2) + '\n');
  if (result.state === 'complete') completeRun(run); else failRun(run, new Error(result.error ?? result.cleanupError));
  console.log(JSON.stringify({ directory: run.results, ...result }));
  if (result.state !== 'complete') process.exitCode = 1;
}
