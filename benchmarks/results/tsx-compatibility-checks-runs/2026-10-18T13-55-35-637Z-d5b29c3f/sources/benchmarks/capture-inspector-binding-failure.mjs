import assert from 'node:assert/strict';
import { cp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { bounded } from './wechat-appservice.mjs';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), source = path.relative(root, path.resolve(process.argv[2]));
const run = runPaths(root, 'inspector-binding-failure'); await reserveRun(run);
const result = { state: 'running', source, limits: 'Read only the existing UI observer closure and exact process IDs after a failed binding. No view evaluation, domain enable/disable, resume, cleanup, navigation or business operation.' };
let mini;
try {
  const p = JSON.parse(await readFile(source)); assert.equal(p.state, 'failed');
  const leg = p.legs.at(-1); assert(leg.bindingStart?.started && !leg.binding);
  const script = 'benchmarks/capture-inspector-binding-failure.mjs';
  result.inputs = await hashFiles(root, [source, script, 'benchmarks/wechat-appservice.mjs', 'benchmarks/shared/evidence.mjs']);
  await cp(script, path.join(run.results, 'capture.mjs'), { errorOnExist: true });
  await verifyHashes(p.project.project, p.project.projectHashes);
  mini = await bounded(automator.connect({ wsEndpoint: `ws://127.0.0.1:${p.port}` }), 'Connect failed binding read-only');
  const service = async (method, ...args) => JSON.parse(await bounded(mini.evaluate(async (method, args) =>
    JSON.stringify({ value: await top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', 'IWebviewManagerServiceMain', method, ...args) }), method, args), method)).value;
  const pids = async () => Object.fromEntries(await Promise.all(['app', 'view', 'ui'].map(async key => [key, await service('getProcessId', p.engine[key].id)])));
  result.pidsBefore = await pids(); assert.deepEqual(result.pidsBefore, p.pidsBefore);
  const command = (method, params) => service('sendDebuggerCommand', p.engine.ui.id, method, params);
  const checked = r => { assert(!r.exceptionDetails, JSON.stringify(r.exceptionDetails)); return r.result; };
  // The unique UI key is retained in the exact owned stop function's source scopes.
  const keys = checked(await command('Runtime.evaluate', { returnByValue: true,
    expression: "Object.getOwnPropertyNames(globalThis).filter(k=>k.startsWith('__solidMiniConsumers_')&&k.endsWith('-binding-" + leg.index + "'))" })).value;
  assert.equal(keys.length, 1); result.key = keys[0];
  const group = 'binding-failure-' + p.project.buildId;
  const fn = checked(await command('Runtime.evaluate', { expression: `globalThis[${JSON.stringify(result.key)}].stop`, objectGroup: group }));
  const properties = await command('Runtime.getProperties', { objectId: fn.objectId, ownProperties: false });
  const scopeList = properties.internalProperties.find(p => p.name === '[[Scopes]]').value.objectId;
  const list = await command('Runtime.getProperties', { objectId: scopeList, ownProperties: true });
  const candidates = [];
  for (const scope of list.result.filter(p => /^\d+$/.test(p.name) && p.value.description.startsWith('Closure'))) {
    const fields = await command('Runtime.getProperties', { objectId: scope.value.objectId, ownProperties: true });
    const out = fields.result.find(p => p.name === 'out')?.value;
    if (out?.objectId) candidates.push(out.objectId);
  }
  assert.equal(candidates.length, 1);
  result.observer = checked(await command('Runtime.callFunctionOn', { objectId: candidates[0],
    functionDeclaration: 'function(){return JSON.stringify(this)}', returnByValue: true })).value;
  result.observer = JSON.parse(result.observer);
  assert.deepEqual(result.observer.breakpoints.map(({ removed, ...b }) => b), leg.bindingStart.breakpoints);
  if (process.argv.includes('--logical')) {
    result.logical = checked(await service('sendDebuggerCommand', p.engine.app.id, 'Runtime.evaluate', {
      contextId: p.engine.context.id, returnByValue: true, expression: `(()=>{
        const page=__glassEaselAdapter__.getAppServiceEngine().getCurrentPages().at(-1);
        return{route:page.route,label:page.data.label,jobs:page.__consumerJobs??null,
          apply:String(page.consumerApply),setData:String(page.setData),keys:Object.keys(page).slice(0,100)};})()` })).value;
    assert.equal(result.logical.route, p.engine.logical.route);
    assert(result.logical.setData.length <= 16000);
  }
  await command('Runtime.releaseObjectGroup', { objectGroup: group }); result.handlesReleased = true;
  result.pidsAfter = await pids(); assert.deepEqual(result.pidsAfter, result.pidsBefore);
  await verifyHashes(root, result.inputs); result.artifacts = await hashFiles(run.results, ['capture.mjs']);
  result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
finally { mini?.disconnect(); await writeFile(path.join(run.results, 'capture.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ directory: run.results, state: result.state, observer: result.observer, error: result.error })); }
