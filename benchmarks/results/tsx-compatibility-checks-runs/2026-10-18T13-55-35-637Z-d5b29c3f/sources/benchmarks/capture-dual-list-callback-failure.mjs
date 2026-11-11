import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { bounded } from './wechat-appservice.mjs';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), source = process.argv[2], port = Number(process.argv[3]);
assert(source && Number.isInteger(port));
const probe = JSON.parse(await readFile(source));
assert.equal(probe.state, 'failed'); assert.match(probe.error, /native callback barrier timed out/);
const run = runPaths(root, 'dual-list-callback-failure'); await reserveRun(run);
const result = { state: 'running', source, port,
  scope: 'After the original callback failure, capture actual process identities, full browser DOM and ten seconds of CPU profiles. No business operations, navigation, source patches, GC, callback injection or retry. Later DOM convergence does not accept the failed workload.' };
const save = () => writeFile(path.join(run.results, 'capture.json'), JSON.stringify(result, null, 2) + '\n');
let mini, relay;
const profilers = [];
try {
  result.inputs = await hashFiles(root, ['benchmarks/capture-dual-list-callback-failure.mjs', source,
    'benchmarks/wechat-appservice.mjs', 'benchmarks/shared/evidence.mjs']);
  await verifyHashes(probe.project.path, probe.project.hashes);
  mini = await bounded(automator.connect({ wsEndpoint: `ws://127.0.0.1:${port}` }), 'Connect failed dual list');
  relay = await bounded(automator.connect({ wsEndpoint: 'ws://127.0.0.1:9518' }), 'Connect discovery relay');
  const state = async () => JSON.parse(await bounded(mini.evaluate(() => {
    const page = getCurrentPages().slice(-1)[0], panel = page.selectComponent('#panel');
    return JSON.stringify({ build: getApp().__benchmarkBuild, origin: location.origin, route: page.route,
      data: panel.data, trace: panel.__listTrace, lifecycle: getApp().__listLifecycle });
  }), 'Read dual-list state'));
  const invoke = (service, method, ...args) => bounded(relay.evaluate((service, method, args) =>
    top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', service, method, ...args), service, method, args), method);
  const service = (method, ...args) => invoke('IWebviewManagerServiceMain', method, ...args);
  result.before = await state();
  assert.equal(result.before.build, probe.project.buildId);
  assert.equal(result.before.route, 'pages/index/index');
  assert.equal(probe.pending.operation.type, 'install');
  const expected = probe.pending.operation.rows;
  assert.equal(expected.length, 5000);
  assert.deepEqual(result.before.data.items, expected);
  assert.deepEqual(result.before.data.mirror, expected);
  const snapshot = await invoke('IProxyService', 'getWebContentsSnapshot');
  result.context = snapshot.filter(item => item.url.startsWith(result.before.origin + '/'));
  assert(result.context.some(item => item.url.includes('/__pageframe__/')));
  const ids = [...new Set([...result.context.map(view => view.id), 752, 757, 759, 762, 764, 792, 794, 801, 803, 824])];
  const processes = async () => Object.fromEntries(await Promise.all(ids.map(async id => [id, await service('getProcessId', id)])));
  result.processesBefore = await processes(); result.renderers = [];
  await save();
  for (const view of result.context) {
    const entry = { ...view, pid: result.processesBefore[view.id] }; result.renderers.push(entry);
    if (!entry.pid) continue;
    await service('attachDebugger', view.id);
    const command = (method, params = {}) => service('sendDebuggerCommand', view.id, method, params);
    entry.heap = await command('Runtime.getHeapUsage');
    entry.dom = await command('Memory.getDOMCounters');
    if (view.url.includes('/__pageframe__/')) {
      const response = await command('Runtime.evaluate', { returnByValue: true, expression: `(()=>({
        visibility:document.visibilityState,focused:document.hasFocus(),
        elements:document.querySelectorAll('*').length,bodyPrefix:document.body?.innerHTML.slice(0,3000),
        lists:['.panel-row','.mirror-row'].map(selector=>[...document.querySelectorAll(selector)].map(node=>({
          dataset:{...node.dataset},height:node.getBoundingClientRect().height,width:node.getBoundingClientRect().width,
          high:node.querySelector('.panel-high')?.textContent??null,low:node.querySelector('.panel-low')?.textContent??null})))
      }))()` });
      assert(!response.exceptionDetails, JSON.stringify(response.exceptionDetails));
      const dom = response.result.value;
      await writeFile(path.join(run.results, 'dom.json'), JSON.stringify(dom) + '\n', { flag: 'wx' });
      const mismatches = [];
      for (const [listIndex, rows] of dom.lists.entries()) {
        if (rows.length !== expected.length) mismatches.push({ listIndex, rows: rows.length, expected: expected.length });
        if (new Set(rows.map(row => row.dataset.id)).size !== expected.length) mismatches.push({ listIndex, field: 'uniqueIds' });
        for (const [index, row] of rows.entries()) {
          if (!expected[index]) { mismatches.push({ listIndex, index, field: 'unexpectedRow' }); continue; }
          for (const [key, value] of Object.entries(expected[index])) if (row.dataset[key] !== String(value)) mismatches.push({ listIndex, index, field: key });
          if (!(row.width > 0 && Math.abs(row.height - 24) < .1)) mismatches.push({ listIndex, index, field: 'size' });
          if (listIndex === 0) {
            if (row.high !== (expected[index].amount >= 20 ? 'HIGH' : null) ||
              row.low !== (expected[index].amount < 20 ? 'LOW' : null)) mismatches.push({ listIndex, index, field: 'branch' });
          }
        }
      }
      entry.census = { rows: dom.lists.map(rows => rows.length), visibility: dom.visibility,
        focused: dom.focused, elements: dom.elements, matchesExpected: mismatches.length === 0, mismatches };
    }
    await command('Profiler.enable');
    await command('Profiler.start');
    profilers.push({ view, entry, command });
  }
  await save();
  await new Promise(resolve => setTimeout(resolve, 10000));
  const artifacts = ['dom.json'];
  for (const profiler of [...profilers]) {
    const { profile } = await profiler.command('Profiler.stop');
    await profiler.command('Profiler.disable');
    profilers.splice(profilers.indexOf(profiler), 1);
    const file = `cpu-${profiler.view.id}.json`; artifacts.push(file);
    await writeFile(path.join(run.results, file), JSON.stringify(profile) + '\n', { flag: 'wx' });
    const counts = new Map();
    for (const id of profile.samples ?? []) counts.set(id, (counts.get(id) ?? 0) + 1);
    profiler.entry.cpu = { file, startTime: profile.startTime, endTime: profile.endTime,
      samples: profile.samples?.length ?? 0, top: profile.nodes.map(node => ({
        frame: node.callFrame, samples: counts.get(node.id) ?? 0 })).sort((a, b) => b.samples - a.samples).slice(0, 15) };
  }
  result.after = await state();
  assert.deepEqual(result.after.data, result.before.data);
  assert.deepEqual(result.after.lifecycle, result.before.lifecycle);
  result.processesAfter = await processes(); assert.deepEqual(result.processesAfter, result.processesBefore);
  result.artifacts = await hashFiles(run.results, artifacts);
  await verifyHashes(root, result.inputs); await verifyHashes(probe.project.path, probe.project.hashes);
  result.state = 'complete'; await save(); completeRun(run);
  console.log(JSON.stringify({ directory: run.results, state: result.state,
    traceBefore: { pending: result.before.trace.pending, callbacks: result.before.trace.callbacks },
    traceAfter: { pending: result.after.trace.pending, callbacks: result.after.trace.callbacks },
    renderers: result.renderers.map(view => ({ id: view.id, pid: view.pid, census: view.census,
      cpu: view.cpu?.top.slice(0, 5) })) }));
} catch (error) { result.state = 'failed'; result.error = error.stack; await save(); failRun(run, error); throw error; }
finally {
  for (const profiler of profilers) try { await profiler.command('Profiler.stop'); await profiler.command('Profiler.disable'); } catch {}
  mini?.disconnect(); relay?.disconnect();
}
