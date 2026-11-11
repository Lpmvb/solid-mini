import assert from 'node:assert/strict';
import { readFile, writeFile, copyFile } from 'node:fs/promises';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { bounded } from './wechat-appservice.mjs';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), source = process.argv[2], port = Number(process.argv[3]);
assert(source && Number.isInteger(port), 'Pass failed matrix results.json and its preserved port');
const matrix = JSON.parse(await readFile(source));
assert.equal(matrix.state, 'failed');
assert.match(matrix.error, /Component row witness ids invalid/);
const initialFile = path.join(path.dirname(source), matrix.witnessFailure.file);
const initial = JSON.parse(await readFile(initialFile));
const native = new Map();
for (const [index, measured] of initial.measured.entries()) {
  const host = { index, ...measured.identity, returnedId: measured.row.dataset.id };
  native.set(host.nativeId, [...(native.get(host.nativeId) ?? []), host]);
}
const collisions = [...native].filter(([, hosts]) => hosts.length > 1);
assert(collisions.length > 0);
const affected = collisions.flatMap(([, hosts]) => hosts);
const run = runPaths(root, 'component-identity-failure'); await reserveRun(run);
const result = { state: 'running', source, port, collisions,
  scope: 'Read-only capture of a naturally failed matrix. Reread only affected existing component witnesses, independently validate every browser DOM row, preserve business state and existing process identities. Capture completion does not complete the matrix.' };
const save = () => writeFile(path.join(run.results, 'capture.json'), JSON.stringify(result, null, 2) + '\n');
let mini, relay;
try {
  result.inputs = await hashFiles(root, ['benchmarks/capture-component-identity-failure.mjs', source,
    initialFile, 'benchmarks/wechat-appservice.mjs', 'benchmarks/shared/evidence.mjs']);
  assert.equal(result.inputs[initialFile], matrix.witnessFailure.hashes[matrix.witnessFailure.file]);
  await verifyHashes(matrix.projectEvidence.project, matrix.projectEvidence.projectHashes);
  await copyFile(initialFile, path.join(run.results, 'initial.json'));
  mini = await bounded(automator.connect({ wsEndpoint: `ws://127.0.0.1:${port}` }), 'Connect preserved identity failure');
  relay = await bounded(automator.connect({ wsEndpoint: 'ws://127.0.0.1:9518' }), 'Connect independent discovery relay');
  const invoke = (service, method, ...args) => bounded(relay.evaluate((service, method, args) =>
    top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', service, method, ...args), service, method, args), method);
  const service = (method, ...args) => invoke('IWebviewManagerServiceMain', method, ...args);
  const state = async () => JSON.parse(await bounded(mini.evaluate(() => {
    const page = getCurrentPages().slice(-1)[0];
    return JSON.stringify({ build: getApp().__benchmarkBuild, route: page.route, origin: location.origin,
      data: page.data, stats: page.__componentStats(),
      jobs: Object.entries(getApp().__benchmarkLongCalls ?? {}).map(([id, job]) => ({ id, state: job.state, error: job.error })) });
  }), 'Read preserved business state'));
  result.before = await state();
  assert.equal(result.before.build, matrix.projectEvidence.buildId);
  assert.equal(result.before.route, `pages/${matrix.pendingSample.arm}/index`);
  const snapshot = await invoke('IProxyService', 'getWebContentsSnapshot');
  const views = snapshot.filter(item => item.url.startsWith(result.before.origin + '/'));
  const view = views.find(item => item.url.endsWith('/__pageframe__/' + result.before.route));
  const app = views.find(item => item.url.includes('/appservice/'));
  const ui = snapshot.find(item => item.url.startsWith('file:') &&
    new URL(item.url).searchParams.get('projectpath') === matrix.projectEvidence.project);
  assert(view && app && ui, 'Discover actual view, AppService and project path');
  result.context = { ui, app, view };
  const ids = [...new Set([ui.id, app.id, view.id, 752, 757, 759, 762, 764, 792, 794, 801])];
  const processes = async () => Object.fromEntries(await Promise.all(ids.map(async id => [id, await service('getProcessId', id)])));
  result.processesBefore = await processes();
  for (const target of [ui, app, view]) assert(result.processesBefore[target.id] > 0);
  const indices = affected.map(host => host.index);
  const repeated = JSON.parse(await bounded(mini.evaluate(async indices => {
    const instances = [...getCurrentPages().slice(-1)[0].__componentInstances];
    return JSON.stringify(await Promise.all(indices.map(async index => ({ index, measured: await instances[index].witness() }))));
  }, indices), 'Reread only colliding component hosts'));
  await writeFile(path.join(run.results, 'repeated.json'), JSON.stringify(repeated) + '\n', { flag: 'wx' });
  for (const item of repeated) assert.deepEqual(item.measured, initial.measured[item.index]);
  await service('attachDebugger', view.id);
  const evaluate = async expression => {
    const response = await service('sendDebuggerCommand', view.id, 'Runtime.evaluate', { expression, returnByValue: true });
    assert(!response.exceptionDetails, JSON.stringify(response.exceptionDetails));
    return response.result.value;
  };
  const dom = await evaluate(`(()=>[...document.querySelectorAll('.window-row')].map(node=>({dataset:{...node.dataset},
    width:node.getBoundingClientRect().width,height:node.getBoundingClientRect().height,
    high:node.querySelector('.window-high')?.textContent??null,low:node.querySelector('.window-low')?.textContent??null})))()`);
  await writeFile(path.join(run.results, 'dom.json'), JSON.stringify(dom) + '\n', { flag: 'wx' });
  assert.equal(dom.length, initial.rendered.length);
  assert.equal(new Set(dom.map(row => row.dataset.id)).size, dom.length);
  for (const [index, row] of dom.entries()) {
    const prop = initial.rendered[index];
    assert(prop.meta && typeof prop.amount === 'number', 'This capture validates scalar component props');
    for (const [key, value] of Object.entries({ ...prop.meta, amount: prop.amount })) assert.equal(row.dataset[key], String(value));
    assert(row.width > 0 && row.height === 32);
    assert.equal(row.high, prop.amount >= 20 ? 'HIGH' : null);
    assert.equal(row.low, prop.amount < 20 ? 'LOW' : null);
  }
  result.mapping = await evaluate(`(()=>{const api=globalThis.__virtualDOM__;const allocator=api.getTreeManagerByPageId(0).nodeId;
    return {allocator:String(Object.getPrototypeOf(allocator).allocNodeId),mapped:${JSON.stringify(collisions.map(([id]) => id))}.map(id=>{
      const node=allocator._idNodeMap.get(id);const data=node?.__propData;
      return {nativeId:id,tag:node?.tagName,id:data?.meta?.id??data?.id,amount:data?.amount};})}})()`);
  for (const mapped of result.mapping.mapped) {
    const hosts = native.get(mapped.nativeId);
    assert.equal(mapped.id, hosts.at(-1).expectedId);
  }
  result.dom = { rows: dom.length, uniqueIds: dom.length, allFields: true, order: true, size: true, branches: true };
  result.after = await state(); assert.deepEqual(result.after, result.before);
  result.processesAfter = await processes(); assert.deepEqual(result.processesAfter, result.processesBefore);
  for (const check of matrix.correctness) for (const key of ['model', 'view', 'wxml', 'branches', 'callback', 'replay', 'patchKeys']) assert.equal(check[key], true);
  result.matrix = { state: matrix.state, acceptedSamples: matrix.measurements.length, correctness: matrix.correctness.length,
    preheat: matrix.correctness.filter(check => check.round === -1).length,
    exceptions: matrix.exceptions.length, transportRecoveries: matrix.transportRecoveries.length,
    pending: { round: matrix.pendingSample.round, arm: matrix.pendingSample.arm, n: matrix.pendingSample.n, id: matrix.pendingSample.id } };
  await verifyHashes(root, result.inputs);
  await verifyHashes(matrix.projectEvidence.project, matrix.projectEvidence.projectHashes);
  result.artifacts = await hashFiles(run.results, ['initial.json', 'repeated.json', 'dom.json']);
  result.conclusion = 'The SDK maps two simultaneous component hosts to one native ID. The earlier scoped query reproducibly returns the later row. Every actual DOM row is correct. This is an identity failure, not a callback timeout; the matrix remains failed.';
  result.state = 'complete'; await save(); completeRun(run);
  console.log(JSON.stringify({ directory: run.results, matrix: result.matrix, collisions, dom: result.dom }));
} catch (error) { result.state = 'failed'; result.error = error.stack; await save(); failRun(run, error); throw error; }
finally { mini?.disconnect(); relay?.disconnect(); }
