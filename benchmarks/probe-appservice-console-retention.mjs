import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import automator from 'miniprogram-automator';
import { bounded } from './wechat-appservice.mjs';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = fileURLToPath(new URL('../', import.meta.url)), source = process.argv[2], port = Number(process.argv[3]);
assert(source && Number.isInteger(port) && port > 1024 && ![9515, 9516, 9573].includes(port));
const prior = JSON.parse(await readFile(path.resolve(source))); assert.equal(prior.state, 'failed');
const run = runPaths(root, 'appservice-console-retention'); await reserveRun(run);
const result = { state: 'running', source, port, samples: [],
  scope: 'Exact failed build and page retained. Three forced-GC controls, then only AppService Chromium console disposal, then three forced-GC observations. No business operation, query, navigation, SDK index or allocator mutation. Diagnostic heap causality only, not performance samples or a historical timeout fix.' };
let mini, view;
const save = () => writeFile(path.join(run.results, 'probe.json'), JSON.stringify(result, null, 2) + '\n');
try {
  result.inputs = await hashFiles(root, ['benchmarks/probe-appservice-console-retention.mjs',
    'benchmarks/wechat-appservice.mjs', 'benchmarks/shared/evidence.mjs', path.relative(root, path.resolve(source))]);
  await verifyHashes(prior.projectEvidence.project, prior.projectEvidence.projectHashes);
  mini = await bounded(automator.connect({ wsEndpoint: `ws://127.0.0.1:${port}` }), 'Connect failed AppService');
  const invoke = (service, method, ...args) => bounded(mini.evaluate((service, method, args) =>
    top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', service, method, ...args), service, method, args), method);
  const state = () => bounded(mini.evaluate(() => {
    const page = getCurrentPages().slice(-1)[0];
    return { build: getApp().__benchmarkBuild, route: page.route, origin: location.origin,
      data: page.data, model: page.windowModel(), components: page.__componentStats(),
      trace: Object.fromEntries(['clock', 'pending', 'calls', 'bytes', 'peak', 'lastCallback'].map(key => [key, page.__window[key]])),
      jobs: Object.entries(getApp().__benchmarkLongCalls ?? {}).map(([id, job]) => ({ id, state: job.state, error: job.error })) };
  }), 'Read stable failed business state');
  result.before = await state(); assert.equal(result.before.build, prior.projectEvidence.buildId);
  const all = await invoke('IProxyService', 'getWebContentsSnapshot');
  const matches = all.filter(view => view.url.startsWith(result.before.origin + '/appservice/'));
  assert.equal(matches.length, 1); view = matches[0];
  result.view = { id: view.id, url: view.url, pid: await invoke('IWebviewManagerServiceMain', 'getProcessId', view.id) };
  assert(result.view.pid > 0); await invoke('IWebviewManagerServiceMain', 'attachDebugger', view.id);
  const command = (method, params = {}) => invoke('IWebviewManagerServiceMain', 'sendDebuggerCommand', view.id, method, params);
  const sample = async phase => {
    await command('HeapProfiler.collectGarbage');
    const entry = { phase, at: new Date().toISOString(), heap: await command('Runtime.getHeapUsage'),
      dom: await command('Memory.getDOMCounters') };
    result.samples.push(entry); await save(); console.log(JSON.stringify(entry));
  };
  for (let i = 0; i < 3; i++) await sample(`gc-control-${i}`);
  const ack = await command('Runtime.discardConsoleEntries'); assert(ack && typeof ack === 'object');
  for (let i = 0; i < 3; i++) await sample(`after-discard-${i}`);
  result.after = await state(); assert.deepEqual(result.after, result.before);
  result.releasedBytes = result.samples[2].heap.usedSize - result.samples[5].heap.usedSize;
  result.controlVariationBytes = Math.max(...result.samples.slice(0, 3).map(s => s.heap.usedSize))
    - Math.min(...result.samples.slice(0, 3).map(s => s.heap.usedSize));
  await verifyHashes(root, result.inputs); await verifyHashes(prior.projectEvidence.project, prior.projectEvidence.projectHashes);
  result.state = 'complete';
} catch (error) { result.state = 'failed'; result.error = error.stack ?? String(error); }
finally {
  mini?.disconnect(); await save();
  if (result.state === 'complete') completeRun(run); else failRun(run, new Error(result.error));
  console.log(JSON.stringify({ directory: path.relative(root, run.results), state: result.state,
    releasedBytes: result.releasedBytes, controlVariationBytes: result.controlVariationBytes, error: result.error }));
  if (result.state !== 'complete') process.exitCode = 1;
}
