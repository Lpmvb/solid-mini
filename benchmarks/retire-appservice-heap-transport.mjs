import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { bounded } from './wechat-appservice.mjs';
import { runPaths, reserveRun, hashFiles, completeRun, failRun } from './shared/evidence.mjs';

const root = process.cwd(), source = process.argv[2];
const prior = JSON.parse(await readFile(source)); assert.equal(prior.state, 'failed');
const run = runPaths(root, 'appservice-heap-retirement'); await reserveRun(run);
const result = { state: 'running', source, scope: 'Retire only the completed, incomplete heap transport on AppService 759. Release its temporary queued chunks and prevent its orphan listener from buffering later captures. Retain the disposer for later cleanup. No business, view, allocator, compile or navigation changes; subscription disposal is NOT verified.' };
let mini;
try {
  result.inputs = await hashFiles(root, [source, 'benchmarks/retire-appservice-heap-transport.mjs']);
  mini = await bounded(automator.connect({ wsEndpoint: 'ws://127.0.0.1:9518' }), 'Connect retirement relay');
  result.retirement = await bounded(mini.evaluate(async expected => {
    const invoke = (method, ...args) => top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', 'IWebviewManagerServiceMain', method, ...args);
    if (await invoke('getProcessId', 759) !== 94174 || await invoke('getProcessId', 762) !== 94253)
      throw new Error('Original scene process changed');
    return invoke('sendDebuggerCommand', 759, 'Runtime.evaluate', {
      expression: `(() => {
        const app = getApp(), page = getCurrentPages().slice(-1)[0], task = app.__benchmarkAppHeapCapture;
        const identity = () => ({ build: app.__benchmarkBuild, origin: location.origin, route: page.route, stats: page.__componentStats() });
        const before = identity();
        if (before.build !== ${JSON.stringify(expected.build)} || before.origin !== ${JSON.stringify(expected.origin)} || before.route !== ${JSON.stringify(expected.route)}) throw Error('Scene identity changed');
        if (!task || task.state !== 'complete' || task.received !== 1076 || task.chunks.length !== 25 || task.quarantine) throw Error('Inspect changed heap task');
        const retained = { state: task.state, received: task.received, queued: task.chunks.length };
        task.quarantine = { ...retained, discardedLaterEvents: 0, subscriptionDisposed: false };
        task.chunks = [];
        task.chunks.push = () => { task.quarantine.discardedLaterEvents++; return 0; };
        return { before, after: identity(), retained, queued: task.chunks.length, quarantine: task.quarantine, disposerRetained: typeof task.disposer.dispose === 'function' };
      })()`, returnByValue: true,
    });
  }, prior.transportBefore), 'Retire completed diagnostic queue');
  assert(!result.retirement.exceptionDetails);
  const value = result.retirement.result.value;
  assert.deepEqual(value.after, value.before); assert.equal(value.queued, 0); assert(value.disposerRetained);
  assert.equal(prior.chunks + 64 + value.retained.queued, value.retained.received);
  result.state = 'complete';
} catch (error) { result.state = 'failed'; result.error = error.stack ?? String(error); }
finally {
  mini?.disconnect(); await writeFile(path.join(run.results, 'retirement.json'), JSON.stringify(result, null, 2) + '\n');
  if (result.state === 'complete') completeRun(run); else failRun(run, new Error(result.error));
  console.log(JSON.stringify({ directory: path.relative(root, run.results), ...result }));
  if (result.state !== 'complete') process.exitCode = 1;
}
