import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import automator from 'miniprogram-automator';
import { bounded } from './wechat-appservice.mjs';
import { readWeChatComponentEngine } from './shared/wechat-component-engine.mjs';
import { runPaths, reserveRun, hashFiles, verifyHashes, completeRun, failRun } from './shared/evidence.mjs';

const root = process.cwd(), source = process.argv[2], beforeSource = process.argv[3];
assert(source && beforeSource, 'Pass the successful matrix and hash-matching old helper');
const run = runPaths(root, 'component-engine-transport'); await reserveRun(run);
const result = { state: 'running', source, beforeSource, captures: [],
  scope: 'Three old and three repaired read-only engine captures on the exact supplied target. Compare real SDK handle IDs and unchanged business state. No page operation, GC, handle release, failed-target evaluation or project restart.' };
const save = () => writeFile(path.join(run.results, 'verification.json'), JSON.stringify(result, null, 2) + '\n');
let mini, relay;
try {
  const prior = JSON.parse(await readFile(source));
  const inspection = prior.state === 'complete' && prior.engine && prior.scope.startsWith('Read retained TSX initial scene');
  assert(prior.state === 'passed' || inspection);
  const previous = inspection ? prior.engine : prior.engines.at(-1).engine;
  const anchorSource = inspection ? process.argv[4] : source; assert(anchorSource);
  const anchor = JSON.parse(await readFile(anchorSource)); assert.equal(anchor.state, 'passed');
  const oldHash = (await hashFiles(root, [beforeSource]))[beforeSource];
  assert.equal(oldHash, anchor.hashes['benchmarks/shared/wechat-component-engine.mjs']);
  result.inputs = await hashFiles(root, [source, anchorSource, beforeSource, 'benchmarks/verify-component-engine-transport.mjs',
    'benchmarks/shared/wechat-component-engine.mjs', 'benchmarks/tests/wechat-component-engine.test.mjs',
    'benchmarks/wechat-appservice.mjs', 'benchmarks/shared/evidence.mjs']);
  for (const [label, file] of [['before', beforeSource], ['after', 'benchmarks/shared/wechat-component-engine.mjs'],
    ['probe', 'benchmarks/verify-component-engine-transport.mjs']])
    await writeFile(path.join(run.results, label + '.mjs'), await readFile(file), { flag: 'wx' });
  const oldCode = (await readFile(beforeSource, 'utf8')).replace("'../wechat-appservice.mjs'",
    JSON.stringify(pathToFileURL(path.join(root, 'benchmarks/wechat-appservice.mjs')).href));
  const old = (await import('data:text/javascript;base64,' + Buffer.from(oldCode).toString('base64'))).readWeChatComponentEngine;
  relay = await bounded(automator.connect({ wsEndpoint: `ws://127.0.0.1:${inspection ? 9540 : 9518}` }), 'Transport verification relay');
  const service = async (name, method, ...args) => JSON.parse(await bounded(relay.evaluate(async (name, method, args) =>
    JSON.stringify({ value: await top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', name, method, ...args) }),
  name, method, args), method)).value;
  const invoke = (method, ...args) => service('IWebviewManagerServiceMain', method, ...args);
  const retained = async () => {
    const rows = [], live = await service('IProxyService', 'getWebContentsSnapshot');
    for (const id of [875, 948, 874]) rows.push({ id, pid: live.some(v => v.id === id) ? await invoke('getProcessId', id) : null });
    return rows;
  };
  result.retainedBefore = await retained();
  const contents = await service('IProxyService', 'getWebContentsSnapshot');
  for (const key of ['app', 'view', 'ui']) assert.deepEqual(contents.find(v => v.id === previous[key].id), previous[key]);
  result.pidsBefore = {};
  for (const key of ['app', 'view', 'ui']) {
    result.pidsBefore[key] = await invoke('getProcessId', previous[key].id); assert(result.pidsBefore[key] > 0);
  }
  await invoke('attachDebugger', previous.app.id);
  const evaluate = async expression => {
    const response = await invoke('sendDebuggerCommand', previous.app.id, 'Runtime.evaluate', {
      expression, returnByValue: true, contextId: previous.context.id });
    assert(!response.exceptionDetails, JSON.stringify(response.exceptionDetails)); return response.result.value;
  };
  const registry = () => evaluate(`(()=>{const m=window.__inspectee__._inspectee.adapters.Runtime._contextManager;
    return{size:m.remoteIdToObjectMap.size,ids:[...m.remoteIdToObjectMap.keys()]};})()`);
  mini = inspection ? relay : await bounded(automator.connect({ wsEndpoint: 'ws://127.0.0.1:9539' }), 'Successful matrix target');
  const business = () => bounded(mini.evaluate(() => JSON.stringify({ build: getApp().__benchmarkBuild,
    route: getCurrentPages().slice(-1)[0].route, data: getCurrentPages().slice(-1)[0].data })), 'Business state');
  result.businessBefore = JSON.parse(await business());
  assert.deepEqual({ build: result.businessBefore.build, route: result.businessBefore.route },
    { build: previous.current.build, route: previous.current.route });
  const project = new URL(previous.ui.url).searchParams.get('projectpath');
  result.baseline = await registry(); await save();
  for (const [arm, capture] of [['old', old], ['repaired', readWeChatComponentEngine]]) {
    const baseline = await registry();
    for (let index = 0; index < 3; index++) {
      const engine = await capture(mini, project, previous.current.build);
      assert.deepEqual(engine.current, previous.current);
      assert.equal(engine.logical.framework, previous.logical.framework);
      assert.equal(engine.nativeView.framework, previous.nativeView.framework);
      const after = await registry();
      result.captures.push({ arm, index, engine, registry: after }); await save();
      if (arm === 'repaired') assert.deepEqual(after, baseline, 'Repaired engine capture retained new SDK handles');
    }
    if (arm === 'old') assert((await registry()).size > baseline.size, 'Old transport did not reproduce retention');
  }
  result.businessAfter = JSON.parse(await business()); assert.deepEqual(result.businessAfter, result.businessBefore);
  result.pidsAfter = {};
  for (const key of ['app', 'view', 'ui']) result.pidsAfter[key] = await invoke('getProcessId', previous[key].id);
  assert.deepEqual(result.pidsAfter, result.pidsBefore);
  result.retainedAfter = await retained(); assert.deepEqual(result.retainedAfter, result.retainedBefore);
  await verifyHashes(root, result.inputs);
  result.artifacts = await hashFiles(run.results, ['before.mjs', 'after.mjs', 'probe.mjs']);
  result.state = 'complete'; await save(); completeRun(run);
} catch (error) {
  result.state = 'failed'; result.error = error.stack; await save(); failRun(run, error); process.exitCode = 1;
} finally {
  mini?.disconnect(); relay?.disconnect();
  console.log(JSON.stringify({ directory: run.results, state: result.state, baseline: result.baseline?.size,
    captures: result.captures.map(v => ({ arm: v.arm, index: v.index, handles: v.registry.size })), error: result.error }));
}
