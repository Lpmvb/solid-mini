import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { bounded } from './wechat-appservice.mjs';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), source = process.argv[2]; assert(source);
const prior = JSON.parse(await readFile(source)); assert.equal(prior.state, 'failed');
assert.equal(prior.samples.length, 0); assert.equal(prior.checks.length, 18);
const engine = prior.engines[0].engine;
const run = runPaths(root, 'glass-easel-document-recovery'); await reserveRun(run);
const result = { state: 'running', source, engine,
  scope: 'Independent healthy relay: capture current 1000-row business/trace, request one real backend render to drain diagnostic pseudo-style queries, poll its actual callback, remove only this failed probe\'s two methods and verify business/trace/engine/process unchanged. No navigation, business submission, manual callback, SDK edit, GC or historical-result rewrite.' };
let relay, mini;
try {
  result.inputs = await hashFiles(root, [source, 'benchmarks/recover-glass-easel-document-read.mjs',
    'benchmarks/wechat-appservice.mjs', 'benchmarks/shared/evidence.mjs']);
  relay = await bounded(automator.connect({ wsEndpoint: 'ws://127.0.0.1:9518' }), 'Connect independent recovery relay');
  const invoke = async (method, ...args) => JSON.parse(await bounded(relay.evaluate(async (method, args) =>
    JSON.stringify(await top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', 'IWebviewManagerServiceMain', method, ...args)),
  method, args), `Recovery ${method}`));
  const evaluate = async expression => {
    const r = await invoke('sendDebuggerCommand', engine.app.id, 'Runtime.evaluate', {
      expression, contextId: engine.context.id, returnByValue: true });
    assert(!r.exceptionDetails, JSON.stringify(r.exceptionDetails)); return r.result.value;
  };
  const state = `(()=>{const a=__glassEaselAdapter__,e=a.getAppServiceEngine(),p=e.getCurrentPages().slice(-1)[0],
    t=__inspectee__._inspectee.adapters.DOM.tree;return{route:p.route,data:p.data,model:p.windowModel(),
      trace:Object.fromEntries(['pending','calls','bytes','peak','lastCallback'].map(k=>[k,p.__window[k]])),
      observation:t._enableObservation,dom:__inspectee__._inspectee.adapters.DOM.enabled};})()`;
  result.pidBefore = await invoke('getProcessId', engine.app.id);
  result.before = await evaluate(state); assert.equal(result.before.model.length, 1000);
  result.request = await evaluate(`(()=>{if(globalThis.__glassDocumentRecovery)throw Error('Recovery already exists');
    const a=__glassEaselAdapter__,p=a.getAppServiceEngine().getCurrentPages().slice(-1)[0],
      b=a.getEnv().pages.get(p.__wxWebviewId__).renderBackend;
    const s=globalThis.__glassDocumentRecovery={started:Date.now(),state:'running'};
    b.channel.render(()=>{s.state='complete';s.ended=Date.now()});return{...s};})()`);
  for (let attempt = 0; attempt < 50; attempt++) {
    result.callback = await evaluate(`({...globalThis.__glassDocumentRecovery})`);
    if (result.callback.state === 'complete') break;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.equal(result.callback.state, 'complete', 'Do not synthesize the native render callback');
  result.after = await evaluate(state); assert.deepEqual(result.after, result.before);
  result.cleanup = await evaluate(`(()=>{const p=__glassEaselAdapter__.getAppServiceEngine().getCurrentPages().slice(-1)[0];
    p.__glassObservationCleanup?.();delete globalThis.__glassDocumentRecovery;
    return{wrapper:typeof p.__glassObservationMeasure,cleanup:typeof p.__glassObservationCleanup};})()`);
  assert.deepEqual(result.cleanup, { wrapper: 'undefined', cleanup: 'undefined' });
  result.pidAfter = await invoke('getProcessId', engine.app.id); assert.equal(result.pidAfter, result.pidBefore);
  mini = await bounded(automator.connect({ wsEndpoint: `ws://127.0.0.1:${prior.port}` }), 'Reconnect original project');
  result.automator = await bounded(mini.evaluate(() => JSON.stringify({ route: getCurrentPages().slice(-1)[0].route })), 'Original automator read');
  assert.equal(JSON.parse(result.automator).route, result.before.route);
  await verifyHashes(root, result.inputs); result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); throw error; }
finally {
  relay?.disconnect(); mini?.disconnect();
  await writeFile(path.join(run.results, 'recovery.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ directory: run.results, state: result.state, callback: result.callback, cleanup: result.cleanup, error: result.error }));
}
