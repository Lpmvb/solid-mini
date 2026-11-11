import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { cp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { bounded } from './wechat-appservice.mjs';
import { verifyWeChatBuild } from './shared/wechat-evidence.mjs';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), source = path.relative(root, path.resolve(process.argv[2]));
const run = runPaths(root, 'inspector-consumer-surface'); await reserveRun(run);
const result = { state: 'running', source, limits: 'Bounded read-only function source, scope field names/types and exact PID reads on a failed preparation scene. No debugger-domain enable/disable, navigation, business call, listener registration or restoration. Remote handles created by this capture alone are released.' };
let mini;
try {
  const p = JSON.parse(await readFile(source)); assert.equal(p.state, 'failed'); assert(p.engine && p.pidsBefore);
  const script = 'benchmarks/capture-inspector-consumer-surface.mjs';
  result.inputs = await hashFiles(root, [source, script, 'benchmarks/wechat-appservice.mjs', 'benchmarks/shared/wechat-evidence.mjs', 'benchmarks/shared/evidence.mjs']);
  await cp(script, path.join(run.results, 'capture.mjs'), { errorOnExist: true });
  await verifyHashes(p.project.project, p.project.projectHashes);
  mini = await bounded(automator.connect({ wsEndpoint: `ws://127.0.0.1:${p.port}` }), 'Connect failed preparation read-only');
  await verifyWeChatBuild(mini, p.project.buildId, bounded);
  const service = async (method, ...args) => JSON.parse(await bounded(mini.evaluate(async (method, args) =>
    JSON.stringify({ value: await top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', 'IWebviewManagerServiceMain', method, ...args) }), method, args), method)).value;
  const pids = async () => Object.fromEntries(await Promise.all(['app', 'view', 'ui'].map(async key => [key, await service('getProcessId', p.engine[key].id)])));
  result.pidsBefore = await pids(); assert.deepEqual(result.pidsBefore, p.pidsBefore);
  const command = (method, params) => service('sendDebuggerCommand', p.engine.view.id, method, params);
  const checked = r => { assert(!r.exceptionDetails, JSON.stringify(r.exceptionDetails)); return r.result; };
  const group = 'consumer-surface-' + randomUUID(); result.methods = [];
  result.dom = checked(await command('Runtime.evaluate', { returnByValue: true, expression: `({
    rows:[...document.querySelectorAll('.window-row')].slice(0,2).map(e=>({html:e.outerHTML.slice(0,1200),
      attributes:e.getAttributeNames().map(k=>[k,e.getAttribute(k)]),dataset:{...e.dataset},
      keys:Object.keys(e).slice(0,80)})),label:document.getElementById('consumer-style')?.textContent})` })).value;
  const ib = checked(await command('Runtime.evaluate', { expression: '__interfaceBuilder._isRenderReadyPromise', objectGroup: group }));
  const ibProperties = await command('Runtime.getProperties', { objectId: ib.objectId, ownProperties: true });
  result.ibReadiness = { promiseState: ibProperties.internalProperties.find(p => p.name === '[[PromiseState]]')?.value?.value,
    state: checked(await command('Runtime.evaluate', { returnByValue: true, expression: `({enabled:__interfaceBuilder._enabled,
      extend:__interfaceBuilder._allExtend,select:__interfaceBuilder.selectorService.isSelectMode,framework:globalThis.__componentFramework__})` })).value };
  result.nativeRoot = checked(await command('Runtime.evaluate', { returnByValue: true, expression: `(()=>{
    const root=globalThis.__DOMTree__,element=root?.getBackendElement?.();
    return{rootPresent:!!root,backendMethod:typeof root?.getBackendElement,
      connected:element?.isConnected??null,tag:element?.tagName??null,
      renderEvent:typeof wx?.onPageReRender}})()` })).value;
  result.targets = await bounded(mini.evaluate(async () => JSON.stringify(await top.__global__.__messager__.invoke(
    'RENDERER_PROJECT', '13', 'IProxyService', 'getWebContentsSnapshot'))), 'Read current target inventory');
  result.targets = JSON.parse(result.targets);
  let rawBridge;
  for (const method of process.argv.includes('--dom') ? [] : ['on', 'subscribe', 'raw-on', 'raw-subscribe']) {
    const raw = method.startsWith('raw-'), name = method.replace('raw-', '');
    const fn = checked(await command(raw ? 'Runtime.callFunctionOn' : 'Runtime.evaluate', raw
      ? { objectId: rawBridge, objectGroup: group, functionDeclaration: 'function(method){return this[method]}', arguments: [{ value: name }] }
      : { expression: `WeixinJSBridge.${name}`, objectGroup: group }));
    const props = await command('Runtime.getProperties', { objectId: fn.objectId, ownProperties: false });
    const scopes = props.internalProperties.find(p => p.name === '[[Scopes]]').value.objectId;
    const list = await command('Runtime.getProperties', { objectId: scopes, ownProperties: true });
    const data = { method, source: fn.description, location: props.internalProperties.find(p => p.name === '[[FunctionLocation]]')?.value.value, scopes: [] };
    assert(fn.description.length < 2000);
    for (const entry of list.result.filter(p => /^\d+$/.test(p.name))) {
      const scope = await command('Runtime.getProperties', { objectId: entry.value.objectId, ownProperties: true });
      if (method === 'on' && entry.value.description === 'Closure') rawBridge = scope.result.find(p => p.name === 'G')?.value?.objectId ?? rawBridge;
      data.scopes.push({ index: entry.name, description: entry.value.description,
        fields: entry.value.description === 'Global' ? [] : scope.result.slice(0, 64).map(p => ({ name: p.name, type: p.value?.type, subtype: p.value?.subtype })),
        fieldCount: scope.result.length });
    }
    result.methods.push(data);
  }
  await command('Runtime.releaseObjectGroup', { objectGroup: group }); result.handlesReleased = true;
  result.pidsAfter = await pids(); assert.deepEqual(result.pidsAfter, result.pidsBefore);
  await verifyHashes(root, result.inputs); result.artifacts = await hashFiles(run.results, ['capture.mjs']);
  result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
finally { mini?.disconnect(); await writeFile(path.join(run.results, 'capture.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ directory: run.results, state: result.state, pids: result.pidsAfter,
    ibReadiness: result.ibReadiness, nativeRoot: result.nativeRoot, targets: result.targets?.length, error: result.error })); }
