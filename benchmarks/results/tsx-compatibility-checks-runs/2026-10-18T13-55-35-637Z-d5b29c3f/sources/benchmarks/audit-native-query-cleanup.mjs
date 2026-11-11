import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { componentFixture } from './shared/wechat-component.mjs';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd();
const sources = {
  console: 'benchmarks/results/native-console-retention-runs/2026-10-15T01-51-15-562Z-c344eeaf/probe.json',
  queries: 'benchmarks/results/native-query-cleanup-runs/2026-10-15T01-56-33-862Z-08d7ffed/probe.json',
  retainers: 'benchmarks/results/native-query-retainers-runs/2026-10-15T01-56-32-734Z-55be4352/analysis.json',
};
const run = runPaths(root, 'native-query-cleanup-audit'); await reserveRun(run);
const result = { state: 'running', sources,
  scope: 'Audit console disposal, fixed-generation query controls and redacted root paths. Preserve known wrong-target queries; no simulator mutations or claims about SDK fixes, historical renderer PID or old latency samples.' };
const read = async file => JSON.parse(await readFile(path.join(root, file)));
const fixture = componentFixture(5000);
const checkScan = raw => {
  assert.equal(raw.completed, 5000); assert.equal(raw.pending, 0); assert.equal(raw.active, false);
  assert.deepEqual(raw.errors, []);
  for (const field of ['hosts', 'rows', 'props']) assert.equal(raw[field].length, fixture.length);
  const mismatches = [], groups = new Map();
  for (let i = 0; i < fixture.length; i++) {
    const host = raw.hosts[i], queried = raw.rows[i], prop = raw.props[i];
    assert.equal(host.expectedId, fixture[i].id); assert.equal(host.valueId, fixture[i].id);
    assert.deepEqual({ ...prop.meta, amount: prop.amount }, fixture[i]);
    assert.match(host.nativeId, /^[a-f0-9]{8}$/);
    groups.set(host.nativeId, [...(groups.get(host.nativeId) ?? []), i]);
    if (host.expectedId !== queried.row.dataset.id) mismatches.push(i);
    else {
      assert.deepEqual(queried.row.dataset, fixture[i]);
      assert(queried.row.width > 0 && queried.row.height === 32);
      assert.equal(queried.high !== null, fixture[i].amount >= 20);
      assert.equal(queried.low !== null, fixture[i].amount < 20);
    }
  }
  assert.deepEqual(mismatches, [254]); assert.equal(groups.size, 4999);
  assert.deepEqual([...groups].filter(([, indices]) => indices.length > 1), [['3fa84967', [254, 3260]]]);
  assert.deepEqual(raw.rows[254], raw.rows[3260]);
  return raw;
};
try {
  result.inputs = await hashFiles(root, ['benchmarks/audit-native-query-cleanup.mjs',
    'benchmarks/shared/wechat-component.mjs', 'benchmarks/shared/wechat-column-layout.mjs', 'benchmarks/shared/evidence.mjs']);
  const [consoleProbe, queries, retainers] = await Promise.all(Object.values(sources).map(async source => {
    const data = await read(source); assert.equal(data.state, 'complete');
    assert.equal((await read(`${path.dirname(source)}/run.json`)).state, 'complete');
    await verifyHashes(root, data.inputs); return data;
  }));
  const original = checkScan(await read(`${path.dirname(queries.source)}/repeated.json`));
  let checkedQueries = 0;
  for (const [source, probe] of [[sources.console, consoleProbe], [sources.queries, queries]]) {
    assert.deepEqual(probe.before, probe.after); assert.equal(probe.before.stats.pending, 0);
    assert.equal(probe.before.stats.instances, 5000);
    for (const scan of probe.scans) {
      await verifyHashes(path.join(root, path.dirname(source)), scan.hashes);
      const raw = checkScan(await read(`${path.dirname(source)}/${scan.file}`));
      assert.deepEqual(raw.hosts, original.hosts); assert.deepEqual(raw.rows, original.rows);
      checkedQueries += raw.rows.length;
    }
    assert(probe.samples.every(sample => sample.inspector.enabled && sample.inspector.nodeIds === 35004
      && sample.inspector.reverseIds === 35004 && sample.dom.nodes === 130085));
  }
  assert.equal(consoleProbe.scans.length, 2); assert.equal(queries.scans.length, 12);
  const first = consoleProbe.samples[0], discarded = consoleProbe.samples[1];
  assert.equal(first.phase, 'before'); assert.equal(discarded.phase, 'after-first-discard');
  assert(first.heap.usedSize > discarded.heap.usedSize);
  const controls = queries.samples.filter(sample => sample.phase.startsWith('no-query-'));
  assert.equal(controls.length, 3);
  assert(controls.every(sample => sample.heap.usedSize === controls[0].heap.usedSize));
  assert(queries.samples.every(sample => JSON.stringify(sample.registry) === JSON.stringify(queries.samples[0].registry)));
  assert.equal(queries.samples[0].registry.count, 135045);
  const final = queries.samples.at(-1); assert.equal(final.phase, 'final');
  assert.equal(queries.initialRows, 5000); assert.equal(queries.finalRows, 5000);
  const consoleRoots = retainers.largeContainers.flatMap(item => item.path.filter(step => /DevTools console$/.test(step.via?.name)));
  assert(consoleRoots.length >= 1);
  await verifyHashes(path.join(root, path.dirname(sources.queries)), queries.artifacts);
  result.findings = {
    consoleReleasedBytes: first.heap.usedSize - discarded.heap.usedSize,
    repeatedQueryScans: 12, fullQueryWitnesses: checkedQueries, actualRowsBeforeAndAfter: 5000,
    knownWrongQueryPreserved: '255 returns 3261, native ID 3fa84967',
    baselineHeap: controls[0].heap.usedSize, finalHeap: final.heap.usedSize,
    finalHeapDelta: final.heap.usedSize - controls[0].heap.usedSize,
    domNodes: 130085, callbackRegistryEntries: 135045, consoleRootPaths: consoleRoots.length,
    measurementLimit: 'The registry count allocates a transient 135k-key array after forced GC; intermediate samples include that observer overhead. Final-to-baseline change is descriptive, not a proof of zero leak for arbitrary workloads.',
  };
  result.sourceHashes = await hashFiles(root, Object.values(sources).flatMap(file => [file, `${path.dirname(file)}/run.json`]));
  await verifyHashes(root, result.inputs); result.state = 'passed';
} catch (error) { result.state = 'failed'; result.error = error.stack; }
await writeFile(path.join(run.results, 'audit.json'), JSON.stringify(result, null, 2) + '\n');
if (result.state === 'passed') completeRun(run); else failRun(run, new Error(result.error));
console.log(JSON.stringify({ directory: run.results, ...result }));
if (result.state !== 'passed') process.exitCode = 1;
