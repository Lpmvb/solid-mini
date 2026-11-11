import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { bounded } from './wechat-appservice.mjs';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), source = process.argv[2], port = Number(process.argv[3]);
const prior = JSON.parse(await readFile(source));
assert.equal(prior.state, 'complete'); assert.equal(prior.port, port);
const probe = JSON.parse(await readFile(prior.source));
const view = prior.context.find(view => view.url.includes('/__pageframe__/'));
const run = runPaths(root, 'dual-list-flow-stall'); await reserveRun(run);
const result = { state: 'running', source, port,
  scope: 'Read-only actual SDK flow and component data-proxy state after the failed dual-list install. No flow advancement, data updates, callback invocation, exception reconstruction or SDK patch. A stuck execution flag alone does not identify the thrown exception.' };
let mini, relay;
try {
  result.inputs = await hashFiles(root, ['benchmarks/capture-dual-list-flow-stall.mjs', source, prior.source,
    'benchmarks/wechat-appservice.mjs', 'benchmarks/shared/evidence.mjs']);
  await verifyHashes(probe.project.path, probe.project.hashes);
  mini = await bounded(automator.connect({ wsEndpoint: `ws://127.0.0.1:${port}` }), 'Connect retained dual list');
  relay = await bounded(automator.connect({ wsEndpoint: 'ws://127.0.0.1:9518' }), 'Connect debugger relay');
  const state = async () => JSON.parse(await bounded(mini.evaluate(() => {
    const page = getCurrentPages().slice(-1)[0], panel = page.selectComponent('#panel');
    return JSON.stringify({ build: getApp().__benchmarkBuild, origin: location.origin, route: page.route,
      nativeId: panel.__wxExparserNodeId__, data: panel.data, trace: panel.__listTrace, lifecycle: getApp().__listLifecycle });
  }), 'Read retained component'));
  result.before = await state(); assert.equal(result.before.build, probe.project.buildId);
  assert.equal(result.before.origin + '/__pageframe__/' + result.before.route, view.url);
  const service = (method, ...args) => bounded(relay.evaluate((method, args) =>
    top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', 'IWebviewManagerServiceMain', method, ...args), method, args), method);
  result.pid = await service('getProcessId', view.id); assert(result.pid > 0);
  await service('attachDebugger', view.id);
  const expression = `(()=>{const manager=globalThis.__virtualDOM__.getTreeManagerByPageId(0),flow=manager.operationFlow,
    iterator=flow.iterator,node=manager.nodeId._idNodeMap.get(${JSON.stringify(result.before.nativeId)}),proxy=node.__dataProxy;
    return{flow:{iteratorRunning:flow._iteratorRunning,depth:flow._depth,blockCount:flow._blockCount,
      blocked:flow._blocked.length,received:flow._received.length,cache:flow._cache.length,
      pendingCallbacks:[...flow._pendingSetDataCallbacks],flushingBlocked:flow._flushingBlocked},
      iterator:{depth:iterator._depth,remaining:iterator._arr},
      nativeData:{items:proxy._data.items.length,mirror:proxy._data.mirror.length,
        doingUpdates:proxy._doingUpdates,recursiveUpdateLevel:proxy._recUpdateLevel,changes:proxy._changes},
      dom:{elements:document.querySelectorAll('*').length,primary:document.querySelectorAll('.panel-row').length,
        mirror:document.querySelectorAll('.mirror-row').length,bodyPrefix:document.body.innerHTML.slice(0,2000)},
      sources:{consumeFlow:String(flow.consumeFlow),onFinished:String(flow.onFinished),
        doUpdates:String(proxy.doUpdates),beforeUpdate:String(proxy._beforeUpdateCb),update:String(proxy._updateCb),
        templateUpdate:String(node.__templateInstance.updateValues),templateBefore:String(node.__templateInstance.beforeUpdateValues),
        iteratorStart:String(iterator._startCb),iteratorNext:String(iterator.nextStep)}}})()`;
  const response = await service('sendDebuggerCommand', view.id, 'Runtime.evaluate', { expression, returnByValue: true });
  assert(!response.exceptionDetails, JSON.stringify(response.exceptionDetails));
  result.actual = response.result.value;
  assert.equal(result.actual.flow.iteratorRunning, true);
  assert.equal(result.actual.flow.pendingCallbacks.length, 1);
  assert.deepEqual(result.actual.iterator.remaining, [[2, 0]]);
  assert.equal(result.actual.nativeData.items, 5000); assert.equal(result.actual.nativeData.mirror, 5000);
  assert.equal(result.actual.dom.primary, 0); assert.equal(result.actual.dom.mirror, 0);
  result.after = await state(); assert.deepEqual(result.after, result.before);
  assert.equal(await service('getProcessId', view.id), result.pid);
  await verifyHashes(root, result.inputs); await verifyHashes(probe.project.path, probe.project.hashes);
  result.conclusion = 'The native view received both 5000-row arrays, but the SDK flow is still marked executing with one callback pending and only the closing instruction unconsumed. The data proxy remains at recursive-update level 1 and actual DOM retains only the initial title. Together with the idle CPU capture, this isolates a stalled view-side update rather than active rendering or AppService computation. The original exception and trigger remain unproved.';
  result.state = 'complete';
  await writeFile(path.join(run.results, 'capture.json'), JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
  completeRun(run);
  console.log(JSON.stringify({ directory: run.results, flow: result.actual.flow,
    iterator: result.actual.iterator, nativeData: result.actual.nativeData, dom: result.actual.dom }));
} catch (error) {
  result.state = 'failed'; result.error = error.stack;
  await writeFile(path.join(run.results, 'capture.json'), JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
  failRun(run, error); throw error;
} finally { mini?.disconnect(); relay?.disconnect(); }
