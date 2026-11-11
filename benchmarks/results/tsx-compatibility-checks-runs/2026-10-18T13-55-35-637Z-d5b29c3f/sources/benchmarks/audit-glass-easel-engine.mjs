import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile, open } from 'node:fs/promises';
import path from 'node:path';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), source = process.argv[2], runtimeDirectory = process.argv[3];
assert(source && runtimeDirectory, 'Pass the native identity probe and captured runtime source directory');
const run = runPaths(root, 'glass-easel-engine-audit'); await reserveRun(run);
const result = { state: 'running', source, checks: 0,
  scope: 'Offline audit of sealed application differences, actual dual-end engine/allocator, all native identity/DOM witnesses, and actual route stack sources against installed ASAR members. No live application or historical result changes; not a performance conclusion.' };
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
try {
  const proof = JSON.parse(await readFile(source));
  assert.equal(proof.state, 'complete'); assert.equal(proof.checks.length, 42);
  await verifyHashes(root, proof.inputs);
  const original = JSON.parse(await readFile(proof.source));
  assert.equal(original.state, 'failed'); assert.equal(original.checks.length, 0);
  assert.match(original.error, /Read the actual active backend allocator/);
  const originalDirectory = path.dirname(proof.source);
  await verifyHashes(path.join(originalDirectory, 'original-build-sources'), original.project.buildInputs);
  await verifyHashes(original.project.project, original.project.projectHashes);
  for (const e of [proof.engineBefore, proof.engineAfter]) {
    assert.equal(e.logical.framework, 'glass-easel'); assert.equal(e.nativeView.framework, 'glass-easel');
    assert.equal(e.logical.allocatorLocation, 'renderBackend'); assert.equal(e.logical.legacyAllocator, null);
    assert.match(e.logical.generator.gen, /e\+=1/); assert.match(e.logical.generator.release, /t.push\(e\)/);
    assert.doesNotMatch(e.logical.generator.gen, /random/);
  }
  let hosts = 0;
  for (const check of proof.checks) {
    await verifyHashes(path.dirname(source), check.hashes);
    const { identity, snapshot } = JSON.parse(await readFile(path.join(path.dirname(source), check.file)));
    const logical = new Map();
    assert.equal(identity.logical.length, snapshot.rows.length);
    assert.equal(identity.view.length, snapshot.rows.length);
    for (const row of identity.logical) {
      assert(row.reverseMatches && Number.isInteger(row.nativeId) && row.nativeId > 0);
      assert.equal(row.backendId, row.nativeId); assert(!logical.has(row.nativeId));
      logical.set(row.nativeId, row.expectedId);
    }
    assert.equal(new Set(identity.view.map(row => row.nativeId)).size, identity.view.length);
    identity.view.forEach((row, i) => {
      assert(row.reverseMatches); assert.equal(logical.get(row.nativeId), snapshot.rows[i].dataset.id);
      assert.deepEqual(row.dataset, snapshot.rows[i].dataset);
      assert(row.width > 0 && Math.abs(row.height - 32) < .1);
    });
    hosts += identity.view.length; result.checks++;
  }
  result.identity = { checks: result.checks, totalHosts: hosts };
  const previousFile = 'benchmarks/results/component-engine-runs/2026-10-15T06-46-14-581Z-f63a650d/probe.json';
  const previous = JSON.parse(await readFile(previousFile));
  const previousDirectory = path.dirname(previousFile);
  await verifyHashes(root, previous.project.bundleHashes);
  await verifyHashes(root, original.project.bundleHashes);
  const changed = [];
  assert.deepEqual(Object.keys(original.project.projectHashes), Object.keys(previous.project.projectHashes));
  for (const [file, hash] of Object.entries(original.project.projectHashes)) {
    if (previous.project.projectHashes[file] === hash) continue;
    changed.push(file);
    const before = await readFile(path.join(previousDirectory, 'artifacts', file), 'utf8');
    const after = await readFile(path.join(originalDirectory, 'artifacts', file), 'utf8');
    if (file === 'miniprogram/app.js') {
      assert.equal(after.replaceAll(original.project.buildId, 'BUILD_ID'), before.replaceAll(previous.project.buildId, 'BUILD_ID'));
    } else {
      assert.match(file, /^miniprogram\/pages\/[^/]+\/index\.json$/);
      assert.deepEqual(JSON.parse(after), { ...JSON.parse(before), glassEaselWebview: true });
    }
  }
  assert(changed.length > 1); result.configurationChanges = changed;
  const routeFile = 'benchmarks/results/wechat-route-input-runs/2026-10-15T11-14-42-738Z-0e144dbd/capture.json';
  const route = JSON.parse(await readFile(routeFile)); assert.equal(route.state, 'complete');
  assert.equal(route.observation.errors.length, 0); assert.equal(route.observation.pauses.length, 2);
  for (const pause of route.observation.pauses) {
    const value = pause.value.result.value;
    assert(value.hasPage); assert.deepEqual(value.windowKeys, ['usingComponents']);
    assert.equal(value.openType, 'reLaunch');
  }
  assert.equal(route.observation.pauses[0].stack[1].functionName, 'triggerAppRoute');
  assert.equal(route.cleanup.breakpoints, 2); assert.equal(route.cleanup.objects, 1); assert(route.cleanup.subscriptions);
  const asar = await open('/Applications/wechatwebdevtools.app/Contents/Resources/app.asar', 'r');
  try {
    const prefix = Buffer.alloc(16); await asar.read(prefix, 0, 16, 0);
    const bytes = Buffer.alloc(prefix.readUInt32LE(12)); await asar.read(bytes, 0, bytes.length, 16);
    const header = JSON.parse(bytes.toString()); const base = 8 + prefix.readUInt32LE(4);
    result.routeSources = [];
    for (const [scriptId, member, needle] of [
      ['1502', 'js/0bef819d396f49a48c3e44596e3b3e51.js', 'page:a.page[E+".html"]'],
      ['1547', 'js/1937e0edf781751b1fccd64dae7e6984.js', 'async triggerOnEvent(e)'],
    ]) {
      const entry = member.split('/').reduce((node, part) => node.files[part], header);
      const packed = Buffer.alloc(entry.size); await asar.read(packed, 0, packed.length, base + Number(entry.offset));
      const runtime = await readFile(path.join(runtimeDirectory, scriptId + '.js'));
      const frame = route.frames.find(frame => frame.targetId === route.before.ui.id && frame.scriptId === scriptId);
      assert.equal(sha(runtime), frame.sha256); assert.equal(runtime.length, frame.bytes);
      const offset = runtime.indexOf(packed); assert(offset >= 0, 'Actual runtime contains exact installed member');
      assert(packed.toString().includes(needle));
      result.routeSources.push({ scriptId, member, packedSha256: sha(packed), runtimeSha256: sha(runtime),
        packedBytes: packed.length, runtimeBytes: runtime.length,
        wrapperPrefix: runtime.subarray(0, offset).toString(), wrapperSuffix: runtime.subarray(offset + packed.length).toString() });
    }
  } finally { await asar.close(); }
  result.inputs = await hashFiles(root, [source, proof.source, previousFile, routeFile, 'benchmarks/audit-glass-easel-engine.mjs']);
  result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); throw error; }
finally {
  await writeFile(path.join(run.results, 'audit.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ directory: run.results, state: result.state, checks: result.checks }));
}
