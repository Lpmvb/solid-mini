import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { componentFixture } from './shared/wechat-component.mjs';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd();
const sources = {
  collision: 'benchmarks/results/native-identity-collision-runs/2026-10-15T01-32-38-910Z-bcb4a975',
  retention: 'benchmarks/results/native-inspector-retention-runs/2026-10-15T01-27-51-465Z-995686dd',
  archivedRetentionInput: 'benchmarks/results/native-inspector-retention-inputs-runs/2026-10-15T01-29-31-620Z-e96b7ae0',
  rendererExit: 'benchmarks/results/wechat-renderer-exit-runs/2026-10-15T01-20-51-889Z-2e26c71e',
};
const run = runPaths(root, 'native-view-findings-audit'); await reserveRun(run);
const result = { state: 'running', sources,
  scope: 'Independent full-model replay of the natural collision and all actual DOM rows; verify controlled retention evidence without converting either interrupted source experiment to success. No simulator mutations.' };
const read = async (directory, file) => JSON.parse(await readFile(path.join(root, directory, file)));
const lifecycle = async (directory, state) => assert.equal((await read(directory, 'run.json')).state, state);
const fixture = componentFixture(5000);
const inspect = raw => {
  assert.equal(raw.hosts.length, 5000); assert.equal(raw.rows.length, 5000); assert.equal(raw.props.length, 5000);
  assert.equal(raw.pending, 0); assert.equal(raw.completed, 5000); assert.equal(raw.active, false);
  assert.deepEqual(raw.errors, []);
  const groups = new Map(), mismatches = [];
  for (let i = 0; i < 5000; i++) {
    const host = raw.hosts[i], row = raw.rows[i], prop = raw.props[i];
    assert.equal(host.expectedId, fixture[i].id); assert.equal(host.valueId, fixture[i].id);
    assert.match(host.nativeId, /^[a-f0-9]{8}$/);
    assert.deepEqual({ ...prop.meta, amount: prop.amount }, fixture[i]);
    groups.set(host.nativeId, [...(groups.get(host.nativeId) ?? []), i]);
    if (host.expectedId !== row.row.dataset.id) mismatches.push(i);
    else {
      assert.deepEqual(row.row.dataset, fixture[i]); assert(row.row.width > 0 && row.row.height === 32);
      assert.equal(row.high !== null, fixture[i].amount >= 20);
      assert.equal(row.low !== null, fixture[i].amount < 20);
    }
  }
  return { distinct: groups.size, duplicates: [...groups].filter(([, indices]) => indices.length > 1), mismatches };
};
try {
  result.inputs = await hashFiles(root, ['benchmarks/audit-native-view-findings.mjs', 'benchmarks/shared/evidence.mjs',
    'benchmarks/shared/wechat-component.mjs', 'benchmarks/shared/wechat-column-layout.mjs']);
  const collision = await read(sources.collision, 'capture.json');
  assert.equal(collision.state, 'complete'); await lifecycle(sources.collision, 'complete');
  await verifyHashes(root, collision.inputs); await verifyHashes(path.join(root, sources.collision), collision.artifacts);
  const first = await read(sources.collision, 'initial.json'), repeated = await read(sources.collision, 'repeated.json');
  const initial = inspect(first), again = inspect(repeated);
  assert.deepEqual(initial, again);
  assert.equal(initial.distinct, 4999); assert.equal(initial.duplicates.length, 1);
  assert.equal(initial.mismatches.length, 1);
  const [nativeId, indices] = initial.duplicates[0];
  assert.deepEqual(indices, [254, 3260]); assert.deepEqual(initial.mismatches, [254]);
  assert.deepEqual(first.rows[254], first.rows[3260]); assert.deepEqual(repeated.rows[254], repeated.rows[3260]);
  const dom = await read(sources.collision, 'dom.json');
  assert.equal(dom.length, 5000); assert.equal(new Set(dom.map(row => row.dataset.id)).size, 5000);
  for (let i = 0; i < 5000; i++) {
    for (const [key, value] of Object.entries(fixture[i])) assert.equal(dom[i].dataset[key], String(value));
    assert(dom[i].width > 0 && dom[i].height === 32);
    assert.equal(dom[i].high, fixture[i].amount >= 20 ? 'HIGH' : null);
    assert.equal(dom[i].low, fixture[i].amount < 20 ? 'LOW' : null);
  }
  assert.deepEqual(collision.before, collision.after);
  assert.deepEqual(collision.originalBefore, collision.originalAfter);
  const collisionSource = JSON.parse(await readFile(collision.source));
  assert.equal(collisionSource.state, 'failed');
  result.collision = { nativeId, hostIds: indices.map(i => fixture[i].id), returnedId: repeated.rows[254].row.dataset.id,
    queryWitnesses: first.rows.length + repeated.rows.length, actualDomRows: dom.length,
    sourceRemainsFailed: true, oldHistorical269To1356Root: 'unproven without historical native IDs' };

  const retention = await read(sources.retention, 'probe.json');
  assert.equal(retention.state, 'failed'); await lifecycle(sources.retention, 'failed');
  assert.match(retention.error, /Stop controlled diagnostic before heap pressure/);
  const archived = await read(sources.archivedRetentionInput, 'inputs.json');
  await lifecycle(sources.archivedRetentionInput, 'complete');
  await verifyHashes(path.join(root, sources.archivedRetentionInput), archived.hashes);
  assert.equal(archived.originalHash, retention.inputs[archived.originalPath]);
  const otherInputs = Object.fromEntries(Object.entries(retention.inputs).filter(([file]) => file !== archived.originalPath));
  await verifyHashes(root, otherInputs); await verifyHashes(path.join(root, sources.retention), retention.artifacts);
  assert.equal(retention.scans.length, 11);
  for (const scan of retention.scans) {
    await verifyHashes(path.join(root, sources.retention), scan.hashes);
    const scanResult = inspect(await read(sources.retention, scan.file));
    assert.equal(scanResult.distinct, 5000); assert.deepEqual(scanResult.mismatches, []);
  }
  const before = retention.samples.find(s => s.arm === 'existing-retention');
  const pruned = retention.samples.find(s => s.arm === 'after-disconnected-cache-prune');
  assert.equal(before.inspector.detached, 175000); assert.equal(pruned.inspector.detached, 0);
  assert.equal(before.inspector.connected, pruned.inspector.connected);
  assert.equal(before.dom.nodes - pruned.dom.nodes, 325000);
  const disabled = retention.samples.filter(s => s.arm === 'disabled' && s.cycle >= 0);
  assert.equal(disabled.length, 6);
  assert(disabled.every(s => !s.inspector.enabled && s.dom.nodes === 325085 && s.inspector.nodeIds === 140004));
  const enabled = retention.samples.filter(s => s.arm === 'enabled' && s.cycle >= 0);
  const reversal = retention.samples.filter(s => s.arm === 'enabled-reversal' && s.cycle >= 0);
  assert.equal(enabled.length, 3); assert.equal(reversal.length, 2);
  assert.deepEqual(enabled.map(s => s.inspector.detached), [35000, 70000, 105000]);
  assert.deepEqual(reversal.map(s => s.inspector.detached), [175000, 210000]);
  assert.equal(retention.restoredEnabled, true);
  assert.deepEqual(retention.retainedAfter, retention.retainedBefore);
  result.retention = { completeScans: 11, witnesses: 55000, prunedEntries: 175000,
    heapBefore: before.heap.usedSize, heapAfter: pruned.heap.usedSize,
    domBefore: before.dom.nodes, domAfter: pruned.dom.nodes,
    enabledDomGrowthPerCycle: 65000, disabledCycles: 6, disabledDomCount: 325085,
    disabledResidualHeapGrowth: disabled.at(-1).heap.usedSize - disabled[0].heap.usedSize,
    sourceRemainsFailed: true, boundary: 'DOM inspector retention is causal; residual heap growth and old OOM retainers are not fully resolved.' };

  const exit = await read(sources.rendererExit, 'capture.json');
  await lifecycle(sources.rendererExit, 'complete'); assert.equal(exit.state, 'complete');
  await verifyHashes(root, { ...exit.inputs, ...exit.original, ...exit.screenshotSource.hashes });
  await verifyHashes(path.join(root, sources.rendererExit), exit.artifacts);
  assert.equal(exit.before.views.find(v => v.id === 757).pid, 0);
  assert.equal(exit.before.views.find(v => v.id === 752).pid, 46075);
  assert.equal(exit.crash.pid, 67601);
  assert(exit.crash.annotations.some(a => a.name.value === 'v8-oom-location' && a.value.value === 'Ineffective mark-compacts near heap limit'));
  assert.deepEqual(exit.before.jobs, exit.after.jobs);
  result.rendererExit = { viewId: 757, pid: 0, liveAppServicePid: 46075, crashPid: 67601,
    attribution: 'correlated by process creation time; direct historical view-to-PID mapping absent' };
  result.sourceHashes = await hashFiles(root, Object.values(sources).flatMap(directory => {
    const file = directory === sources.collision || directory === sources.rendererExit ? 'capture.json'
      : directory === sources.retention ? 'probe.json' : 'inputs.json';
    return [`${directory}/${file}`, `${directory}/run.json`];
  }));
  await verifyHashes(root, result.inputs);
  result.state = 'passed';
  await writeFile(path.join(run.results, 'audit.json'), JSON.stringify(result, null, 2) + '\n');
  completeRun(run); console.log(JSON.stringify({ directory: run.results, ...result }));
} catch (error) {
  result.state = 'failed'; result.error = error.stack;
  await writeFile(path.join(run.results, 'audit.json'), JSON.stringify(result, null, 2) + '\n');
  failRun(run, error); throw error;
}
