import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { bounded } from './wechat-appservice.mjs';
import { readWeChatComponentEngine } from './shared/wechat-component-engine.mjs';
import { runPaths, reserveRun, hashFiles, verifyHashes, completeRun, failRun } from './shared/evidence.mjs';

const root = process.cwd(), source = process.argv[2]; assert(source);
const prior = JSON.parse(await readFile(source));
assert.equal(prior.state, 'failed'); assert.equal(prior.port, 9540);
assert.equal(prior.checks.length, 1); assert(prior.error.includes('Page CSS crossed isolated component boundary'));
const run = runPaths(root, 'retained-tsx-app'); await reserveRun(run);
const result = { state: 'running', source,
  scope: 'Read retained TSX initial scene, actual engine and native DOM styles. No event, navigation, rebuild or restart.' };
let mini;
try {
  result.inputs = await hashFiles(root, [source, 'benchmarks/inspect-retained-tsx-app.mjs',
    'benchmarks/shared/wechat-component-engine.mjs', 'benchmarks/wechat-appservice.mjs', 'benchmarks/shared/evidence.mjs']);
  await verifyHashes(prior.project, prior.artifacts);
  mini = await bounded(automator.connect({ wsEndpoint: `ws://127.0.0.1:${prior.port}` }), 'Retained TSX connection');
  result.engine = await readWeChatComponentEngine(mini, prior.project, prior.buildId);
  const invoke = async (method, ...args) => JSON.parse(await bounded(mini.evaluate(async (method, args) =>
    JSON.stringify({ value: await top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', 'IWebviewManagerServiceMain', method, ...args) }),
  method, args), method)).value;
  const response = await invoke('sendDebuggerCommand', result.engine.view.id, 'Runtime.evaluate', {
    returnByValue: true, expression: `(()=>{const cards=[...document.querySelectorAll('*')].filter(n=>[...n.classList].some(c=>c==='native-card'||c.endsWith('--native-card')));
      return cards.map(n=>({tag:n.tagName,id:n.id,class:n.className,backgroundColor:getComputedStyle(n).backgroundColor,
        parent:{tag:n.parentElement?.tagName,id:n.parentElement?.id},text:n.textContent}));})()` });
  assert(!response.exceptionDetails, JSON.stringify(response.exceptionDetails));
  result.cards = response.result.value;
  const logical = await invoke('sendDebuggerCommand', result.engine.app.id, 'Runtime.evaluate', {
    returnByValue: true, contextId: result.engine.context.id,
    expression: `(()=>{const a=__glassEaselAdapter__,e=a.getAppServiceEngine();return e.getCurrentPages().map(p=>{
      const page=a.getEnv().pages.get(p.__wxWebviewId__),b=page.renderBackend;
      return{route:p.route,pageId:p.__wxWebviewId__,hosts:b._elementIdMap.filter(n=>n?.__wxElement?.tagName==='native-counter').map(n=>{
        const node=n.__wxElement,c=node.getMethodCaller();return{nativeId:page.getNodeId(node),backendId:n._id,
          attached:node._$attached,publicId:node.id,callerId:c.id,properties:{value:c.properties.value,settings:c.properties.settings},
          reverseMatches:b._elementIdMap[n._id]===n&&node.getBackendElement()===n};})};});})()` });
  assert(!logical.exceptionDetails, JSON.stringify(logical.exceptionDetails)); result.logical = logical.result.value;
  const native = await invoke('sendDebuggerCommand', result.engine.view.id, 'Runtime.evaluate', {
    returnByValue: true, expression: `(()=>{const e=__glassEaselAdapter__.getEnv();return [...document.querySelectorAll('wx-native-counter')].map(host=>{
      const n=host.__wxElement,id=e.getNodeId(n);return{nativeId:id,publicId:host.id,reverseMatches:e.getNodeById(id)===n,
        children:[...host.children].map(c=>({tag:c.tagName,id:c.id})),
        descendants:[...host.querySelectorAll('*')].map(n=>({tag:n.tagName,id:n.id,logicalId:n.__wxElement?.id,
          dataset:n.__wxElement?.dataset,class:n.className,text:n.textContent.slice(0,120)})),
        slots:[...host.querySelectorAll('[slot]')].map(n=>({id:n.id,name:n.getAttribute('slot'),text:n.textContent}))};});})()` });
  assert(!native.exceptionDetails, JSON.stringify(native.exceptionDetails)); result.native = native.result.value;
  assert.equal(result.engine.logical.framework, 'glass-easel'); assert.equal(result.engine.nativeView.framework, 'glass-easel');
  assert.equal(result.cards.length, 2); assert(result.cards.every(c => c.backgroundColor === 'rgb(255, 255, 255)'));
  await verifyHashes(root, result.inputs); await verifyHashes(prior.project, prior.artifacts);
  await writeFile(path.join(run.results, 'source.mjs'), await readFile(new URL(import.meta.url)), { flag: 'wx' });
  result.artifacts = await hashFiles(run.results, ['source.mjs']);
  result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
finally {
  mini?.disconnect(); await writeFile(path.join(run.results, 'inspection.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ directory: run.results, state: result.state, cards: result.cards,
    logical: result.logical, native: result.native, error: result.error }));
}
