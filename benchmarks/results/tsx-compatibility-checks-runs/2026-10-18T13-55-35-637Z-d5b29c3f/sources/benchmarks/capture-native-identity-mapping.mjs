import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { bounded } from './wechat-appservice.mjs';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd();
const source = 'benchmarks/results/native-identity-collision-runs/2026-10-15T01-32-38-910Z-bcb4a975/capture.json';
const collision = JSON.parse(await readFile(source));
const experiment = JSON.parse(await readFile(JSON.parse(await readFile(collision.source)).source));
const view = experiment.context.views.find(item => item.url.includes('/__pageframe__/pages/native-value-component/index'));
const run = runPaths(root, 'native-identity-mapping'); await reserveRun(run);
const result = { state: 'running', source,
  scope: 'Read the actual live SDK node-ID map and its methods. No allocator replacement, forced randomness, navigation, row updates or debugger-cache changes.' };
let mini;
const state = () => mini.evaluate(() => {
  const page = getCurrentPages().slice(-1)[0];
  return { build: getApp().__benchmarkBuild, route: page.route, origin: location.origin,
    stats: page.__componentStats(), queryIn: String(Object.getOwnPropertyDescriptor(Object.getPrototypeOf(page.createSelectorQuery()), 'in').value) };
});
try {
  result.inputs = await hashFiles(root, ['benchmarks/capture-native-identity-mapping.mjs', source,
    'benchmarks/wechat-appservice.mjs', 'benchmarks/shared/evidence.mjs']);
  await verifyHashes(experiment.project.path, experiment.project.hashes);
  mini = await bounded(automator.connect({ wsEndpoint: `ws://127.0.0.1:${experiment.port}` }), 'Connect preserved collision');
  result.before = await state();
  assert.equal(result.before.origin, experiment.context.origin);
  assert.equal(result.before.build, experiment.project.buildId);
  const ids = collision.initial.collisions.map(([id]) => id);
  const expression = `(()=>{const api=globalThis.__virtualDOM__;
    const manager=api.getTreeManagerByPageId(0),allocator=manager.nodeId;
    const describe=node=>node?{nativeId:node.__wxTmplId,tag:node.tagName??null,
      propertyId:node.properties?.meta?.id??node.properties?.row?.id??null,
      rowIds:[...(node.getDomElement?.()?.querySelectorAll?.('.window-row')??[])].map(n=>n.dataset.id)}:null;
    return{apiMethods:['getNodeById','getNodeId','getTreeManagerByPageId'].map(name=>({name,source:String(api[name])})),
      allocatorKeys:Object.keys(allocator),
      methods:['getNodeById','getNodeId','allocNodeId','removeNode'].map(name=>({name,source:String(allocator[name])})),
      mapSize:allocator._idNodeMap.size,entries:${JSON.stringify(ids)}.map(id=>({id,
        api:describe(api.getNodeById(id,0)),map:describe(allocator._idNodeMap.get(id)),
        sameObject:api.getNodeById(id,0)===allocator._idNodeMap.get(id)}))};})()`;
  const response = await bounded(mini.evaluate((id, expression) => top.__global__.__messager__.invoke(
    'RENDERER_PROJECT', '13', 'IWebviewManagerServiceMain', 'sendDebuggerCommand', id,
    'Runtime.evaluate', { expression, returnByValue: true }), view.id, expression), 'Read live node-ID mapping');
  assert(!response.exceptionDetails, JSON.stringify(response.exceptionDetails));
  result.mapping = response.result.value;
  assert(result.mapping.mapSize >= 5000);
  assert(result.mapping.methods.find(item => item.name === 'allocNodeId').source.includes('_idNodeMap.set'));
  assert(result.mapping.entries.every(item => item.sameObject && item.map.nativeId === item.id));
  result.after = await state(); assert.deepEqual(result.after, result.before);
  await verifyHashes(root, result.inputs); await verifyHashes(experiment.project.path, experiment.project.hashes);
  result.state = 'complete';
} catch (error) { result.state = 'failed'; result.error = error.stack; }
finally {
  mini?.disconnect();
  await writeFile(path.join(run.results, 'capture.json'), JSON.stringify(result, null, 2) + '\n');
  if (result.state === 'complete') completeRun(run); else failRun(run, new Error(result.error));
  console.log(JSON.stringify({ directory: run.results, state: result.state, mapping: result.mapping, error: result.error }));
  if (result.state !== 'complete') process.exitCode = 1;
}
