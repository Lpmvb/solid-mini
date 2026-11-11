import assert from 'node:assert/strict';
import { readFile, writeFile, cp } from 'node:fs/promises';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { bounded, navigate } from './wechat-appservice.mjs';
import { callLongRunning } from './wechat-long-call.mjs';
import { componentFixture } from './shared/wechat-component.mjs';
import { installNativeIdentityScan } from './shared/native-identity-scan.mjs';
import { openWeChatProject } from './shared/wechat-launch.mjs';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), cycles = Number(process.argv[2] ?? 12), port = Number(process.argv[3] ?? 9516);
assert(Number.isSafeInteger(cycles) && cycles > 0 && cycles <= 64);
assert(Number.isInteger(port) && port > 1024 && port < 65536 && ![9515, 9573].includes(port));
const source = 'benchmarks/results/wechat-column-component-runs/2026-10-14T13-30-56-322Z-aa5a1a65/results.json';
const original = JSON.parse(await readFile(source));
const run = runPaths(root, 'native-view-memory'); await reserveRun(run);
const result = { state: 'running', source, port, cycles, samples: [], exceptions: [],
  scope: 'Independent copied sealed build; original 9515 view and job preserved. Native hide/show with and without full identity scans. Actual view CDP heap/DOM counters, sampling allocation profile and CPU profile via the shipped IDE debugger service. Diagnostic overhead and forced GC exclude performance comparisons.' };
const save = () => writeFile(path.join(run.results, 'probe.json'), JSON.stringify(result, null, 2) + '\n');
let mini, retained, view, cpuActive = false, heapActive = false;
const retainedState = () => bounded(retained.evaluate(() => {
  const page = getCurrentPages().slice(-1)[0];
  return { build: getApp().__benchmarkBuild, route: page.route,
    jobs: Object.entries(getApp().__benchmarkLongCalls ?? {}).map(([id, job]) => ({ id, state: job.state })),
    queryIn: String(Object.getOwnPropertyDescriptor(Object.getPrototypeOf(page.createSelectorQuery()), 'in').value) };
}), 'Read preserved original state');
const command = (method, params = {}) => bounded(mini.evaluate((id, method, params) =>
  top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', 'IWebviewManagerServiceMain', 'sendDebuggerCommand', id, method, params),
view.id, method, params), `View CDP ${method}`, 30000);
const sample = async (arm, cycle, stage) => {
  const heap = await command('Runtime.getHeapUsage');
  const dom = await command('Memory.getDOMCounters');
  assert(Number.isFinite(heap?.usedSize) && Number.isFinite(dom?.nodes));
  const value = { at: new Date().toISOString(), arm, cycle, stage, heap, dom };
  result.samples.push(value); await save();
  console.log(JSON.stringify(value));
  assert(heap.usedSize < 512 * 1024 * 1024, 'Diagnostic heap ceiling reached; preserve profiles before further load');
  return value;
};
try {
  result.inputs = await hashFiles(root, ['benchmarks/probe-native-view-memory.mjs', 'benchmarks/shared/native-identity-scan.mjs',
    'benchmarks/shared/wechat-component.mjs', 'benchmarks/shared/wechat-launch.mjs', 'benchmarks/wechat-appservice.mjs',
    'benchmarks/wechat-long-call.mjs', 'benchmarks/shared/evidence.mjs']);
  result.original = await hashFiles(root, [source]);
  await verifyHashes(original.projectEvidence.project, original.projectEvidence.projectHashes);
  retained = await bounded(automator.connect({ wsEndpoint: 'ws://127.0.0.1:9515' }), 'Connect preserved original');
  result.retainedBefore = await retainedState();
  assert.equal(result.retainedBefore.build, original.projectEvidence.buildId);
  assert(result.retainedBefore.jobs.some(job => job.id === 'd69409c6-1a62-4348-9647-7618ef7a533c' && job.state === 'running'));
  // A separate directory isolates the experiment from the retained dead view.
  const project = path.join(run.generated, 'project');
  await cp(original.projectEvidence.project, project, { recursive: true, errorOnExist: true, force: false });
  const configPath = path.join(project, 'project.config.json');
  const config = JSON.parse(await readFile(configPath));
  config.projectname = `solid-mini-memory-${run.id}`;
  await writeFile(configPath, JSON.stringify(config, null, 2) + '\n');
  const bundleFiles = Object.keys(original.projectEvidence.projectHashes).filter(file => file !== 'project.config.json');
  await verifyHashes(project, Object.fromEntries(bundleFiles.map(file => [file, original.projectEvidence.projectHashes[file]])));
  result.project = { path: project, buildId: original.projectEvidence.buildId,
    hashes: await hashFiles(project, Object.keys(original.projectEvidence.projectHashes)),
    change: 'Only project.config.json projectname changed; application files are byte-identical to original.' };
  result.phase = 'launch-independent-project'; await save();
  mini = await openWeChatProject({ project, port, buildId: original.projectEvidence.buildId, timeout: 45000 });
  mini.on('exception', error => result.exceptions.push(String(error)));
  await navigate(mini, '/pages/native-value-component/index');
  result.context = await bounded(mini.evaluate(async () => {
    const msg = top.__global__.__messager__;
    const all = await msg.invoke('RENDERER_PROJECT', '13', 'IProxyService', 'getWebContentsSnapshot');
    const origin = location.origin;
    const own = all.filter(item => item.url.startsWith(origin + '/'));
    const views = await Promise.all(own.map(async item => ({ ...item,
      pid: await msg.invoke('RENDERER_PROJECT', '13', 'IWebviewManagerServiceMain', 'getProcessId', item.id) })));
    return { origin, build: getApp().__benchmarkBuild, route: getCurrentPages().slice(-1)[0].route, views };
  }), 'Identify independent renderer');
  assert.notEqual(result.context.origin, 'http://127.0.0.1:47503', 'Never attach to preserved original');
  view = result.context.views.find(item => item.url.includes('/__pageframe__/pages/native-value-component/index'));
  assert(view?.pid > 0);
  await mini.evaluate(id => top.__global__.__messager__.invoke('RENDERER_PROJECT', '13',
    'IWebviewManagerServiceMain', 'attachDebugger', id), view.id);
  await command('Runtime.enable');
  await sample('initial', -1, 'empty');
  await command('HeapProfiler.startSampling', { samplingInterval: 32768 }); heapActive = true;
  result.phase = 'install'; await save();
  await callLongRunning(mini, 'windowMeasure', 120000, componentFixture(5000), true);
  await mini.evaluate(installNativeIdentityScan);
  await sample('initial', -1, 'installed');
  await command('HeapProfiler.collectGarbage');
  await sample('initial', -1, 'after-gc');
  for (const arm of ['without-queries', 'with-queries']) {
    await command('Profiler.enable');
    await command('Profiler.start'); cpuActive = true;
    for (let cycle = 0; cycle < cycles; cycle++) {
      result.phase = { arm, cycle }; await save();
      await callLongRunning(mini, 'windowMeasure', 120000, { type: 'visible', visible: false }, false);
      assert.equal(await mini.evaluate(() => getCurrentPages().slice(-1)[0].__componentInstances.size), 0);
      await callLongRunning(mini, 'windowMeasure', 120000, { type: 'visible', visible: true }, false);
      if (arm === 'with-queries') {
        const raw = await callLongRunning(mini, '__nativeIdentityScan', 120000);
        const file = `scan-${cycle}.json`;
        await writeFile(path.join(run.results, file), JSON.stringify(raw) + '\n');
        assert.equal(raw.completed, 5000); assert.equal(raw.pending, 0);
        assert.equal(new Set(raw.hosts.map(host => host.nativeId)).size, 5000);
        for (let i = 0; i < 5000; i++) {
          assert.equal(raw.hosts[i].expectedId, raw.rows[i]?.row?.dataset?.id);
          assert(raw.rows[i].row.width > 0 && raw.rows[i].row.height > 0);
        }
      }
      await sample(arm, cycle, 'after-show');
    }
    const cpu = await command('Profiler.stop'); cpuActive = false;
    assert(cpu.profile?.nodes?.length);
    await writeFile(path.join(run.results, `${arm}.cpuprofile`), JSON.stringify(cpu.profile) + '\n');
    const allocation = await command('HeapProfiler.getSamplingProfile');
    assert(allocation.profile?.head);
    await writeFile(path.join(run.results, `${arm}.heapprofile`), JSON.stringify(allocation.profile) + '\n');
    await command('HeapProfiler.collectGarbage');
    await sample(arm, cycles, 'after-gc');
  }
  const allocation = await command('HeapProfiler.stopSampling'); heapActive = false;
  await writeFile(path.join(run.results, 'final.heapprofile'), JSON.stringify(allocation.profile) + '\n');
  assert.deepEqual(result.exceptions, []);
  result.state = 'complete';
} catch (error) {
  result.state = 'failed'; result.error = error.stack;
} finally {
  if (mini && view) {
    if (cpuActive) try { const cpu = await command('Profiler.stop');
      await writeFile(path.join(run.results, 'interrupted.cpuprofile'), JSON.stringify(cpu.profile) + '\n');
    } catch (error) { result.cpuCleanupError = error.stack; }
    if (heapActive) try { const heap = await command('HeapProfiler.stopSampling');
      await writeFile(path.join(run.results, 'interrupted.heapprofile'), JSON.stringify(heap.profile) + '\n');
    } catch (error) { result.heapCleanupError = error.stack; }
  }
  try {
    if (retained) { result.retainedAfter = await retainedState(); assert.deepEqual(result.retainedAfter, result.retainedBefore); }
    await verifyHashes(root, { ...result.inputs, ...result.original });
    await verifyHashes(original.projectEvidence.project, original.projectEvidence.projectHashes);
    if (result.project) await verifyHashes(result.project.path, result.project.hashes);
  } catch (error) { result.state = 'failed'; result.verificationError = error.stack; }
  mini?.disconnect(); retained?.disconnect();
  await save();
  if (result.state === 'complete') completeRun(run); else failRun(run, new Error(result.error ?? result.verificationError));
  console.log(JSON.stringify({ directory: run.results, state: result.state, phase: result.phase,
    error: result.error, verificationError: result.verificationError }));
  if (result.state !== 'complete') process.exitCode = 1;
}
