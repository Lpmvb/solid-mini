import assert from 'node:assert/strict';
import { readFile, writeFile, copyFile } from 'node:fs/promises';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { bounded } from './wechat-appservice.mjs';
import { callLongRunning } from './wechat-long-call.mjs';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), source = process.argv[2];
assert(source, 'Pass the failed native-inspector-retention probe.json with a preserved live collision');
const prior = JSON.parse(await readFile(source));
assert.equal(prior.state, 'failed'); assert.match(prior.error, /4999 !== 5000/);
const experiment = JSON.parse(await readFile(prior.source));
const scan = prior.scans.at(-1), initialFile = path.join(path.dirname(source), scan.file);
const initial = JSON.parse(await readFile(initialFile));
const view = experiment.context.views.find(view => view.url.includes('/__pageframe__/pages/native-value-component/index'));
const run = runPaths(root, 'native-identity-collision'); await reserveRun(run);
const result = { state: 'running', source, initialFile,
  scope: 'Preserve and reread the natural live collision without navigation, row updates or SDK patches. Compare scoped SDK queries against every actual browser DOM row, independently of SDK native-ID lookup. Source run remains failed; this capture completing only means the counterexample is archived.' };
const save = () => writeFile(path.join(run.results, 'capture.json'), JSON.stringify(result, null, 2) + '\n');
const summarize = raw => {
  const native = new Map(), returned = new Set(), mismatches = [];
  for (let i = 0; i < raw.hosts.length; i++) {
    const host = raw.hosts[i], returnedId = raw.rows[i]?.row?.dataset?.id;
    native.set(host.nativeId, [...(native.get(host.nativeId) ?? []), { index: i, ...host, returnedId }]);
    returned.add(returnedId);
    if (host.expectedId !== returnedId) mismatches.push({ index: i, ...host, returnedId });
  }
  return { completed: raw.completed, pending: raw.pending, hosts: raw.hosts.length,
    uniqueNativeIds: native.size, uniqueReturnedIds: returned.size,
    collisions: [...native].filter(([, hosts]) => hosts.length > 1), mismatches };
};
let mini, retained;
const originalState = () => retained.evaluate(() => ({ build: getApp().__benchmarkBuild,
  route: getCurrentPages().slice(-1)[0].route,
  jobs: Object.entries(getApp().__benchmarkLongCalls ?? {}).map(([id, job]) => ({ id, state: job.state })) }));
const liveState = () => mini.evaluate(() => {
  const page = getCurrentPages().slice(-1)[0];
  return { build: getApp().__benchmarkBuild, route: page.route, origin: location.origin, stats: page.__componentStats(),
    queryIn: String(Object.getOwnPropertyDescriptor(Object.getPrototypeOf(page.createSelectorQuery()), 'in').value) };
});
try {
  result.inputs = await hashFiles(root, ['benchmarks/capture-native-identity-collision.mjs', source, prior.source,
    initialFile, 'benchmarks/wechat-appservice.mjs', 'benchmarks/wechat-long-call.mjs', 'benchmarks/shared/evidence.mjs']);
  assert.equal(result.inputs[initialFile], scan.hashes[scan.file]);
  result.initial = summarize(initial);
  assert.equal(result.initial.uniqueNativeIds, 4999); assert.equal(result.initial.mismatches.length, 1);
  await copyFile(initialFile, path.join(run.results, 'initial.json'));
  await verifyHashes(experiment.project.path, experiment.project.hashes);
  retained = await bounded(automator.connect({ wsEndpoint: 'ws://127.0.0.1:9515' }), 'Read preserved original');
  result.originalBefore = await originalState();
  assert(result.originalBefore.jobs.some(job => job.id === 'd69409c6-1a62-4348-9647-7618ef7a533c' && job.state === 'running'));
  mini = await bounded(automator.connect({ wsEndpoint: `ws://127.0.0.1:${experiment.port}` }), 'Connect live natural collision');
  result.before = await liveState();
  assert.equal(result.before.origin, experiment.context.origin);
  assert.equal(result.before.build, experiment.project.buildId);
  assert.equal(result.before.route, 'pages/native-value-component/index');
  const repeated = await callLongRunning(mini, '__nativeIdentityScan', 60000);
  await writeFile(path.join(run.results, 'repeated.json'), JSON.stringify(repeated) + '\n');
  result.repeated = summarize(repeated);
  assert.deepEqual(result.repeated, result.initial);
  assert.deepEqual(repeated.hosts, initial.hosts); assert.deepEqual(repeated.props, initial.props);
  const response = await bounded(mini.evaluate(id => top.__global__.__messager__.invoke('RENDERER_PROJECT', '13',
    'IWebviewManagerServiceMain', 'sendDebuggerCommand', id, 'Runtime.evaluate', {
      expression: `(()=>[...document.querySelectorAll('.window-row')].map(node=>({dataset:{...node.dataset},
        text:node.textContent,width:node.getBoundingClientRect().width,height:node.getBoundingClientRect().height,
        high:node.querySelector('.window-high')?.textContent??null,low:node.querySelector('.window-low')?.textContent??null})))()`,
      returnByValue: true,
    }), view.id), 'Read actual DOM independently of SDK node IDs');
  assert(!response.exceptionDetails, JSON.stringify(response.exceptionDetails));
  const dom = response.result.value;
  await writeFile(path.join(run.results, 'dom.json'), JSON.stringify(dom) + '\n');
  assert.equal(dom.length, 5000); assert.equal(new Set(dom.map(row => row.dataset.id)).size, 5000);
  for (let i = 0; i < dom.length; i++) {
    const row = dom[i], prop = repeated.props[i], expected = { ...prop.meta, amount: prop.amount };
    for (const [key, value] of Object.entries(expected)) assert.equal(row.dataset[key], String(value));
    assert(row.width > 0 && row.height === 32);
    assert.equal(row.high, prop.amount >= 20 ? 'HIGH' : null);
    assert.equal(row.low, prop.amount < 20 ? 'LOW' : null);
  }
  result.dom = { rows: dom.length, uniqueIds: 5000, modelAndOrder: true, sizeAndBranches: true,
    affected: result.initial.collisions.flatMap(([, hosts]) => hosts.map(host => ({ host,
      rendered: dom[host.index], queried: repeated.rows[host.index] }))) };
  result.after = await liveState();
  assert.deepEqual(result.after, result.before);
  result.originalAfter = await originalState(); assert.deepEqual(result.originalAfter, result.originalBefore);
  await verifyHashes(root, result.inputs);
  await verifyHashes(experiment.project.path, experiment.project.hashes);
  result.artifacts = await hashFiles(run.results, ['initial.json', 'repeated.json', 'dom.json']);
  result.conclusion = { observed: 'Two distinct live component hosts share one SDK native ID. Scoped queries for the first return the second, reproducibly. All 5000 actual DOM rows, their order, fields, height and HIGH/LOW branches remain correct.',
    boundary: 'This proves a naturally occurring SDK query-identity collision in this sealed build. The older 269-to-1356 failure lacks native IDs, so its exact historical cause cannot be proved retroactively.' };
  result.state = 'complete'; await save(); completeRun(run);
  console.log(JSON.stringify({ directory: run.results, state: result.state, initial: result.initial,
    dom: { rows: result.dom.rows, uniqueIds: result.dom.uniqueIds }, conclusion: result.conclusion }));
} catch (error) { result.state = 'failed'; result.error = error.stack; await save(); failRun(run, error); throw error; }
finally { mini?.disconnect(); retained?.disconnect(); }
