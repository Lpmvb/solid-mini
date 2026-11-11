import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { bounded } from './wechat-appservice.mjs';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), source = process.argv[2]; assert(source, 'Pass the startup capture.json');
const prior = JSON.parse(await readFile(source)); assert.equal(prior.state, 'complete');
const run = runPaths(root, 'wechat-startup-console'); await reserveRun(run);
const result = { state: 'running', source, window: prior.window,
  scope: 'Read the selected failed project UI console history using Runtime.enable. Export only error descriptions and error-related string arguments, never arbitrary console object values. No compilation, console deletion or restart.' };
let mini;
try {
  result.inputs = await hashFiles(root, ['benchmarks/capture-wechat-startup-console.mjs', source,
    'benchmarks/wechat-appservice.mjs', 'benchmarks/shared/evidence.mjs']);
  mini = await bounded(automator.connect({ wsEndpoint: 'ws://127.0.0.1:9516' }), 'Connect startup console capture');
  result.errors = await bounded(mini.evaluate(async id => {
    const msg = top.__global__.__messager__, events = []; let total = 0;
    const invoke = (method, ...args) => msg.invoke('RENDERER_PROJECT', '13', 'IWebviewManagerServiceMain', method, id, ...args);
    const event = await invoke('onDynamicEvent', 'debuggerMessage');
    const subscription = await event(event => {
      if (event.method === 'Runtime.consoleAPICalled' && event.params.type === 'error') {
        const args = event.params.args.map(arg => arg.subtype === 'error' ? arg.description : arg.type === 'string'
          && /error|fail|undefined|编译|错误/i.test(arg.value) ? arg.value : `<${arg.type}>`);
        events.push({ method: event.method, type: event.params.type, timestamp: event.params.timestamp, args,
          frames: event.params.stackTrace?.callFrames?.slice(0, 6).map(({ functionName, url, lineNumber, columnNumber }) => ({ functionName, url, lineNumber, columnNumber })) });
      } else if (event.method === 'Runtime.exceptionThrown') {
        const d = event.params.exceptionDetails;
        events.push({ method: event.method, text: d.text, exception: d.exception?.subtype === 'error' ? d.exception.description : '<non-error value omitted>' });
      }
      else return;
      total++; if (events.length > 128) events.shift();
    });
    try { await invoke('sendDebuggerCommand', 'Runtime.enable'); return { total, events }; }
    finally { await subscription.dispose(); await invoke('sendDebuggerCommand', 'Runtime.disable'); }
  }, prior.window.id), 'Read selected startup errors');
  await verifyHashes(root, result.inputs); result.state = 'complete';
} catch (error) { result.state = 'failed'; result.error = error.stack; }
finally {
  mini?.disconnect(); await writeFile(path.join(run.results, 'capture.json'), JSON.stringify(result, null, 2) + '\n');
  if (result.state === 'complete') completeRun(run); else failRun(run, new Error(result.error));
  console.log(JSON.stringify({ directory: run.results, state: result.state, total: result.errors?.total,
    relevant: result.errors?.events.filter(e => e.args?.some(a => /launch error|simulator launch|path.*undefined/i.test(a))), error: result.error }));
  if (result.state !== 'complete') process.exitCode = 1;
}
