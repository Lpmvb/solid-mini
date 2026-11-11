import assert from 'node:assert/strict';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import { componentFixture } from './shared/wechat-component.mjs';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd();
const [matrixFile, identityFile, failedFile, fixedFile, domFile, limitFile] = process.argv.slice(2);
assert([matrixFile, identityFile, failedFile, fixedFile, domFile, limitFile].every(Boolean));
const run = runPaths(root, 'dual-list-identity-audit'); await reserveRun(run);
const sources = {};
async function load(file, state) {
  Object.assign(sources, await hashFiles(root, [file]));
  const value = JSON.parse(await readFile(path.join(root, file)));
  if (state) assert.equal(value.state, state, file);
  const meta = path.join(path.dirname(file), 'run.json');
  Object.assign(sources, await hashFiles(root, [meta]));
  assert.equal(JSON.parse(await readFile(meta)).state, state === 'failed' ? 'failed' : 'complete');
  return value;
}
async function artifacts(file, value) {
  if (value.artifacts) await verifyHashes(path.dirname(file), value.artifacts);
}
async function inputs(value, replacement = {}) {
  for (const [file, hash] of Object.entries(value.inputs ?? {})) {
    const actual = replacement[file] ?? file;
    assert.equal((await hashFiles(root, [actual]))[actual], hash, `Input ${file}, resolved as ${actual}`);
    Object.assign(sources, await hashFiles(root, [actual]));
  }
}
function replay(data, patches) {
  for (const patch of patches) for (const [key, value] of Object.entries(JSON.parse(patch))) {
    const parts = key.replace(/\[(\d+)\]/g, '.$1').split('.'); let target = data;
    for (const part of parts.slice(0, -1)) { assert(part in target); target = target[part]; }
    target[parts.at(-1)] = value;
  }
}
const steps = ['empty-initial', 'install', 'visible-one', 'hide', 'hidden-update', 'shared-data-and-lists',
  'show', 'move', 'update-moved', 'remove', 'append', 'clear', 'repopulate', 'unmount-and-stale-update'];
async function dualChecks(file, result, split) {
  const expected = [100, 1000, 5000].flatMap(n => steps.map(id => ({ n, id })));
  assert.deepEqual(result.checks.map(({ n, id }) => ({ n, id })), expected.slice(0, result.checks.length));
  for (const n of [100, 1000, 5000]) {
    const model = [], wire = {}; let visible = true, title = 'initial', offset = 0;
    for (const check of result.checks.filter(check => check.n === n)) {
      if (check.id === 'unmount-and-stale-update') {
        const { before, after, final, missing } = check.disposal; assert(missing);
        assert.equal(after.detached, before.detached + 1); assert.equal(after.cleanup, before.cleanup + 1);
        assert.equal(final.writes, after.writes); continue;
      }
      let keys;
      switch (check.id) {
        case 'empty-initial': keys = ['visible', 'title', 'items', 'mirror']; break;
        case 'install': model.push(...Array.from({ length: n }, (_, id) => ({ id, amount: id % 40, city: `city-${id % 7}` }))); keys = ['items', 'mirror']; break;
        case 'visible-one': model[0].amount = 31; keys = ['items[0].amount', 'mirror[0].amount']; break;
        case 'hide': visible = false; keys = ['visible']; break;
        case 'hidden-update': model[n - 1].amount = 2; keys = [`items[${n - 1}].amount`, `mirror[${n - 1}].amount`]; break;
        case 'shared-data-and-lists': model[1].amount = 33; title = 'mixed'; keys = ['title', 'items[1].amount', 'mirror[1].amount']; break;
        case 'show': visible = true; keys = ['visible']; break;
        case 'move': model.unshift(model.pop()); keys = ['items', 'mirror']; break;
        case 'update-moved': model[0].amount = 41; keys = ['items[0].amount', 'mirror[0].amount']; break;
        case 'remove': model.splice(1, 1); keys = ['items', 'mirror']; break;
        case 'append': model.push({ id: n + 1, amount: 18, city: 'new' }); keys = ['items', 'mirror']; break;
        case 'clear': model.length = 0; keys = ['items', 'mirror']; break;
        case 'repopulate': model.push({ id: 7, amount: 9, city: 'remount' }); keys = ['items', 'mirror']; break;
        default: assert.fail(check.id);
      }
      const witnessFile = path.join(path.dirname(file), check.witness.file);
      await verifyHashes(path.dirname(file), check.witness.hashes);
      Object.assign(sources, await hashFiles(root, [witnessFile]));
      const witness = JSON.parse(await readFile(witnessFile));
      const patches = witness.trace.patches.slice(offset); offset = witness.trace.patches.length;
      assert.equal(patches.length, 1); assert.deepEqual(Object.keys(JSON.parse(patches[0])).sort(), keys.sort());
      assert.equal(witness.trace.pending, 0); assert.equal(witness.trace.peak, 1); assert.equal(witness.trace.callbacks, offset);
      replay(wire, patches); assert.deepEqual(wire, { visible, title, items: model, mirror: model });
      assert.deepEqual(witness.data, wire); assert.deepEqual(witness.model, model);
      const rendered = visible ? model : [];
      for (const nodes of witness.nodes.slice(0, 2)) {
        assert.deepEqual(nodes.map(node => node.dataset), rendered);
        assert.equal(new Set(nodes.map(node => node.dataset.id)).size, rendered.length);
        for (const node of nodes) assert(node.width > 0 && Math.abs(node.height - 24) < .1);
      }
      for (const [index, predicate] of [[2, row => row.amount >= 20], [3, row => row.amount < 20]]) {
        assert.deepEqual(witness.nodes[index].map(node => node.dataset.id), rendered.filter(predicate).map(row => row.id));
        for (const node of witness.nodes[index]) assert(node.width > 0 && node.height > 0);
      }
      if (split) for (const [index, surface] of witness.surfaces.entries())
        assert.deepEqual(surface, { rows: model, visible, mirrored: index === 1 });
    }
  }
}
try {
  const auditInputs = await hashFiles(root, ['benchmarks/audit-dual-list-and-identity.mjs',
    'benchmarks/shared/evidence.mjs', 'benchmarks/shared/wechat-component.mjs']);
  const matrix = await load(matrixFile, 'failed'), identity = await load(identityFile, 'complete');
  const failed = await load(failedFile, 'failed'), fixed = await load(fixedFile, 'complete');
  const independent = await load(domFile, 'complete'), limit = await load(limitFile, 'complete');
  assert.equal(identity.source, matrixFile); assert.equal(independent.source, fixedFile);
  assert.equal(matrix.exceptions.length, 0); assert.equal(matrix.transportRecoveries.length, 0);
  const arms = ['flat-local', 'split-index', 'flat-component', 'split-component-hot', 'split-component-scalar',
    'framework-split-component', 'column-list-component', 'native-value-component', 'native-deferred-component',
    'vue-split-component', 'framework-sync-component', 'public-component', 'public-list-component'];
  assert.deepEqual(matrix.methodology.arms.map(arm => arm.name), arms);
  assert.deepEqual(matrix.methodology.sizes, [100, 1000, 5000]); assert.equal(matrix.methodology.rounds, 3);
  const expected = [], updates = ['install', 'visible-one', 'visible-last', 'metadata-one', 'range', 'hide', 'hidden-one', 'hidden-range', 'show'];
  const structures = ['move', 'update-moved', 'remove', 'append', 'clear'];
  for (let round = -1; round < 3; round++) {
    const offset = round + 1;
    for (const arm of [...arms.slice(offset), ...arms.slice(0, offset)]) for (const n of [100, 1000, 5000])
      for (const id of [...updates, ...(round === -1 ? structures : [])]) expected.push({ round, arm, n, id, structural: structures.includes(id) });
  }
  const key = entry => Object.fromEntries(['round', 'arm', 'n', 'id', 'structural'].map(name => [name, name === 'structural' ? !!entry[name] : entry[name]]));
  assert.equal(expected.length, 1599); assert.equal(matrix.correctness.length, 645); assert.equal(matrix.measurements.length, 99);
  assert.deepEqual(matrix.correctness.map(key), expected.slice(0, 645));
  assert.deepEqual(matrix.measurements.map(key), expected.slice(0, 645).filter(entry => entry.round >= 0));
  assert.deepEqual(key(matrix.pendingSample), expected[645]); assert.match(matrix.error, /4999 unique for 5000 rows/);
  for (const check of matrix.correctness) for (const flag of ['model', 'view', 'wxml', 'branches', 'callback', 'replay', 'patchKeys']) assert.equal(check[flag], true);
  for (const sample of matrix.measurements) {
    assert.equal(sample.clock, 'Date.now'); assert.equal(sample.pending, 0);
    assert.equal(sample.calls, sample.patches.length);
    assert.equal(sample.bytes, sample.patches.reduce((bytes, patch) => bytes + Buffer.byteLength(patch), 0));
  }
  for (const entry of [...matrix.debugRecords, ...failed.debugRecords, ...fixed.debugRecords]) {
    assert.equal(entry.control.state, 'restored'); assert.equal(entry.control.restored.enabled, entry.control.initial.enabled);
    for (const release of entry.control.releases) {
      assert.equal(release.before - release.removed, release.after); assert.equal(release.after, release.connected);
      assert.equal(release.reverseBefore - release.reverseRemoved, release.reverseIds);
    }
  }
  await artifacts(identityFile, identity); await inputs(identity);
  assert.deepEqual(identity.before, identity.after); assert.deepEqual(identity.processesBefore, identity.processesAfter);
  const initial = JSON.parse(await readFile(path.join(path.dirname(identityFile), 'initial.json')));
  const repeated = JSON.parse(await readFile(path.join(path.dirname(identityFile), 'repeated.json')));
  const browserRows = JSON.parse(await readFile(path.join(path.dirname(identityFile), 'dom.json')));
  const fixture = componentFixture(5000), groups = new Map();
  assert.equal(initial.measured.length, 5000); assert.equal(browserRows.length, 5000);
  for (const [index, measured] of initial.measured.entries()) {
    const id = measured.identity.nativeId; groups.set(id, [...(groups.get(id) ?? []), index]);
    assert.equal(measured.identity.expectedId, fixture[index].id);
    assert.deepEqual({ ...initial.rendered[index].meta, amount: initial.rendered[index].amount }, fixture[index]);
    for (const [name, value] of Object.entries(fixture[index])) assert.equal(browserRows[index].dataset[name], String(value));
    assert(browserRows[index].width > 0 && browserRows[index].height === 32);
    assert.equal(browserRows[index].high, fixture[index].amount >= 20 ? 'HIGH' : null);
    assert.equal(browserRows[index].low, fixture[index].amount < 20 ? 'LOW' : null);
  }
  const collisions = [...groups].filter(([, indices]) => indices.length > 1);
  assert.deepEqual(collisions, [['4c3c7142', [2780, 4355]]]);
  for (const item of repeated) assert.deepEqual(item.measured, initial.measured[item.index]);
  assert.equal(repeated.length, 2); assert(repeated.every(item => item.measured.row.dataset.id === 4356));
  assert.match(identity.mapping.allocator, /_idNodeMap\.set/); assert.equal(identity.mapping.mapped[0].id, 4356);
  const historicalProbe = 'benchmarks/results/dual-list-barrier-inputs-runs/2026-10-15T06-03-18-408Z-69d90f39/probe-before-barrier-metadata.mjs';
  await inputs(failed, { 'benchmarks/probe-wechat-dual-list-boundary.mjs': historicalProbe }); await inputs(fixed);
  assert.equal(failed.checks.length, 29); assert.equal(fixed.checks.length, 42);
  assert.equal(failed.pending.n, 5000); assert.equal(failed.pending.id, 'install');
  assert.equal(failed.failureState.trace.pending, 1); assert.equal(failed.failureState.trace.callbacks, 1);
  assert.deepEqual(failed.exceptions, []); assert.deepEqual(fixed.exceptions, []);
  await dualChecks(failedFile, failed, false); await dualChecks(fixedFile, fixed, true);
  const historical = await readFile(path.join(failed.project.path, 'miniprogram/components/panel/index.js'), 'utf8');
  const barrier = historical.slice(historical.lastIndexOf('async listWitness(){'));
  assert.match(barrier, /^async listWitness\(\)\{for\(let (\w+)=0;\1<600;\1\+\+\)/);
  assert.match(barrier, /setTimeout\(\w+,10\)/); assert(!barrier.includes('45000'));
  for (const project of [matrix.projectEvidence, { project: failed.project.path, projectHashes: failed.project.hashes },
    { project: fixed.project.path, projectHashes: fixed.project.hashes }]) await verifyHashes(project.project, project.projectHashes);
  assert.deepEqual(fixed.renderRoots.changedFiles.sort(), ['js', 'json', 'wxml'].map(ext => `miniprogram/components/panel/index.${ext}`).sort());
  assert.equal(fixed.renderRoots.added.length, 4);
  await inputs(limit); await artifacts(limitFile, limit);
  const errors = await load(limit.source, 'complete'), cpu = await load(errors.source, 'complete');
  assert.equal(cpu.source, failedFile); await inputs(cpu); await inputs(errors); await artifacts(errors.source, cpu);
  assert.deepEqual(cpu.before, cpu.after); assert.deepEqual(cpu.processesBefore, cpu.processesAfter);
  const view = errors.captures.find(capture => capture.target.url.includes('/__pageframe__/'));
  assert(view.events.some(event => event.message?.text.includes('Dom limit exceeded')));
  for (const capture of errors.captures) { assert(capture.disposed); assert.equal(capture.pid, capture.pidAfter); }
  const idle = [];
  for (const renderer of cpu.renderers) {
    const profile = JSON.parse(await readFile(path.join(path.dirname(errors.source), renderer.cpu.file)));
    const names = new Map(profile.nodes.map(node => [node.id, node.callFrame.functionName]));
    const samples = profile.samples.filter(id => names.get(id) === '(idle)').length;
    assert.equal(profile.samples.length, renderer.cpu.samples); assert(samples / profile.samples.length > .99);
    idle.push({ id: renderer.id, samples: profile.samples.length, idle: samples });
  }
  const flowFile = 'benchmarks/results/dual-list-flow-stall-runs/2026-10-15T06-02-25-485Z-aac051a1/capture.json';
  const flow = await load(flowFile, 'complete'); await inputs(flow);
  assert.equal(flow.source, errors.source); assert.deepEqual(flow.before, flow.after);
  assert.equal(flow.actual.flow.iteratorRunning, true); assert.deepEqual(flow.actual.flow.pendingCallbacks, [4]);
  assert.equal(flow.actual.nativeData.items, 5000); assert.equal(flow.actual.nativeData.mirror, 5000);
  assert.equal(flow.actual.nativeData.recursiveUpdateLevel, 1); assert.equal(flow.actual.dom.primary, 0); assert.equal(flow.actual.dom.mirror, 0);
  assert.match(limit.actual.factory, /\$gwxc\+\+;if\(\$gwxc>=16000\)/); assert.match(limit.actual.render, /\$gwxc=0/);
  const templateCases = [];
  for (const [primary, mirror] of [[100, 100], [1000, 1000], [5000, 0], [0, 5000], [5000, 5000]]) {
    const context = vm.createContext({ console: { log() {} } });
    vm.runInContext(`var window=globalThis;var $gwxc=0;var __WXML_GLOBAL__={};var __wxAppCode__={};var factory=${limit.actual.factory};var render=factory('./components/panel/index.wxml');`, context, { timeout: 10000 });
    context.input = { visible: true, title: 'initial', items: Array.from({ length: primary }, (_, id) => ({ id, amount: id % 40, city: `city-${id % 7}` })),
      mirror: Array.from({ length: mirror }, (_, id) => ({ id, amount: id % 40, city: `city-${id % 7}` })) };
    let error;
    try { vm.runInContext('render(input,{},{})', context, { timeout: 10000 }); } catch (caught) { error = String(caught); }
    const previous = limit.cases.find(entry => entry.primary === primary && entry.mirror === mirror);
    assert.equal(context.$gwxc, previous.counter);
    if (primary === 5000 && mirror === 5000) assert.match(error, /Dom limit exceeded/); else assert.equal(error, undefined);
    templateCases.push({ primary, mirror, counter: context.$gwxc, failed: !!error });
  }
  await inputs(independent); await artifacts(domFile, independent); await verifyHashes(root, independent.existingScene);
  assert.deepEqual(independent.processesBefore, independent.processesAfter);
  const actual = JSON.parse(await readFile(path.join(path.dirname(domFile), 'dom.json')));
  const witness = JSON.parse(await readFile(path.join(path.dirname(domFile), 'witness.json')));
  assert.deepEqual(actual.roots.map(root => root.id), ['primary', 'mirror']); assert.match(actual.render, /\$gwxc=0/);
  assert.equal(witness.trace.pending, 0); assert.equal(witness.trace.patches.length, 2);
  assert.deepEqual(Object.keys(JSON.parse(witness.trace.patches[1])).sort(), ['items', 'mirror']);
  for (const [list, rows] of actual.rows.entries()) {
    assert.equal(rows.length, 5000); assert.equal(new Set(rows.map(row => row.dataset.id)).size, 5000);
    for (const [index, row] of rows.entries()) {
      assert.deepEqual(row.dataset, { id: String(index), amount: String(index % 40), city: `city-${index % 7}` });
      assert(row.width > 0 && Math.abs(row.height - 24) < .1);
      assert.equal(row.className, row.prefix + (list ? 'mirror-row' : 'panel-row'));
      assert.equal(row.high, !list && index % 40 >= 20 ? 'HIGH' : null);
      assert.equal(row.low, !list && index % 40 < 20 ? 'LOW' : null);
    }
  }
  const snapshots = {};
  for (const file of Object.keys({ ...auditInputs, ...fixed.inputs, ...independent.inputs })) {
    if (!file.endsWith('.mjs') && !file.endsWith('.js') && !file.endsWith('.wxml')) continue;
    const destination = path.join(run.results, 'sources', file); await mkdir(path.dirname(destination), { recursive: true });
    await copyFile(file, destination); Object.assign(snapshots, await hashFiles(run.results, [path.relative(run.results, destination)]));
  }
  await verifyHashes(root, auditInputs); await verifyHashes(root, sources);
  await writeFile(path.join(run.results, 'audit.json'), JSON.stringify({ state: 'passed', inputs: auditInputs, sources, snapshots,
    matrix: { state: 'failed', acceptedSamples: 99, acceptedChecks: 645, requiredSamples: 1053, requiredChecks: 1599,
      rejected: key(matrix.pendingSample), collision: collisions },
    dualList: { originalState: 'failed', originalChecks: 29, barrier: { attempts: 600, timerMs: 10, wallClockDeadline: false },
      compiledCases: templateCases, idle, fixedChecks: 42, actualPrimaryRows: 5000, actualMirrorRows: 5000 },
    limits: 'Independent model/order/field/layout/branch/replay/callback and input-integrity checks. The split native render variant resolves this fixture boundary; no SDK allocator deployment, stable performance ranking, full matrix completion, historical failure rewrite, TSX or physical-device claim.' }, null, 2) + '\n', { flag: 'wx' });
  completeRun(run); console.log(`Saved ${path.relative(root, run.results)}`);
} catch (error) { failRun(run, error); throw error; }
