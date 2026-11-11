import assert from 'node:assert/strict';
import { cp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { runPaths, reserveRun, hashFiles, verifyHashes, completeRun, failRun } from './shared/evidence.mjs';

const root = process.cwd(), sources = process.argv.slice(2).map(file => path.relative(root, path.resolve(file)));
assert.equal(sources.length, 2, 'Pass the completed unfiltered and filtered attribute audit.json files');
const run = runPaths(root, 'inspector-attribute-comparison'); await reserveRun(run);
const result = { state: 'running', sources, pairs: [],
  limits: 'Sequential one-sample-per-step diagnostic in the same audited live project. Both arms use identical profiling/child-list code, build, flags and PIDs, but retain execution history and uncontrolled host load. This is not a balanced benchmark, stable default-SDK benefit, full frontend event-consumer equivalence or device validation.' };
const json = async file => JSON.parse(await readFile(file));
try {
  result.inputs = await hashFiles(root, [...sources, 'benchmarks/compare-inspector-attributes.mjs', 'benchmarks/shared/evidence.mjs']);
  await cp('benchmarks/compare-inspector-attributes.mjs', path.join(run.results, 'comparator.mjs'), { errorOnExist: true });
  const records = [];
  for (const source of sources) {
    const audit = await json(source), evidence = await json(audit.source), directory = path.dirname(audit.source);
    assert.equal(audit.state, 'complete'); assert.equal(audit.replay.length, 42);
    await verifyHashes(root, { [audit.source]: audit.inputs[audit.source], [audit.businessSource]: audit.inputs[audit.businessSource] });
    await verifyHashes(path.dirname(source), audit.artifacts);
    const business = await json(audit.businessSource);
    assert.equal(business.state, 'complete'); assert.equal(business.source, audit.source);
    assert.equal(evidence.state, 'complete'); assert.equal(evidence.restored.restored, true);
    await verifyHashes(path.join(directory, 'sources'), evidence.inputs);
    await verifyHashes(directory, evidence.artifacts); await verifyHashes(directory, evidence.jobArtifacts);
    records.push({ audit, evidence, directory });
  }
  const [control, filtered] = records;
  assert.equal(control.evidence.arm ?? 'flat-local', filtered.evidence.arm ?? 'flat-local');
  assert.equal(control.evidence.attributeCacheVersion ?? 1, filtered.evidence.attributeCacheVersion ?? 1);
  assert.equal(!!control.evidence.exerciseCacheLifecycle, !!filtered.evidence.exerciseCacheLifecycle);
  assert.equal(!!control.evidence.exercisePageLifecycle, !!filtered.evidence.exercisePageLifecycle);
  assert.equal(!!control.evidence.profilePseudoReplies, !!filtered.evidence.profilePseudoReplies);
  assert.equal(!!control.evidence.batchPseudoReplies, !!filtered.evidence.batchPseudoReplies);
  assert.equal(!!control.evidence.profilePseudoQueries, !!filtered.evidence.profilePseudoQueries);
  assert.equal(!!control.evidence.profileNativeStyles, !!filtered.evidence.profileNativeStyles);
  assert.equal(!!control.evidence.profileRenderAcks, !!filtered.evidence.profileRenderAcks);
  assert.equal(!!control.evidence.batchRenderAcks, !!filtered.evidence.batchRenderAcks);
  assert.equal(!!control.evidence.profileRenderRequests, !!filtered.evidence.profileRenderRequests);
  assert.equal(!!control.evidence.profileMessageQueue, !!filtered.evidence.profileMessageQueue);
  assert.equal(!!control.evidence.profileViewBackend, !!filtered.evidence.profileViewBackend);
  assert.equal(control.evidence.filterAttributes, false); assert.equal(filtered.evidence.filterAttributes, true);
  for (const record of records) {
    assert.equal(!!record.evidence.profileInstall, false, 'CPU sampled runs cannot estimate attribute-filter performance');
    assert.equal(record.evidence.candidate, true); assert.equal(record.evidence.profileAttributes, true);
    assert.deepEqual(record.evidence.pidsBefore, record.evidence.pidsAfter);
    assert.equal(record.evidence.restored.attributeProbe.restored, true);
  }
  for (const key of ['buildId', 'project', 'buildInputs', 'projectHashes'])
    assert.deepEqual(control.evidence.project[key], filtered.evidence.project[key]);
  assert.deepEqual(control.evidence.pidsBefore, filtered.evidence.pidsBefore);
  assert.deepEqual(control.evidence.fresh, filtered.evidence.fresh);
  for (const key of ['app', 'view', 'ui']) assert.equal(control.evidence.engine[key].id, filtered.evidence.engine[key].id);
  for (const key of ['benchmarks/probe-wechat-inspector-child-list.mjs', 'benchmarks/inspector-attribute-probe.mjs',
    'benchmarks/experimental/inspector-child-list.mjs', 'benchmarks/inspector-attribute-cache.mjs',
    'benchmarks/inspector-pseudo-replies.mjs']) assert.equal(control.evidence.inputs[key], filtered.evidence.inputs[key]);
  for (let i = 0; i < 42; i++) {
    const a = control.audit.replay[i], b = filtered.audit.replay[i];
    for (const key of ['n', 'id', 'attributes', 'unchanged', 'changed', 'unknown', 'byName']) assert.deepEqual(a[key], b[key]);
    assert.equal(a.filtered, 0); assert.equal(b.filtered, b.unchanged);
    const raw = await Promise.all(records.map(record => json(path.join(record.directory, record.evidence.checks[i].file))));
    const counts = raw.map(value => Object.fromEntries(Object.keys(value.after.counts.messages).map(name =>
      [name, (value.after.counts.messages[name] ?? 0) - (value.before.counts.messages[name] ?? 0)])));
    for (const name of new Set([...Object.keys(counts[0]), ...Object.keys(counts[1])])) {
      if (['attributeModified', 'attributeRemoved'].includes(name)) continue;
      assert.equal(counts[0][name] ?? 0, counts[1][name] ?? 0);
    }
    result.pairs.push({ n: a.n, id: a.id, controlCallbackMs: a.callbackMs, filteredCallbackMs: b.callbackMs,
      controlSynchronousMs: a.synchronousMs, filteredSynchronousMs: b.synchronousMs,
      controlDispatchMs: a.synchronousDispatchMs, filteredDispatchMs: b.synchronousDispatchMs,
      attributes: a.attributes, unchanged: a.unchanged, changed: a.changed, unknown: a.unknown });
  }
  result.totals = { control: control.audit.totals, filtered: filtered.audit.totals };
  await verifyHashes(root, result.inputs);
  result.artifacts = await hashFiles(run.results, ['comparator.mjs']); result.state = 'complete'; completeRun(run);
} catch (error) {
  result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1;
} finally {
  await writeFile(path.join(run.results, 'comparison.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ directory: run.results, state: result.state, pairs: result.pairs.length, error: result.error }));
}
