import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import automator from 'miniprogram-automator';
import { bounded } from './wechat-appservice.mjs';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const source = process.argv[2], port = Number(process.argv[3]);
assert(source && Number.isInteger(port) && port > 1024 && ![9515, 9516, 9573].includes(port));
const prior = JSON.parse(await readFile(path.resolve(source)));
assert.equal(prior.state, 'failed'); assert.match(prior.error, /callback barrier timed out/);
const run = runPaths(root, 'component-callback-failure'); await reserveRun(run);
const result = { state: 'running', source, port,
  scope: 'Read-only host counters and actual renderer heap/DOM census of the exact failed build. No selector RPC, business operation, forced GC, console disposal, navigation, retry or source change. Preserve the failed page and jobs.' };
let mini;
try {
  result.inputs = await hashFiles(root, ['benchmarks/capture-component-callback-failure.mjs',
    'benchmarks/wechat-appservice.mjs', 'benchmarks/shared/evidence.mjs', path.relative(root, path.resolve(source))]);
  await verifyHashes(prior.projectEvidence.project, prior.projectEvidence.projectHashes);
  mini = await bounded(automator.connect({ wsEndpoint: `ws://127.0.0.1:${port}` }), 'Connect failed callback build');
  const host = () => bounded(mini.evaluate(() => {
    const page = getCurrentPages().slice(-1)[0], trace = page.__window;
    return { at: new Date().toISOString(), origin: location.origin, build: getApp().__benchmarkBuild,
      route: page.route, modelRows: page.windowModel().length,
      propsRows: page.data.componentRows?.length, visible: page.data.windowVisible,
      pageTrace: Object.fromEntries(['clock', 'pending', 'calls', 'bytes', 'peak', 'lastCallback'].map(key => [key, trace[key]])),
      submissions: page.__costSubmissions, components: page.__componentStats(),
      memberCounts: [...page.__componentInstances].reduce((counts, entry) => {
        const key = `${entry.calls}/${entry.pending}/${entry.peak}`;
        counts[key] = (counts[key] ?? 0) + 1; return counts;
      }, {}),
      jobs: Object.entries(getApp().__benchmarkLongCalls ?? {}).map(([id, job]) => ({ id, state: job.state, error: job.error })) };
  }), 'Read failed callback counters');
  result.before = await host();
  assert.equal(result.before.build, prior.projectEvidence.buildId);
  assert.equal(result.before.route, `pages/${prior.pendingSample.arm}/index`);
  const invoke = (service, method, ...args) => bounded(mini.evaluate((service, method, args) =>
    top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', service, method, ...args), service, method, args), method);
  const all = await invoke('IProxyService', 'getWebContentsSnapshot');
  result.views = await Promise.all(all.filter(view => view.url.startsWith(result.before.origin + '/'))
    .map(async view => ({ id: view.id, url: view.url,
      pid: await invoke('IWebviewManagerServiceMain', 'getProcessId', view.id) })));
  result.renderers = [];
  for (const view of result.views.filter(view => view.pid > 0 && /\/(__pageframe__|appservice)\//.test(view.url))) {
    await invoke('IWebviewManagerServiceMain', 'attachDebugger', view.id);
    const command = (method, params = {}) => invoke('IWebviewManagerServiceMain', 'sendDebuggerCommand', view.id, method, params);
    const entry = { ...view, heap: await command('Runtime.getHeapUsage'), dom: await command('Memory.getDOMCounters') };
    if (view.url.includes('/__pageframe__/')) {
      const response = await command('Runtime.evaluate', { returnByValue: true, expression: `(()=>{
        const rows=[...document.querySelectorAll('.window-row')],d=globalThis.__inspectee__?._inspectee?.adapters?.DOM;
        return{rows:rows.length,first:rows[0]?.dataset,last:rows.at(-1)?.dataset,
          high:document.querySelectorAll('.window-high').length,low:document.querySelectorAll('.window-low').length,
          inspector:d&&{enabled:d.enabled,nodeIds:d.tree.nodeIdMap.size,reverseIds:d.tree.idNodeMap.size}};})()` });
      assert(!response.exceptionDetails); entry.census = response.result.value;
    }
    result.renderers.push(entry);
  }
  result.after = await host(); assert.equal(result.after.build, result.before.build);
  await verifyHashes(root, result.inputs); await verifyHashes(prior.projectEvidence.project, prior.projectEvidence.projectHashes);
  result.state = 'complete';
} catch (error) { result.state = 'failed'; result.error = error.stack ?? String(error); }
finally {
  mini?.disconnect(); await writeFile(path.join(run.results, 'capture.json'), JSON.stringify(result, null, 2) + '\n');
  if (result.state === 'complete') completeRun(run); else failRun(run, new Error(result.error));
  console.log(JSON.stringify({ directory: path.relative(root, run.results), state: result.state,
    before: result.before, renderers: result.renderers, error: result.error }));
  if (result.state !== 'complete') process.exitCode = 1;
}
