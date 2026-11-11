import assert from 'node:assert/strict';
import { readFile, writeFile, mkdtemp, open } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import automator from 'miniprogram-automator';
import { bounded } from './wechat-appservice.mjs';
import { createHeapFileWriter } from './shared/heap-file-writer.mjs';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = fileURLToPath(new URL('../', import.meta.url)), source = process.argv[2];
const relayPort = Number(process.argv[3] ?? 9518), frontendId = Number(process.argv[4] ?? 763);
assert(Number.isInteger(relayPort) && relayPort > 1024 && ![9515, 9516, 9573].includes(relayPort));
assert(Number.isInteger(frontendId) && frontendId > 0);
const capture = JSON.parse(await readFile(path.resolve(source))); assert.equal(capture.state, 'complete');
const target = capture.renderers.find(view => view.url.includes('/appservice/'));
assert(target?.pid > 0); assert(capture.before.build && capture.before.route);
const run = runPaths(root, 'appservice-heap'); await reserveRun(run);
const result = { state: 'running', source, target, relayPort, frontendId,
  protocol: 'direct-private-file-v1',
  scope: 'Capture the retained AppService through an independently healthy relay and its existing project frontend. The frontend writes each chunk directly to a private file; RPC returns metadata only. No business query, compile, navigation, restart or allocator mutation. This is a heap diagnostic, not a performance sample.' };
const base = '/Applications/wechatwebdevtools.app/Contents/Resources/app.asar/js/';
const serviceFiles = ['9eee66f818065fa6881814a83bcfe0cf.js', '4e21599cebc2825cfb5c6be748ef7f74.js'];
let mini;
try {
  result.inputs = await hashFiles(root, ['benchmarks/capture-appservice-heap.mjs',
    'benchmarks/shared/heap-file-writer.mjs', path.relative(root, path.resolve(source)),
    'benchmarks/wechat-appservice.mjs', 'benchmarks/shared/evidence.mjs']);
  const artifactPath = '/Applications/wechatwebdevtools.app/Contents/Resources/app.asar';
  const artifact = await open(artifactPath);
  try {
    const hash = createHash('sha256'); let bytes = 0;
    for await (const buffer of artifact.createReadStream({ autoClose: false })) { hash.update(buffer); bytes += buffer.length; }
    result.artifact = { path: artifactPath, bytes, sha256: hash.digest('hex') };
  } finally { await artifact.close(); }
  result.rawPath = path.join(await mkdtemp(path.join(tmpdir(), 'solid-mini-appservice-direct-')), 'appservice.heapsnapshot');
  mini = await bounded(automator.connect({ wsEndpoint: `ws://127.0.0.1:${relayPort}` }), 'Connect independent heap relay');
  const invoke = (method, ...args) => bounded(mini.evaluate((method, args) =>
    top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', 'IWebviewManagerServiceMain', method, ...args), method, args), method);
  assert.equal(await invoke('getProcessId', target.id), target.pid);
  result.frontendPid = await invoke('getProcessId', frontendId); assert(result.frontendPid > 0);
  await invoke('attachDebugger', target.id); await invoke('attachDebugger', frontendId);
  const evaluate = async (id, expression, awaitPromise = false) => {
    const reply = await invoke('sendDebuggerCommand', id, 'Runtime.evaluate', { expression, awaitPromise, returnByValue: true });
    assert(!reply.exceptionDetails, JSON.stringify(reply.exceptionDetails));
    return reply.result.value;
  };
  const stateExpression = `(() => { const p = getCurrentPages().slice(-1)[0]; return {
    build: getApp().__benchmarkBuild, origin: location.origin, route: p.route,
    data: p.data, model: p.windowModel(), components: p.__componentStats(),
    trace: Object.fromEntries(['clock','pending','calls','bytes','peak','lastCallback'].map(k => [k,p.__window[k]])),
    jobs: Object.entries(getApp().__benchmarkLongCalls ?? {}).map(([id,j]) => ({id,state:j.state,error:j.error}))
  }; })()`;
  result.before = await evaluate(target.id, stateExpression);
  assert.equal(result.before.build, capture.before.build); assert.equal(result.before.route, capture.before.route);
  assert.equal(result.before.origin, capture.before.origin);
  result.start = await evaluate(frontendId, `(async () => {
    if (window.__solidMiniHeapWriter) throw Error('Inspect the existing writer task before another capture');
    const fs = require('fs'), crypto = require('crypto'), Buffer = require('buffer').Buffer;
    const get = require(${JSON.stringify(base + serviceFiles[0])}).default;
    const token = require(${JSON.stringify(base + serviceFiles[1])}).IWebviewManagerServiceMain;
    const service = get(token), target = ${JSON.stringify(target)};
    if (await service.getProcessId(target.id) !== target.pid) throw Error('Target process changed');
    const task = window.__solidMiniHeapWriter = {state:'starting',target,rawPath:${JSON.stringify(result.rawPath)}};
    try {
      task.writer = (${createHeapFileWriter.toString()})(fs, crypto.createHash('sha256'),
        fs.openSync(task.rawPath, 'wx', 0o600), s => Buffer.from(s));
      const event = await service.onDynamicEvent(target.id, 'debuggerMessage');
      task.disposer = event(e => {
        if (e.method === 'HeapProfiler.addHeapSnapshotChunk') task.writer.accept(e.params.chunk);
      });
      task.state = 'running';
      task.promise = service.sendDebuggerCommand(target.id, 'HeapProfiler.takeHeapSnapshot',
        {reportProgress:false,captureNumericValue:false}).then(async () => {
          task.producerComplete = true; task.writer.finish(); task.state = 'disposing';
          await task.disposer.dispose(); task.disposed = true;
          task.state = task.writer.status().state;
        }, async error => {
          task.writer.fail(error); task.error = String(error); task.state = 'disposing';
          await task.disposer.dispose(); task.disposed = true; task.state = 'failed';
        }).catch(error => { task.error = String(error); task.state = 'failed'; });
      return {state:task.state,target,rawPath:task.rawPath};
    } catch (error) {
      task.writer?.fail(error); task.error = String(error); task.state = 'failed'; throw error;
    }
  })()`, true);
  const started = Date.now();
  while (true) {
    result.task = await evaluate(frontendId, `(() => {
      const t = window.__solidMiniHeapWriter;
      return t && {state:t.state,target:t.target,rawPath:t.rawPath,writer:t.writer?.status(),
        producerComplete:t.producerComplete,disposed:t.disposed,error:t.error};
    })()`);
    await writeFile(path.join(run.results, 'progress.json'), JSON.stringify(result.task, null, 2) + '\n');
    assert(result.task); assert.deepEqual(result.task.target, target); assert.equal(result.task.rawPath, result.rawPath);
    if (['complete', 'failed'].includes(result.task.state)) break;
    assert(Date.now() - started < 180000, 'Writer still live: inspect this frontend task; do not restart capture');
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  assert.equal(result.task.state, 'complete', result.task.error ?? result.task.writer.error);
  assert(result.task.disposed && result.task.producerComplete && result.task.writer.closed);
  const file = await open(result.rawPath);
  try {
    const hash = createHash('sha256'); result.bytes = 0;
    for await (const buffer of file.createReadStream({ autoClose: false })) { hash.update(buffer); result.bytes += buffer.length; }
    result.sha256 = hash.digest('hex');
  } finally { await file.close(); }
  assert.equal(result.bytes, result.task.writer.bytes); assert.equal(result.sha256, result.task.writer.sha256);
  assert(result.bytes > 1000000 && result.task.writer.chunks > 0); result.chunks = result.task.writer.chunks;
  assert.equal(await invoke('getProcessId', target.id), target.pid);
  assert.equal(await invoke('getProcessId', frontendId), result.frontendPid);
  result.after = await evaluate(target.id, stateExpression); assert.deepEqual(result.after, result.before);
  result.cleanup = await evaluate(frontendId, `(() => {
    const t = window.__solidMiniHeapWriter;
    if (t?.state !== 'complete' || !t.disposed || t.rawPath !== ${JSON.stringify(result.rawPath)}) throw Error('Task not safely disposable');
    delete window.__solidMiniHeapWriter; return {disposed:true,taskRemoved:true};
  })()`);
  await verifyHashes(root, result.inputs);
  result.state = 'complete';
} catch (error) { result.state = 'failed'; result.error = error.stack ?? String(error); }
finally {
  mini?.disconnect(); await writeFile(path.join(run.results, 'capture.json'), JSON.stringify(result, null, 2) + '\n');
  if (result.state === 'complete') completeRun(run); else failRun(run, new Error(result.error));
  console.log(JSON.stringify({ directory: path.relative(root, run.results), state: result.state,
    bytes: result.bytes, chunks: result.chunks, cleanup: result.cleanup, error: result.error }));
  if (result.state !== 'complete') process.exitCode = 1;
}
