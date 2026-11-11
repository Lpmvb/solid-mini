import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { runPaths, reserveRun, hashFiles, verifyHashes, completeRun, failRun } from './shared/evidence.mjs';

import { createInspectorAttributeReplay } from './shared/inspector-attribute-replay.mjs';

const root = process.cwd();
const source = process.argv[2] && path.relative(root, path.resolve(process.argv[2]));
const businessSource = process.argv[3] && path.relative(root, path.resolve(process.argv[3]));
assert(source && businessSource, 'Pass probe.json and its completed business audit.json');
const run = runPaths(root, 'inspector-attribute-audit'); await reserveRun(run);
const result = { state: 'running', source, businessSource, replay: [],
  limits: 'Independent replay of archived CDP node attribute seeds and all attempted attribute messages. Proves equal attribute maps after each suppressed message and each business step, message/counter reconciliation, input seals and restoration. Business/render/patch checks are required separately. This is not a live inspector frontend test, proof of every mutation-event consumer semantic, a deployed SDK fix, a balanced performance trial or device validation.' };
const json = async file => JSON.parse(await readFile(file));
try {
  result.inputs = await hashFiles(root, [source, businessSource, 'benchmarks/audit-inspector-attributes.mjs', 'benchmarks/shared/evidence.mjs', 'benchmarks/shared/inspector-attribute-replay.mjs']);
  await cp('benchmarks/audit-inspector-attributes.mjs', path.join(run.results, 'auditor.mjs'), { errorOnExist: true });
  await cp('benchmarks/shared/inspector-attribute-replay.mjs', path.join(run.results, 'replay.mjs'), { errorOnExist: true });
  const evidence = await json(source), business = await json(businessSource), directory = path.dirname(source);
  assert.equal(evidence.state, 'complete'); assert.equal(evidence.profileAttributes, true);
  assert.equal(business.state, 'complete'); assert.equal(business.source, source); assert.equal(business.replay.length, 42);
  assert.equal((await json(path.join(directory, 'run.json'))).state, 'complete');
  await verifyHashes(path.join(directory, 'sources'), evidence.inputs);
  await verifyHashes(directory, evidence.artifacts); await verifyHashes(directory, evidence.jobArtifacts);
  assert.equal(evidence.restored.attributeProbe.restored, true);
  assert.equal(evidence.restored.attributeProbe.filterUnchanged, evidence.filterAttributes);
  assert.deepEqual(evidence.pidsBefore, evidence.pidsAfter); assert.deepEqual(evidence.exceptions, []);
  const version = evidence.attributeCacheVersion ?? 1;
  const reconstruction = createInspectorAttributeReplay({ version, filter: evidence.filterAttributes });
  const { full } = reconstruction, replay = reconstruction.replay;
  replay(evidence.initialAttributeEvents);
  assert(reconstruction.state().seeds > 0, 'Seed payloads must be archived, rather than trusting recorded previous values');
  if (evidence.exerciseCacheLifecycle) {
    assert.equal(version, 2);
    assert.deepEqual(evidence.cacheLifecycle.map(value => value.operation),
      ['sdk-reset', 'document-updated', 'composed', 'original-mode', 'concurrent-documents']);
    for (const value of evidence.cacheLifecycle) {
      assert.equal(value.started.requested.pendingDocuments, value.operation === 'concurrent-documents' ? 2 : 1);
      if (value.operation !== 'concurrent-documents') assert.equal(value.started.invalidated.knownUpperBound, 0);
      assert.equal(value.after.attributeProbe.cache.pendingDocuments, 0);
      assert.equal(value.after.attributeProbe.owned, true); assert.equal(value.after.attributeProbe.failures, 0);
      assert.equal(value.after.mode, value.operation === 'composed' ? 'composed' : evidence.fresh.mode);
      for (const key of ['observation', 'dom', 'exparser', 'shared', 'owned']) assert.equal(value.after[key], evidence.before[key]);
      assert.equal(value.afterFence.callbacks, 2); assert.equal(value.afterFence.prime.state, 'complete');
    }
    assert(reconstruction.state().skipped >= 1);
    result.cacheLifecycleChecks = evidence.cacheLifecycle.length;
  }
  result.pageLifecycleReplay = [];
  const steps = (evidence.pageLifecycle?.steps ?? []).map((raw, index) =>
    ({ raw, check: { n: 100, id: 'page-' + index + '-' + raw.kind }, lifecycle: true }));
  for (const check of evidence.checks) steps.push({ check, raw: await json(path.join(directory, check.file)), lifecycle: false });
  for (const { check, raw, lifecycle } of steps) {
    const { counts, byName, forwarded } = replay(raw.attributeEvents);
    const before = raw.before.attributeProbe, after = raw.after.attributeProbe;
    for (const current of [before, after]) {
      assert.equal(current.owned, true); assert.equal(current.failures, 0);
      assert.equal(current.filterUnchanged, evidence.filterAttributes);
      if (version === 2) {
        assert.equal(current.cache.owned, true); assert.equal(current.cache.active, true);
        assert.equal(current.cache.pendingDocuments, 0);
        assert(Number.isSafeInteger(current.cache.knownUpperBound) && current.cache.knownUpperBound >= 0);
      }
    }
    for (const key of Object.keys(counts)) assert.equal(after.emissions[key] - before.emissions[key], counts[key]);
    for (const [name, values] of Object.entries(byName)) for (const key of Object.keys(values))
      assert.equal(after.emissions.byName[name][key] - (before.emissions.byName[name]?.[key] ?? 0), values[key]);
    for (const type of ['attributeModified', 'attributeRemoved'])
      assert.equal((raw.after.counts.messages[type] ?? 0) - (raw.before.counts.messages[type] ?? 0), forwarded[type] ?? 0);
    const callbackAttempts = after.callbacks.calls - before.callbacks.calls;
    assert(callbackAttempts >= counts.attributes, 'SDK sent-node gates may omit emissions, never invent extra callbacks');
    if (version === 2) {
      const current = reconstruction.state();
      for (const key of ['generation', 'resets', 'forgotten']) assert.equal(after.cache[key], current[key]);
    }
    const canonical = [...full].sort((a, b) => a[0] - b[0]).map(([id, attrs]) =>
      [id, [...attrs].sort((a, b) => a[0].localeCompare(b[0]))]);
    (lifecycle ? result.pageLifecycleReplay : result.replay).push({ n: check.n, id: check.id,
      callbackMs: raw.trace?.callbackMs ?? null, synchronousMs: raw.trace?.synchronousMs ?? null,
      callbackAttempts, cache: version === 2 ? after.cache : undefined,
      attributeCallbackMs: after.callbacks.ms - before.callbacks.ms,
      synchronousDispatchMs: after.emissions.ms - before.emissions.ms, ...counts, byName,
      equalAttributeStateSha256: createHash('sha256').update(JSON.stringify(canonical)).digest('hex') });
  }
  assert.equal(result.replay.length, 42);
  assert.equal(result.pageLifecycleReplay.length, evidence.exercisePageLifecycle ? 4 : 0);
  result.totals = reconstruction.state();
  assert.equal(result.totals.omitted, evidence.restored.attributeProbe.emissions.filtered);
  assert.equal(result.totals.attempts, evidence.restored.attributeProbe.emissions.attributes);
  if (version === 2) {
    assert.equal(evidence.restored.attributeProbe.cache.restored, true);
    assert.equal(evidence.restored.attributeProbe.cache.knownUpperBound, 0);
    assert.equal(evidence.restored.attributeProbe.cache.pendingDocuments, 0);
  }
  result.attributeCacheVersion = version;
  await verifyHashes(root, result.inputs);
  result.artifacts = await hashFiles(run.results, ['auditor.mjs', 'replay.mjs']); result.state = 'complete'; completeRun(run);
} catch (error) {
  result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1;
} finally {
  await writeFile(path.join(run.results, 'audit.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ directory: run.results, state: result.state, checks: result.replay.length, totals: result.totals, error: result.error }));
}
