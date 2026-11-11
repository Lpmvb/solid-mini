import assert from 'node:assert/strict';
import { cp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { runPaths, reserveRun, hashFiles, verifyHashes, completeRun, failRun } from './shared/evidence.mjs';

const root = process.cwd(), source = process.argv[2]; assert(source, 'Pass a tasks verification.json');
const run = runPaths(root, 'tsx-tasks-glass-audit'); await reserveRun(run);
const result = { state: 'running', source,
  scope: 'Offline independent replay of 14 task steps, keyed native identity, real engine and archived sources. Does not measure performance or physical input.' };
const save = () => writeFile(path.join(run.results, 'audit.json'), JSON.stringify(result, null, 2) + '\n');
const json = async file => JSON.parse(await readFile(file));
try {
  result.inputs = await hashFiles(root, [source, 'benchmarks/audit-tsx-tasks-glass.mjs', 'benchmarks/shared/evidence.mjs']);
  await cp('benchmarks/audit-tsx-tasks-glass.mjs', path.join(run.results, 'auditor.mjs'), { errorOnExist: true });
  const evidence = await json(source), directory = path.dirname(source);
  assert.equal(evidence.state, 'passed'); assert.equal((await json(path.join(directory, 'run.json'))).state, 'complete');
  const seals = { ...evidence.inputs, ...evidence.runtimeInputs };
  await verifyHashes(root, seals); await verifyHashes(path.join(directory, 'sources'), seals);
  await verifyHashes(evidence.project, evidence.artifacts);
  await verifyHashes(path.join(directory, 'artifacts'), evidence.artifacts);
  await verifyHashes(directory, evidence.screenshots);
  const artifacts = path.join(directory, 'artifacts/miniprogram');
  assert.equal((await json(path.join(artifacts, 'app.json'))).componentFramework, 'glass-easel');
  assert.equal((await json(path.join(artifacts, 'pages/index/index.json'))).glassEaselWebview, true);
  assert.match(await readFile(path.join(artifacts, 'pages/index/index.wxml'), 'utf8'), /wx:key="k"/);
  const engine = evidence.engine;
  assert.equal(engine.current.build, evidence.buildId); assert.equal(engine.current.route, 'pages/index/index');
  assert.equal(engine.logical.framework, 'glass-easel'); assert.equal(engine.nativeView.framework, 'glass-easel');
  assert.equal(engine.contextSubscriptionDisposed, true);
  assert.equal(new URL(engine.ui.url).searchParams.get('projectpath'), evidence.project);
  assert.deepEqual(evidence.pidsAfter, evidence.pidsBefore);
  assert(Object.values(evidence.pidsBefore).every(pid => Number.isInteger(pid) && pid > 0));
  assert.deepEqual(evidence.disposal, { removed: true }); assert.deepEqual(evidence.exceptions, []);
  assert.equal(evidence.events.length, 1); assert.equal(evidence.events[0].action, 'open sealed project once');
  assert.equal(evidence.checks.length, 14); assert.equal(evidence.nativeSnapshots.length, 14);
  const row = (id, index, title, done = false, local = 0) => ({ id, done, local, index, title });
  const first = [row('1', 0, '喝一杯水'), row('2', 1, '站起来走走'), row('3', 2, '读两页书')];
  const reverse = [row('3', 0, '读两页书'), row('2', 1, '站起来走走')];
  const added = [...reverse, row('4', 2, '测试输入')];
  const touched = [...reverse, row('4', 2, '测试输入', true, 1)];
  const remounted = [...reverse, row('4', 2, '测试输入', true, 0)];
  const cases = [
    ['initial task list', first],
    ['single row update and local state', [row('1', 0, '喝一杯水', true, 1), ...first.slice(1)]],
    ['reorder preserves local state', [...reverse, row('1', 2, '喝一杯水', true, 1)]],
    ['moved handler targets same task', [...reverse, row('1', 2, '喝一杯水', false, 2)]],
    ['delete row', reverse], ['deleted handler inactive', reverse],
    ['input and append', added], ['new row event', touched],
    ['Show removes list', [], 'hidden'],
    ['Show remount resets local state and preserves task data', remounted],
    ['old remount handler inactive', remounted], ['empty fallback', [], 'empty'],
    ['append after empty', [row('5', 0, '重新开始')]],
    ['deferred component and hooks mount correctly', [row('5', 0, '重新开始', true, 1)]],
  ];
  let previous = new Map(), pageId;
  const retired = new Set(), ever = new Set();
  const event = (index, id) => evidence.checks[index].nodes.find(node => node.id === id)?.dataset.smTap;
  for (const [index, [label, expected, marker]] of cases.entries()) {
    const sdk = evidence.checks[index], snapshot = evidence.nativeSnapshots[index];
    assert.equal(sdk.label, label); assert.equal(snapshot.label, label);
    assert.deepEqual(sdk.rows, expected); assert.deepEqual(snapshot.expected, expected);
    const { logical, view } = snapshot;
    assert.equal(logical.route, 'pages/index/index');
    if (index === 0) pageId = logical.pageId; else assert.equal(logical.pageId, pageId);
    assert.equal(logical.rows.length, expected.length); assert.equal(view.rows.length, expected.length);
    for (const rows of [logical.rows, view.rows]) {
      assert.equal(new Set(rows.map(item => item.nativeId)).size, expected.length);
      assert.equal(new Set(rows.map(item => item.dataset.task)).size, expected.length);
      assert(rows.every(item => item.reverseMatches && Number.isInteger(item.nativeId) && item.nativeId > 0));
    }
    const current = new Map();
    assert.deepEqual(view.rows.map(item => row(item.dataset.task, item.dataset.index,
      item.dataset.title, item.dataset.done, item.dataset.local)), expected);
    for (const item of view.rows) {
      const l = logical.rows.find(host => host.dataset.task === item.dataset.task);
      assert.deepEqual(l.dataset, item.dataset); assert.equal(l.nativeId, l.backendId); assert.equal(l.nativeId, item.nativeId);
      assert(Number.isInteger(l.instance) && l.instance > 0); assert(item.width > 0 && item.height > 0);
      assert(!retired.has(l.instance), 'Removed native object resurrected');
      if (previous.has(item.dataset.task)) assert.deepEqual([l.instance, l.nativeId], previous.get(item.dataset.task));
      current.set(item.dataset.task, [l.instance, l.nativeId]); ever.add(l.instance);
    }
    assert.equal(new Set(logical.rows.map(item => item.instance)).size, expected.length);
    for (const [key, [instance]] of previous) if (!current.has(key)) retired.add(instance);
    previous = current;
    if (marker) assert(view.markers.includes(marker)); else assert.deepEqual(view.markers, []);
    const summary = sdk.nodes.find(node => node.id === 'summary').dataset;
    if (marker !== 'hidden') assert.deepEqual([summary.total, summary.completed],
      [expected.length, expected.filter(item => item.done).length]);
  }
  assert(event(0, 'check-1')); assert.equal(event(0, 'check-1'), event(2, 'check-1'));
  assert.notEqual(event(7, 'check-4'), event(9, 'check-4'));
  for (const [before, after] of [[4, 5], [9, 10]]) {
    assert.deepEqual(evidence.nativeSnapshots[before].logical, evidence.nativeSnapshots[after].logical);
    assert.deepEqual(evidence.nativeSnapshots[before].view, evidence.nativeSnapshots[after].view);
  }
  const entries = evidence.singleRowPatches.flatMap(patch => Object.entries(patch));
  const rowEntries = entries.filter(([key]) => key.includes('.items'));
  assert(rowEntries.length > 0);
  assert(rowEntries.every(([key]) => /\.items\[0\]\.node\./.test(key)));
  assert(entries.every(([key, value]) => typeof value !== 'object' &&
    (/\.items\[0\]\.node\./.test(key) || /^__sm(?:\.c\d+)*\.v\d*$/.test(key))));
  result.replay = { steps: 14, identitySnapshots: 14, nativeInstances: ever.size,
    retiredInstances: retired.size, leafPaths: rowEntries.map(([key]) => key),
    sources: Object.keys(seals).length, artifacts: Object.keys(evidence.artifacts).length };
  await verifyHashes(root, result.inputs); result.artifacts = await hashFiles(run.results, ['auditor.mjs']);
  result.state = 'complete'; await save(); completeRun(run);
} catch (error) {
  result.state = 'failed'; result.error = error.stack; await save(); failRun(run, error); process.exitCode = 1;
}
console.log(JSON.stringify({ directory: run.results, state: result.state, replay: result.replay, error: result.error }));
