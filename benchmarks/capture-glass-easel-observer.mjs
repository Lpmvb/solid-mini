import assert from 'node:assert/strict';
import { readFile, writeFile, mkdtemp } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import automator from 'miniprogram-automator';
import { bounded } from './wechat-appservice.mjs';
import { readWeChatComponentEngine } from './shared/wechat-component-engine.mjs';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), source = process.argv[2]; assert(source);
const diagnostic = JSON.parse(await readFile(source)); assert.equal(diagnostic.state, 'complete');
const matrix = JSON.parse(await readFile(diagnostic.source)), evidence = matrix.projectEvidence;
const run = runPaths(root, 'glass-easel-observer'); await reserveRun(run);
const result = { state: 'running', source,
  scope: 'Read the actual hot observer script selected by the completed CPU profile, exact current project/engine and inspector shapes. No operation, navigation, disposal, toggle or SDK edit. Full injected source stays outside the repository; offsets, digests and focused excerpts are retained.' };
let mini;
try {
  const cpuFile = diagnostic.samples[0].profiles.find(p => p.target === 'app').cpu;
  const cpuPath = path.join(path.dirname(source), cpuFile), cpu = JSON.parse(await readFile(cpuPath));
  const frame = cpu.nodes.find(n => n.callFrame.functionName === 'onChildListChanged')?.callFrame;
  assert(frame?.scriptId); result.frame = frame;
  result.inputs = await hashFiles(root, [source, cpuPath, 'benchmarks/capture-glass-easel-observer.mjs',
    'benchmarks/shared/wechat-component-engine.mjs', 'benchmarks/wechat-appservice.mjs']);
  await verifyHashes(evidence.project, evidence.projectHashes);
  mini = await bounded(automator.connect({ wsEndpoint: `ws://127.0.0.1:${diagnostic.port}` }), 'Connect observer source');
  const engine = result.engine = await readWeChatComponentEngine(mini, evidence.project, evidence.buildId);
  assert.equal(engine.app.id, diagnostic.engines[0].engine.app.id);
  const command = async (method, params = {}) => JSON.parse(await bounded(mini.evaluate(async (id, method, params) =>
    JSON.stringify(await top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', 'IWebviewManagerServiceMain',
      'sendDebuggerCommand', id, method, params)), engine.app.id, method, params), `Observer CDP ${method}`, 30000));
  // The earlier source request proved this target's Debugger domain disabled.
  // Enable it only for this source read and always restore that state.
  await command('Debugger.enable');
  let response;
  try { response = await command('Debugger.getScriptSource', { scriptId: frame.scriptId }); }
  finally { await command('Debugger.disable'); result.debuggerRestoredDisabled = true; }
  assert(response.scriptSource?.includes('onChildListChanged'));
  const text = response.scriptSource, directory = await mkdtemp(path.join(tmpdir(), 'solid-mini-glass-inspector-'));
  const runtimeFile = path.join(directory, 'runtime.js'); await writeFile(runtimeFile, text);
  result.runtime = { file: runtimeFile, bytes: Buffer.byteLength(text),
    sha256: createHash('sha256').update(text).digest('hex'), scriptId: frame.scriptId };
  result.excerpts = [];
  for (const needle of ['onChildListChanged', 'iterateChildren', 'getChildren', 'module.exports', '__inspectee__']) {
    const start = text.indexOf(needle);
    if (start >= 0) result.excerpts.push({ needle, offset: start, start: Math.max(0, start - 250),
      text: text.slice(Math.max(0, start - 250), start + 1400) });
  }
  const shapes = await command('Runtime.evaluate', { contextId: engine.context.id, returnByValue: true,
    expression: `(()=>{const x=globalThis.__inspectee__?._inspectee;return{globals:Object.getOwnPropertyNames(globalThis).filter(k=>/inspect/i.test(k)),
      rootKeys:Object.keys(globalThis.__inspectee__??{}),inspecteeKeys:Object.keys(x??{}),
      adapters:Object.entries(x?.adapters??{}).map(([name,a])=>({name,keys:Object.keys(a),enabled:a.enabled,
        treeKeys:Object.keys(a.tree??{})}))}})()` });
  assert(!shapes.exceptionDetails); result.inspector = shapes.result.value;
  await verifyHashes(root, result.inputs); await verifyHashes(evidence.project, evidence.projectHashes);
  result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); throw error; }
finally {
  mini?.disconnect(); await writeFile(path.join(run.results, 'capture.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ directory: run.results, state: result.state, runtime: result.runtime,
    inspector: result.inspector, error: result.error }));
}
