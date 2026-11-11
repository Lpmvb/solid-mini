import assert from 'node:assert/strict';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createConnection } from 'node:net';
import { bounded, navigate } from './wechat-appservice.mjs';
import { openWeChatProject } from './shared/wechat-launch.mjs';
import { createWeChatDebugRecordControl } from './shared/wechat-debug-records.mjs';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';
import { dualListSurfaceInputs, splitDualListRenderRoots } from './shared/dual-list-render-roots.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const { values } = parseArgs({ options: { port: { type: 'string', default: '9518' },
  'release-debug-records': { type: 'boolean', default: false }, 'resume-run': { type: 'string' },
  'split-render-roots': { type: 'boolean', default: false } } });
const port = Number(values.port);
assert(Number.isInteger(port) && port > 1024 && port < 65536 && ![9515, 9516, 9517, 9573].includes(port));
const source = 'benchmarks/results/wechat-component-lists-runs/2026-10-14T12-00-16-393Z-7b9fbec9/verification.json';
const original = JSON.parse(await readFile(path.join(root, source)));
const run = runPaths(root, 'wechat-dual-list-boundary'); await reserveRun(run);
const result = { state: 'running', source, port, checks: [], exceptions: [],
  methodology: { sizes: [100, 1000, 5000], simultaneousLists: 2,
    debugRecords: values['release-debug-records'],
    resultTransport: 'Witnesses and state return through SDK evaluate as primitive JSON strings, decoded on the host, avoiding historical object debug roots. Page operations, callback fences and witness contents unchanged.',
    limits: 'Diagnostic current-tool execution of the byte-identical historical two-visible-list application, including its historical bundled framework. This is not a current-source framework benchmark, historical root-cause proof, default-environment speedup or device test. Original failures and 9515/9516 scenes remain untouched.' } };
const save = () => writeFile(path.join(run.results, 'probe.json'), JSON.stringify(result, null, 2) + '\n');
let mini, control;
async function assertUnusedPort() {
  await new Promise((resolve, reject) => {
    const socket = createConnection({ host: '127.0.0.1', port });
    socket.setTimeout(1000);
    socket.once('connect', () => { socket.destroy(); reject(new Error(`Port ${port} already has a listener; preserve its scene`)); });
    socket.once('error', error => { socket.destroy(); error.code === 'ECONNREFUSED' ? resolve() : reject(error); });
    socket.once('timeout', () => { socket.destroy(); reject(new Error(`Port ${port} availability is unknown`)); });
  });
}
function replay(view, patches) {
  for (const json of patches) for (const [key, value] of Object.entries(JSON.parse(json))) {
    const parts = key.replace(/\[(\d+)\]/g, '.$1').split('.'); let target = view;
    for (const part of parts.slice(0, -1)) { assert(part in target, `Missing replay parent ${key}`); target = target[part]; }
    target[parts.at(-1)] = value;
  }
}
try {
  result.inputs = await hashFiles(root, ['benchmarks/probe-wechat-dual-list-boundary.mjs',
    'benchmarks/shared/wechat-debug-records.mjs', 'benchmarks/shared/wechat-launch.mjs',
    'benchmarks/shared/evidence.mjs', 'benchmarks/wechat-appservice.mjs', ...dualListSurfaceInputs]);
  if (values['split-render-roots']) {
    assert(!values['resume-run'], 'A changed render architecture needs its own fresh scene');
    result.methodology.limits = 'Diagnostic two-native-child render variant of the sealed historical application; business/runtime, parent-owned lists, shared bridge and callback fence retained. This is not byte-identical, a current-source framework benchmark, a performance sample or device evidence.';
  }
  result.sources = await hashFiles(root, [source]);
  assert.equal(original.state, 'failed');
  // Historical copies share a build marker. It cannot distinguish an older
  // failed window from this new copy, so never adopt an occupied port.
  if (!values['resume-run']) await assertUnusedPort();
  await verifyHashes(original.projectEvidence.project, original.projectEvidence.projectHashes);
  const panelCode = await readFile(path.join(original.projectEvidence.project, 'miniprogram/components/panel/index.js'), 'utf8');
  const barrier = panelCode.slice(panelCode.lastIndexOf('async listWitness(){'));
  assert.match(barrier, /^async listWitness\(\)\{for\(let (\w+)=0;\1<600;\1\+\+\)/,
    'Verify the sealed historical barrier, not the current fixture source');
  assert.match(barrier, /setTimeout\(\w+,10\)/);
  result.methodology.callbackBarrier = { kind: 'poll-count', attempts: 600, timerMs: 10,
    minimumScheduledWaitMs: 6000, wallClockDeadline: false,
    source: 'Byte-identical historical panel bundle; timer delays and query waits may increase elapsed time. The current source 45000 ms barrier does not apply.' };
  let project;
  if (values['resume-run']) {
    assert(/^[a-z0-9-]+$/i.test(values['resume-run']));
    const resumedFile = `benchmarks/results/wechat-dual-list-boundary-runs/${values['resume-run']}/probe.json`;
    const resumed = JSON.parse(await readFile(path.join(root, resumedFile)));
    assert.equal(resumed.port, port); assert.equal(resumed.source, source);
    assert.equal(resumed.phase, 'single-launch', 'Only an unstarted launch may resume; preserve failed workload scenes');
    assert.equal(resumed.checks.length, 0, 'A started workload needs a new isolated scene');
    assert.equal(resumed.methodology.debugRecords, values['release-debug-records']);
    result.resumedFrom = await hashFiles(root, [resumedFile]);
    result.project = resumed.project; project = result.project.path;
  } else {
  project = path.join(run.generated, 'project'); await mkdir(project);
  await cp(path.join(original.projectEvidence.project, 'miniprogram'), path.join(project, 'miniprogram'),
    { recursive: true, force: false, errorOnExist: true });
  const config = JSON.parse(await readFile(path.join(original.projectEvidence.project, 'project.config.json')));
  config.projectname = `solid-mini-dual-list-${run.id}`;
  await writeFile(path.join(project, 'project.config.json'), JSON.stringify(config, null, 2) + '\n');
  await verifyHashes(project, original.projectEvidence.projectHashes);
  result.project = { path: project, buildId: original.projectEvidence.buildId,
    hashes: original.projectEvidence.projectHashes,
    change: 'Isolated directory and project name only; all historical application bytes unchanged. No automatic retry.' };
  if (values['split-render-roots']) {
    result.renderRoots = await splitDualListRenderRoots(root, project, result.project.hashes);
    result.project.hashes = result.renderRoots.hashes;
    result.project.change = result.renderRoots.limits;
  }
  }
  await verifyHashes(project, result.project.hashes);
  const artifactDirectory = path.join(run.results, 'artifacts');
  await cp(path.join(project, 'miniprogram'), path.join(artifactDirectory, 'miniprogram'), { recursive: true });
  await verifyHashes(artifactDirectory, result.project.hashes);
  result.phase = 'single-launch'; await save();
  if (!values['resume-run']) await assertUnusedPort();
  mini = await openWeChatProject({ project, port, buildId: result.project.buildId, timeout: 45000, open: !values['resume-run'] });
  mini.on('exception', event => result.exceptions.push(event));
  result.environment = await bounded(mini.evaluate(() => wx.getSystemInfoSync()), 'Dual list environment');
  for (const n of result.methodology.sizes) {
    await navigate(mini, '/pages/index/index');
    const empty = JSON.parse(await bounded(mini.evaluate(() => {
      const panel = getCurrentPages().slice(-1)[0].selectComponent('#panel');
      return JSON.stringify({ items: panel.data.items.length, mirror: panel.data.mirror.length, pending: panel.__listTrace.pending });
    }), 'Empty historical two-list fixture'));
    assert.equal(empty.items, 0); assert.equal(empty.mirror, 0);
    if (values['release-debug-records']) {
      control = createWeChatDebugRecordControl(mini, result.project.buildId);
      (result.debugRecords ??= []).push({ n, control: control.record }); await control.begin();
    }
    const model = [], wire = {}; let visible = true, title = 'initial', offset = 0;
    const accept = async (id, operation, keys) => {
      result.phase = { n, id }; result.pending = { n, id, operation }; await save();
      const snapshot = JSON.parse(await bounded(mini.evaluate(async operation => {
        const panel = getCurrentPages().slice(-1)[0].selectComponent('#panel');
        if (operation) panel.listOperate(JSON.parse(JSON.stringify(operation)));
        return JSON.stringify(await panel.listWitness());
      }, operation ?? null), `Dual list ${n}/${id}`, 120000));
      result.pending.snapshot = snapshot;
      const patches = snapshot.trace.patches.slice(offset); offset = snapshot.trace.patches.length;
      assert.equal(snapshot.trace.pending, 0); assert.equal(snapshot.trace.peak, 1);
      assert.equal(snapshot.trace.callbacks, offset); replay(wire, patches);
      const managed = Object.fromEntries(['visible', 'title', 'items', 'mirror'].map(key => [key, snapshot.data[key]]));
      assert.deepEqual(wire, managed); assert.deepEqual(snapshot.model, model);
      assert.deepEqual(managed, { visible, title, items: model, mirror: model });
      if (values['split-render-roots']) {
        assert.equal(snapshot.surfaces.length, 2);
        for (const [index, surface] of snapshot.surfaces.entries()) {
          assert.deepEqual(surface.rows, model, 'Each native property boundary receives the exact list');
          assert.equal(surface.visible, visible); assert.equal(surface.mirrored, index === 1);
        }
      }
      const expected = visible ? model : [];
      const [rows, mirrors, high, low] = snapshot.nodes;
      for (const nodes of [rows, mirrors]) {
        assert.deepEqual(nodes.map(node => node.dataset), expected, 'Both actual lists must exist in order');
        for (const node of nodes) assert(node.width > 0 && Math.abs(node.height - 24) < .1);
      }
      for (const [nodes, predicate] of [[high, row => row.amount >= 20], [low, row => row.amount < 20]]) {
        assert.deepEqual(nodes.map(node => node.dataset.id), expected.filter(predicate).map(row => row.id));
        for (const node of nodes) assert(node.width > 0 && node.height > 0);
      }
      assert.equal(patches.length, 1); assert.deepEqual(Object.keys(JSON.parse(patches[0])).sort(), keys.sort());
      const file = `witness-${n}-${id}.json`;
      await writeFile(path.join(run.results, file), JSON.stringify(snapshot) + '\n', { flag: 'wx' });
      result.checks.push({ n, id, primaryRows: rows.length, mirrorRows: mirrors.length,
        callback: true, model: true, wxml: true, branches: true, replay: true,
        witness: { file, hashes: await hashFiles(run.results, [file]) } });
      delete result.pending;
      if (control) await control.discard(); await save();
      console.log(`Dual list ${n}/${id}: ${rows.length}+${mirrors.length}`);
    };
    await accept('empty-initial', null, ['visible', 'title', 'items', 'mirror']);
    model.push(...Array.from({ length: n }, (_, id) => ({ id, amount: id % 40, city: `city-${id % 7}` })));
    await accept('install', { type: 'install', rows: model }, ['items', 'mirror']);
    model[0].amount = 31;
    await accept('visible-one', { type: 'update', key: 0, patch: { amount: 31 } }, ['items[0].amount', 'mirror[0].amount']);
    visible = false; await accept('hide', { type: 'visible', visible }, ['visible']);
    model[n - 1].amount = 2;
    await accept('hidden-update', { type: 'update', key: n - 1, patch: { amount: 2 } }, [`items[${n - 1}].amount`, `mirror[${n - 1}].amount`]);
    model[1].amount = 33; title = 'mixed';
    await accept('shared-data-and-lists', { type: 'mixed', key: 1, patch: { amount: 33 }, title }, ['title', 'items[1].amount', 'mirror[1].amount']);
    visible = true; await accept('show', { type: 'visible', visible }, ['visible']);
    model.unshift(model.pop()); await accept('move', { type: 'move', key: n - 1, to: 0 }, ['items', 'mirror']);
    model[0].amount = 41;
    await accept('update-moved', { type: 'update', key: n - 1, patch: { amount: 41 } }, ['items[0].amount', 'mirror[0].amount']);
    const removed = model.splice(1, 1)[0]; await accept('remove', { type: 'remove', key: removed.id }, ['items', 'mirror']);
    const added = { id: n + 1, amount: 18, city: 'new' }; model.push(added);
    await accept('append', { type: 'append', rows: [added] }, ['items', 'mirror']);
    model.length = 0; await accept('clear', { type: 'clear' }, ['items', 'mirror']);
    model.push({ id: 7, amount: 9, city: 'remount' });
    await accept('repopulate', { type: 'install', rows: model }, ['items', 'mirror']);
    const disposal = JSON.parse(await bounded(mini.evaluate(async () => {
      const page = getCurrentPages().slice(-1)[0], panel = page.selectComponent('#panel');
      const stale = panel.listOperate.bind(panel), before = { ...getApp().__listLifecycle };
      await new Promise(resolve => page.setData({ mounted: false }, resolve));
      await new Promise(resolve => wx.nextTick(resolve)); const after = { ...getApp().__listLifecycle };
      stale({ type: 'update', key: 7, patch: { amount: 88 } });
      await new Promise(resolve => setTimeout(resolve, 50));
      return JSON.stringify({ before, after, final: { ...getApp().__listLifecycle }, missing: !page.selectComponent('#panel') });
    }), 'Dual list disposal'));
    assert(disposal.missing); assert.equal(disposal.after.detached, disposal.before.detached + 1);
    assert.equal(disposal.after.cleanup, disposal.before.cleanup + 1); assert.equal(disposal.final.writes, disposal.after.writes);
    result.checks.push({ n, id: 'unmount-and-stale-update', disposal });
    if (control) { await control.discard(); await control.checkpoint({ n }); await control.restore(); control = undefined; }
    await save();
  }
  assert.equal(result.checks.length, 42); assert.deepEqual(result.exceptions, []);
  result.state = 'complete';
} catch (error) {
  result.state = 'failed'; result.error = error.stack ?? String(error);
  if (mini) try {
    result.failureState = JSON.parse(await bounded(mini.evaluate(() => {
      const page = getCurrentPages().slice(-1)[0], panel = page.selectComponent('#panel');
      return JSON.stringify({ build: getApp().__benchmarkBuild, route: page.route,
        items: panel?.data.items?.length, mirror: panel?.data.mirror?.length,
        trace: panel?.__listTrace, lifecycle: getApp().__listLifecycle });
    }), 'Preserve dual list failure'));
  } catch (captureError) { result.captureError = String(captureError); }
} finally {
  if (control) try { await control.restore(); } catch (error) { result.restoreError = String(error); result.state = 'failed'; }
  try {
    await verifyHashes(root, { ...result.inputs, ...result.sources });
    if (result.project) await verifyHashes(result.project.path, result.project.hashes);
  } catch (error) { result.verificationError = String(error); result.state = 'failed'; }
  mini?.disconnect(); await save();
  if (result.state === 'complete') completeRun(run); else failRun(run, new Error(result.error ?? result.verificationError ?? result.restoreError));
  console.log(JSON.stringify({ directory: path.relative(root, run.results), state: result.state, phase: result.phase, error: result.error }));
  if (result.state !== 'complete') process.exitCode = 1;
}
