import assert from 'node:assert/strict';
import { cp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { summarizeCpuProfile } from './cpu-profile-summary.mjs';
import { runPaths, reserveRun, hashFiles, verifyHashes, completeRun, failRun } from './shared/evidence.mjs';

const root = process.cwd();
const sources = process.argv.slice(2).map(file => path.relative(root, path.resolve(file)));
assert.equal(sources.length, 2, 'Pass probe.json and its completed business audit.json');
const [source, businessSource] = sources, run = runPaths(root, 'inspector-install-analysis'); await reserveRun(run);
const result = { state: 'running', source, businessSource, profiles: [],
  limits: 'Independently validated weighted CPU samples for the app/view/UI call trees, associated with independently replayed business jobs. Sampling windows include setup/transport and differ across targets; inclusive call sites overlap and must not be summed. These are statistical samples, not exact durations, stable performance, a deployed fix or device evidence.' };
const json = async file => JSON.parse(await readFile(file));
try {
  result.inputs = await hashFiles(root, [...sources, 'benchmarks/analyze-inspector-install.mjs', 'benchmarks/cpu-profile-summary.mjs', 'benchmarks/shared/evidence.mjs']);
  await cp('benchmarks/analyze-inspector-install.mjs', path.join(run.results, 'analyzer.mjs'), { errorOnExist: true });
  await cp('benchmarks/cpu-profile-summary.mjs', path.join(run.results, 'summary.mjs'), { errorOnExist: true });
  const evidence = await json(source), business = await json(businessSource), directory = path.dirname(source);
  assert.equal(evidence.state, 'complete'); assert.equal(evidence.profileInstall, true);
  assert.equal(evidence.verifyMessages, false); assert.equal(evidence.restored.restored, true);
  assert.equal(business.state, 'complete'); assert.equal(business.source, source); assert.equal(business.replay.length, 42);
  await verifyHashes(root, business.inputs); await verifyHashes(path.dirname(businessSource), business.artifacts);
  await verifyHashes(path.join(directory, 'sources'), evidence.inputs);
  await verifyHashes(directory, evidence.artifacts); await verifyHashes(directory, evidence.jobArtifacts);
  await verifyHashes(directory, evidence.profileArtifacts);
  assert.deepEqual(evidence.pidsBefore, evidence.pidsAfter); assert.deepEqual(evidence.exceptions, []);
  assert.equal(evidence.profiles.length, 2); assert.equal(Object.keys(evidence.profileArtifacts).length, 6);
  const used = new Set();
  for (const [index, record] of evidence.profiles.entries()) {
    const marker = { n: 5000, id: ['install', 'show'][index] };
    assert.deepEqual(record.check, marker); assert.equal(record.state, 'complete'); assert.equal(record.interrupted, false);
    assert.deepEqual(record.engine, evidence.engine); assert.deepEqual(record.pidsBefore, evidence.pidsBefore);
    assert.deepEqual(record.pidsAfter, evidence.pidsAfter); assert.equal(record.targets.length, 3);
    const check = evidence.checks.find(check => check.n === marker.n && check.id === marker.id);
    assert(check); const raw = await json(path.join(directory, check.file));
    const job = evidence.jobs.find(job => job.method === 'windowMeasure' && job.check.n === marker.n && job.check.id === marker.id);
    assert(job); assert.deepEqual((await json(path.join(directory, job.file))).value, raw.trace);
    const keys = new Set();
    for (const target of record.targets) {
      assert(['app', 'view', 'ui'].includes(target.key) && !keys.has(target.key)); keys.add(target.key);
      assert.equal(target.id, evidence.engine[target.key].id); assert.equal(target.state, 'complete'); assert(!target.error);
      assert.equal(path.basename(target.file), target.file); assert(evidence.profileArtifacts[target.file] && !used.has(target.file)); used.add(target.file);
      const dates = [target.startRequestedAt, target.startedAt, record.operationStartedAt, record.operationFinishedAt,
        target.stopRequestedAt, target.stoppedAt].map(value => Date.parse(value));
      assert(dates.every(Number.isFinite)); assert(dates.every((value, i) => i === 0 || value >= dates[i - 1]));
      result.profiles.push({ ...marker, target: target.key, targetId: target.id, pid: record.pidsBefore[target.key],
        file: target.file, sha256: evidence.profileArtifacts[target.file], jobId: job.status.id,
        callbackMs: raw.trace.callbackMs, synchronousMs: raw.trace.synchronousMs,
        ...summarizeCpuProfile(await json(path.join(directory, target.file))) });
    }
  }
  assert.deepEqual([...used].sort(), Object.keys(evidence.profileArtifacts).sort());
  result.arm = evidence.arm; result.buildId = evidence.project.buildId;
  result.candidate = evidence.candidate; result.filterAttributes = evidence.filterAttributes;
  await verifyHashes(root, result.inputs); result.artifacts = await hashFiles(run.results, ['analyzer.mjs', 'summary.mjs']);
  result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
finally {
  await writeFile(path.join(run.results, 'analysis.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ directory: run.results, state: result.state, profiles: result.profiles.length, error: result.error }));
}
