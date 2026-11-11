import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), args = process.argv.slice(2);
const captures = args.filter(arg => arg.startsWith('--stall-capture='));
assert(captures.length <= 1);
const stallCapture = captures[0]?.slice('--stall-capture='.length);
const archives = args.filter(arg => arg.startsWith('--archived-inputs='));
assert(archives.length <= 1);
const archivedInputs = archives[0]?.slice('--archived-inputs='.length);
const sources = args.filter(arg => !arg.startsWith('--stall-capture=') && !arg.startsWith('--archived-inputs='));
assert(sources.length > 0, 'Pass completed component-native-identity run directories');
const run = runPaths(root, 'native-identity-audit');
await reserveRun(run);
const result = { state: 'running', runs: [],
  scope: 'Independent replay of archived host-to-row identities. Cross-cycle ID reuse is not a simultaneous collision. A passed evidence audit does not turn a captured diagnostic failure into a successful benchmark.' };
const save = () => writeFile(path.join(run.results, 'audit.json'), JSON.stringify(result, null, 2) + '\n');

function inspect(raw) {
  assert.equal(raw.rows.length, 5000);
  assert.equal(raw.hosts.length, raw.rows.length);
  assert.equal(raw.props.length, raw.rows.length);
  assert.equal(raw.pending, 0);
  assert.deepEqual([...raw.hosts.map(h => h.expectedId)].sort((a, b) => a - b), Array.from({ length: 5000 }, (_, i) => i + 1));
  assert.deepEqual([...raw.props.map(h => h.id)].sort((a, b) => a - b), Array.from({ length: 5000 }, (_, i) => i + 1));
  const ids = new Map(), returned = new Map(), mismatches = [];
  for (let i = 0; i < raw.hosts.length; i++) {
    const h = raw.hosts[i], row = raw.rows[i]?.row;
    assert.match(h.nativeId, /^[0-9a-f]{8}$/);
    assert.equal(h.valueId, h.expectedId);
    ids.set(h.nativeId, [...(ids.get(h.nativeId) ?? []), h.expectedId]);
    returned.set(row?.dataset?.id, (returned.get(row?.dataset?.id) ?? 0) + 1);
    if (h.expectedId !== row?.dataset?.id) mismatches.push({ index: i, ...h, returnedId: row?.dataset?.id });
  }
  return { rows: raw.rows.length, uniqueNativeIds: ids.size, uniqueReturnedIds: returned.size,
    missingNativeIds: 0, nativeCollisions: [...ids].filter(([, values]) => values.length > 1), mismatches };
}

try {
  result.inputs = await hashFiles(root, ['benchmarks/audit-native-identity.mjs', 'benchmarks/shared/evidence.mjs']);
  const archived = archivedInputs && JSON.parse(await readFile(path.join(archivedInputs, 'audit.json')));
  if (archived) assert.equal(archived.state, 'passed');
  for (const source of sources) {
    const directory = path.resolve(source), report = JSON.parse(await readFile(path.join(directory, 'probe.json')));
    const lifecycle = JSON.parse(await readFile(path.join(directory, 'run.json')));
    assert(['complete', 'failed'].includes(report.state));
    assert.equal(lifecycle.state, report.state);
    assert.deepEqual(report.exceptions, []);
    assert.deepEqual(report.recoveries, []);
    await verifyHashes(root, report.original);
    let inputRoot = root;
    if (archived) {
      const previous = archived.runs.find(entry => path.resolve(entry.source) === directory);
      assert(previous?.inputSnapshot, 'Requested archive must cover this exact run');
      assert.deepEqual(previous.inputSnapshot.hashes, report.inputs);
      await verifyHashes(directory, previous.reportHashes);
      inputRoot = path.resolve(previous.inputSnapshot.directory);
    }
    await verifyHashes(inputRoot, report.inputs);
    const original = JSON.parse(await readFile(report.source));
    await verifyHashes(original.projectEvidence.project, original.projectEvidence.projectHashes);
    await verifyHashes(root, original.projectEvidence.bundleHashes);
    const seen = new Map(), reuse = [];
    const entry = { source, state: report.state, scans: report.scans.length, witnesses: 0,
      simultaneousCollisionScans: [], crossCycleReuse: reuse,
      reportHashes: await hashFiles(directory, ['probe.json', 'run.json']) };
    const current = await hashFiles(root, Object.keys(report.inputs));
    entry.currentInputDrift = Object.keys(report.inputs).filter(file => current[file] !== report.inputs[file]);
    const inputDirectory = path.join(run.results, 'inputs', path.basename(directory));
    for (const file of Object.keys(report.inputs)) {
      const destination = path.join(inputDirectory, file);
      await mkdir(path.dirname(destination), { recursive: true });
      await writeFile(destination, await readFile(path.join(inputRoot, file)));
    }
    await verifyHashes(inputDirectory, report.inputs);
    entry.inputSnapshot = { directory: path.relative(root, inputDirectory), hashes: report.inputs };
    for (let i = 0; i < report.scans.length; i++) {
      const scan = report.scans[i];
      assert.equal(scan.cycle, i);
      await verifyHashes(directory, scan.hashes);
      const raw = JSON.parse(await readFile(path.join(directory, scan.file))), actual = inspect(raw);
      for (const [key, value] of Object.entries(actual)) assert.deepEqual(scan[key], value);
      entry.witnesses += raw.hosts.length;
      const bad = actual.nativeCollisions.length || actual.mismatches.length || actual.uniqueReturnedIds !== 5000;
      if (bad) entry.simultaneousCollisionScans.push({ cycle: i, ...actual });
      else assert(raw.rows.every(r => r.row.width > 0 && r.row.height > 0));
      for (const host of raw.hosts) {
        const previous = seen.get(host.nativeId);
        if (previous && previous.cycle !== i) reuse.push({ nativeId: host.nativeId, previous,
          current: { cycle: i, expectedId: host.expectedId } });
        seen.set(host.nativeId, { cycle: i, expectedId: host.expectedId });
      }
    }
    if (report.state === 'complete') {
      assert.equal(report.scans.length, report.cycles + 1);
      assert.deepEqual(entry.simultaneousCollisionScans, []);
      assert.equal(report.counterexample, undefined);
      assert.equal(report.pending, undefined);
    } else if (report.counterexample) {
      assert.equal(entry.simultaneousCollisionScans.length, 1);
      const counterexample = entry.simultaneousCollisionScans[0];
      assert.equal(counterexample.cycle, report.counterexample.cycle);
      assert.equal(counterexample.cycle, report.scans.length - 1);
      await verifyHashes(directory, report.counterexample.hashes);
      const repeated = JSON.parse(await readFile(path.join(directory, report.counterexample.repeatFile)));
      entry.repeated = inspect(repeated);
      assert.deepEqual(entry.repeated, Object.fromEntries(Object.keys(entry.repeated).map(k => [k, counterexample[k]])));
    } else {
      assert(stallCapture, 'A query timeout needs an explicit independent host capture');
      const timeout = report.error.match(/AppService __nativeIdentityScan timed out after 300000 ms; job ([a-f0-9-]+) retained for diagnosis/);
      assert(timeout, 'Other failures are not accepted as captured query timeouts');
      assert.deepEqual(entry.simultaneousCollisionScans, []);
      assert.equal(report.pending.cycle, report.scans.length);
      const captured = path.resolve(stallCapture), snapshot = JSON.parse(await readFile(path.join(captured, 'snapshot.json')));
      assert.equal(snapshot.state, 'complete');
      assert.equal(JSON.parse(await readFile(path.join(captured, 'run.json'))).state, 'complete');
      assert.equal(path.resolve(snapshot.source), path.join(directory, 'probe.json'));
      await verifyHashes(root, snapshot.inputs);
      const raw = snapshot.raw;
      assert.equal(raw.build, original.projectEvidence.buildId);
      assert.equal(raw.route, 'pages/native-value-component/index');
      assert.equal(raw.descriptorRestored, true);
      assert.deepEqual(raw.errors, []);
      assert.equal(raw.stats.pending, 0); assert.equal(raw.stats.instances, 5000);
      assert.deepEqual(raw.jobs.find(job => job.id === timeout[1]), { id: timeout[1], state: 'running' });
      assert.equal(raw.hosts.length, 5000); assert.equal(raw.props.length, 5000);
      assert.equal(new Set(raw.hosts.map(host => host.nativeId)).size, 5000);
      assert.deepEqual(raw.hosts.map(host => host.expectedId).sort((a, b) => a - b), Array.from({ length: 5000 }, (_, i) => i + 1));
      assert.deepEqual(raw.props.map(host => host.id).sort((a, b) => a - b), Array.from({ length: 5000 }, (_, i) => i + 1));
      for (const host of raw.hosts) { assert.match(host.nativeId, /^[0-9a-f]{8}$/); assert.equal(host.valueId, host.expectedId); }
      entry.incompleteScan = { kind: 'query-timeout', cycle: report.pending.cycle, pendingJob: timeout[1],
        capture: stallCapture, hashes: await hashFiles(captured, ['snapshot.json', 'run.json']),
        hostCount: raw.hosts.length, uniqueNativeIds: 5000,
        scope: 'Host identity only; no completed query results for this scan. Source run remains failed.' };
    }
    result.runs.push(entry);
    await save();
  }
  await verifyHashes(root, result.inputs);
  result.state = 'passed'; await save(); completeRun(run);
  console.log(JSON.stringify({ audit: run.results, runs: result.runs.map(({ crossCycleReuse, simultaneousCollisionScans, ...r }) =>
    ({ ...r, crossCycleReuse: crossCycleReuse.length, simultaneousCollisionScans: simultaneousCollisionScans.length })) }));
} catch (error) {
  result.state = 'failed'; result.error = error.stack; await save(); failRun(run, error); throw error;
}
