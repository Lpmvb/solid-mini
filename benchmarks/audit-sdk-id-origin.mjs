import assert from 'node:assert/strict';
import { copyFile, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import vm from 'node:vm';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), [originFile, selectionFile, ...archives] = process.argv.slice(2);
assert(originFile && selectionFile && archives.length === 3, 'Pass origin, selection and three failed-candidate input archives');
const run = runPaths(root, 'sdk-id-origin-audit'); await reserveRun(run);
const result = { state: 'running', sources: {},
  scope: 'Independently check both preserved collision maps, runtime/package byte identity, exact logical allocator overwrite replay, all failed engine candidates and original input archives. A valid audit does not close the SDK failure or certify an activated engine.' };
const digest = value => createHash('sha256').update(value).digest('hex');
async function load(file, state) {
  Object.assign(result.sources, await hashFiles(root, [file]));
  const value = JSON.parse(await readFile(file)); assert.equal(value.state, state); return value;
}
function member(bytes, name) {
  let at = 18;
  for (let i = 0; i < bytes.readUInt32BE(14); i++) {
    const length = bytes.readUInt32BE(at); at += 4;
    const file = bytes.subarray(at, at + length).toString(); at += length;
    const offset = bytes.readUInt32BE(at), size = bytes.readUInt32BE(at + 4); at += 8;
    if (file === name) return { name, offset, size, bytes: bytes.subarray(offset, offset + size) };
  }
  throw new Error('Missing SDK member ' + name);
}
try {
  result.inputs = await hashFiles(root, ['benchmarks/audit-sdk-id-origin.mjs', 'benchmarks/shared/evidence.mjs']);
  const origin = await load(originFile, 'complete');
  await verifyHashes(root, origin.inputs); await verifyHashes(path.dirname(originFile), origin.artifacts);
  assert.deepEqual(origin.before, origin.after); assert.deepEqual(origin.processesBefore, origin.processesAfter);
  assert.equal(origin.logical.framework, 'exparser'); assert.equal(origin.contextReplay.disposed, true);
  assert.deepEqual(origin.logical.collisions, origin.view.collisions);
  for (const tree of [origin.logical, origin.view]) {
    assert.equal(tree.hostCount, 5000); assert.equal(tree.uniqueIds, 4999);
    assert.deepEqual(tree.collisions, [['4c3c7142', [
      { id: 2781, nativeId: '4c3c7142', mapped: false },
      { id: 4356, nativeId: '4c3c7142', mapped: true }]]]);
  }
  const bytes = await readFile(origin.shipped.packagePath);
  assert.equal(digest(bytes), origin.shipped.packageSha256);
  const sub = member(bytes, '/WASubContext.js'), main = member(bytes, '/WAServiceMainContext.js');
  const shipped = sub.bytes.toString();
  assert.equal(sub.offset, origin.shipped.offset); assert.equal(sub.size, origin.runtime.bytes);
  assert.equal(digest(sub.bytes), origin.runtime.sha256); assert.equal(digest(sub.bytes), origin.shipped.sha256);
  assert.equal(digest(await readFile(origin.runtime.externalPath)), origin.runtime.sha256);
  assert(shipped.includes(origin.logical.allocatorSource));
  const random = '()=>Math.floor(4294967296*(1+Math.random())).toString(16).slice(1)';
  assert(shipped.includes('V=' + random));
  assert(shipped.includes('initiator(){var e=this.__treeManager__,r=e.nodeId.allocNodeId(this,"")'));
  assert(shipped.includes('e.operationFlow.push([b.FLOW_ALLOC_NODE_ID,r])'));
  const a = {}, b = {}, allocator = { _idNodeMap: new Map() };
  const allocate = vm.runInNewContext(`const V=${random};({${origin.logical.allocatorSource}}).allocNodeId`,
    { Math: { floor: Math.floor, random: () => .25 } });
  const first = allocate.call(allocator, a, ''), second = allocate.call(allocator, b, '');
  assert.equal(first, '40000000'); assert.equal(second, first); assert.equal(allocator._idNodeMap.get(first), b);
  result.logicalOrigin = { hosts: 5000, uniqueIds: 4999, collision: origin.logical.collisions,
    runtimeSha256: origin.runtime.sha256, replay: { first, second, overwritten: true }, businessAndProcessesUnchanged: true };
  result.candidates = [];
  for (const archiveFile of archives) {
    const archive = await load(archiveFile, 'complete'); await verifyHashes(root, archive.sourceHash);
    await verifyHashes(path.dirname(archiveFile), archive.archivedInputs);
    const candidate = await load(archive.source, 'failed'); assert.equal(candidate.checks.length, 0);
    assert.equal(candidate.engineBefore.logical.framework, 'exparser');
    assert.equal(candidate.engineBefore.nativeView.framework, 'exparser');
    assert(candidate.engineBefore.contextSubscriptionDisposed);
    for (const [file, hash] of Object.entries({ ...candidate.inputs, ...candidate.project.buildInputs })) {
      assert.equal(archive.archivedInputs['sources/' + file], hash, file);
    }
    await verifyHashes(candidate.project.project, candidate.project.projectHashes);
    await verifyHashes(root, candidate.project.bundleHashes);
    result.candidates.push({ source: archive.source, requested: candidate.requested,
      actual: 'exparser', compatible: candidate.engineBefore.logical.compatible ?? null, checks: 0 });
  }
  const selection = await load(selectionFile, 'complete'); await verifyHashes(root, selection.inputs);
  const failed = await load(selection.source, 'failed');
  await verifyHashes(failed.project.project, failed.project.projectHashes);
  assert.equal(failed.checks.length, 0); assert.equal(failed.engineBefore, undefined);
  assert.equal(selection.before.current.build, failed.project.buildId);
  assert.equal(selection.after.current.build, failed.project.buildId);
  assert.equal(selection.before.current.route, 'pages/startup/index');
  assert.equal(selection.after.current.route, 'pages/native-value-component/index');
  assert.equal(selection.after.logical.framework, 'exparser');
  assert(selection.breakpointRemoved && selection.subscriptionDisposed);
  assert.equal(selection.runtime.sha256, digest(main.bytes));
  const excerpt = main.bytes.toString().slice(main.bytes.toString().indexOf('y2=e=>'), main.bytes.toString().indexOf('y2=e=>') + 1050);
  assert.equal(selection.runtime.excerpt, excerpt);
  assert.equal(selection.observation.pauses.length, 1); assert.deepEqual(selection.observation.errors, []);
  assert.deepEqual(selection.selection, { compatible: true, environment: { CS: true, FZ: false },
    experiment: false, feature: 1, path: 'pages/native-value-component/index', permission: 0, renderer: 'webview', versionGate: false });
  result.selection = { source: selectionFile, selection: selection.selection, windowEnableObserved: false,
    actual: selection.after.logical.framework, cleanup: true, runtimeSha256: selection.runtime.sha256 };
  await copyFile('/tmp/solid-mini-REA-engine-gates-summary.json', path.join(run.results, 'rea-summary.json'));
  const rea = JSON.parse(await readFile(path.join(run.results, 'rea-summary.json')));
  assert.equal(rea.normalized_result.summary.statistics.parsed_javascript_files, 2);
  assert.equal(rea.normalized_result.summary.statistics.parse_failures, 0);
  result.staticAnalysis = { parentEvidence: rea.normalized_result.parent_evidence_id,
    limitation: 'Focused shipped compiler syntax only; semantic coverage unknown, unresolved dependencies. The earlier full SDK analysis exhausted its heap. Static analysis does not certify the active engine.' };
  await writeFile(path.join(run.results, 'sdk-excerpts.json'), JSON.stringify({
    selection: selection.runtime.excerpt, random, allocator: origin.logical.allocatorSource }, null, 2) + '\n');
  result.artifacts = await hashFiles(run.results, ['rea-summary.json', 'sdk-excerpts.json']);
  await verifyHashes(root, result.sources); await verifyHashes(root, result.inputs);
  result.conclusion = 'Logical-side unchecked random ID generation overwrites both logical and view maps. All configuration candidates still run exparser; the live route-selection event lacks the enabling window field. No SDK deployment fix, formal performance result or complete matrix has passed.';
  result.state = 'complete'; await writeFile(path.join(run.results, 'audit.json'), JSON.stringify(result, null, 2) + '\n');
  completeRun(run); console.log(JSON.stringify({ directory: run.results, state: result.state, candidates: result.candidates.length, collision: result.logicalOrigin.replay }));
} catch (error) {
  result.state = 'failed'; result.error = error.stack;
  await writeFile(path.join(run.results, 'audit.json'), JSON.stringify(result, null, 2) + '\n'); failRun(run, error); throw error;
}
