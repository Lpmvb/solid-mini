import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { componentArms, componentFixture, componentSteps, checkComponentSample } from './shared/wechat-component.mjs';
import { jobArchiveFormat, verifyJobArchives } from './shared/wechat-job-archives.mjs';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), source = process.argv[2], exitSource = process.argv[3]; assert(source);
const run = runPaths(root, 'glass-easel-observation-audit'); await reserveRun(run);
const result = { state: 'running', source, samples: [], pairs: [],
  scope: 'Offline independent verification of sealed control coverage and available raw installs (model, patch replay, actual WXML and both native ID maps). An optional independent exit capture permits auditing the exact incomplete failed prefix without promoting it to a complete experiment. Other steps retain their recorded online checker summaries. Paired patches and call/byte counts must match. No added CPU profiler; the preceding interval-setting error showed an existing profiler whose ownership/state is outside this control. Timings are diagnostic, not a normal benchmark. No historical-fix or device claim.' };
try {
  const control = JSON.parse(await readFile(source)), directory = path.dirname(source);
  const partial = !!exitSource;
  assert.equal(control.state, partial ? 'failed' : 'complete'); assert.equal(control.samples.length, partial ? 3 : 16);
  assert.equal(control.checks.length, partial ? 79 : 432); assert.equal(control.engines.length, partial ? 3 : 16);
  assert.equal(control.cleanup.length, partial ? 2 : 16); assert.deepEqual(control.exceptions, []);
  // Historical measurements bind their archived scripts, not later helpers.
  const archivedInputs = {}, liveInputs = {};
  for (const [file, hash] of Object.entries(control.inputs)) {
    if (file.endsWith('.mjs')) archivedInputs[path.join('sources', file)] = hash;
    else liveInputs[file] = hash;
  }
  await verifyHashes(directory, archivedInputs); await verifyHashes(root, liveInputs);
  const currentInputs = await hashFiles(root, Object.keys(control.inputs));
  result.currentSourceDrift = Object.keys(control.inputs).filter(file => currentInputs[file] !== control.inputs[file]);
  const historicalOnly = new Set(['benchmarks/wechat-long-call.mjs', 'benchmarks/probe-glass-easel-observation-control.mjs']);
  for (const file of result.currentSourceDrift) assert(historicalOnly.has(file), `Unreviewed checker/input drift: ${file}`);
  result.verifiedArchivedInputs = archivedInputs;
  if (partial) {
    const exit = JSON.parse(await readFile(exitSource)); assert.equal(exit.state, 'complete'); assert.equal(exit.source, source);
    await verifyHashes(root, exit.inputs); await verifyHashes(root, exit.archivedControl);
    assert.equal(exit.after.views.find(v => v.id === control.engines[0].engine.app.id).pid, 0);
    result.exitSource = exitSource;
  } else await verifyHashes(directory, control.artifacts);
  const format = jobArchiveFormat(control, new Set(['2a7b256f028f2eba746c51411680427dfd425ae0d7c93e23cf50ecca499cd2ac']));
  if (format === 'version-2') {
    assert(!partial, 'New-format partial jobs require their own unfinished-job audit');
    assert.equal(control.jobs.length, control.checks.reduce((count, check) => count + (check.arm === 'flat-local' ? 2 : 3), 0));
    result.jobArchiveVerification = await verifyJobArchives(directory, control.jobs, control.jobArtifacts);
  } else result.jobArchiveVerification = 'Historical format: no per-job archives to verify';
  result.measurementState = control.state; result.completeExperiment = !partial;
  const names = ['flat-local', 'native-value-component', 'vue-split-component', 'public-component'];
  const conditions = [];
  for (let round = 0; round < 2; round++) for (let index = 0; index < names.length; index++) {
    for (const on of round === 0 ? [true, false] : [false, true]) conditions.push(`${round}/${names[(index + round) % names.length]}/${on}`);
  }
  const expected = new Set(conditions.slice(0, partial ? 3 : 16));
  const actual = new Set(), stepKeys = new Set();
  for (const check of control.checks) {
    const key = `${check.round}/${check.arm}/${check.enabled}/${check.n}/${check.id}`;
    assert(!stepKeys.has(key)); stepKeys.add(key);
    const s = check.observation; assert.equal(s.observation, check.enabled);
    assert.equal(s.dom, true); assert.equal(s.shared, true); assert.equal(s.observers, check.enabled ? s.roots : 0);
  }
  const expectedOrder = conditions.flatMap(key => [100, 1000, 5000].flatMap(n =>
    ['install', ...componentSteps(n).map(s => s.id)].map(id => `${key}/${n}/${id}`))).slice(0, partial ? 79 : 432);
  assert.deepEqual([...stepKeys], expectedOrder);
  const engineKeys = new Set();
  for (const { round, arm, enabled, engine } of control.engines) {
    const key = `${round}/${arm}/${enabled}`; assert(expected.has(key)); assert(!engineKeys.has(key)); engineKeys.add(key);
    assert.equal(engine.logical.framework, 'glass-easel'); assert.equal(engine.nativeView.framework, 'glass-easel');
    assert.equal(engine.logical.route, `pages/${arm}/index`); assert.equal(engine.contextSubscriptionDisposed, true);
  }
  assert.deepEqual(engineKeys, expected);
  for (const sample of control.samples) {
    const key = `${sample.round}/${sample.arm}/${sample.enabled}`;
    assert(expected.has(key)); assert(!actual.has(key)); actual.add(key);
    assert.equal(sample.n, 5000); assert.equal(sample.id, 'install');
    const raw = JSON.parse(await readFile(path.join(directory, sample.file)));
    assert.deepEqual(raw.trace, sample.trace); assert.deepEqual(raw.prime, sample.prime); assert.deepEqual(raw.after, sample.after);
    assert.equal(raw.prime.state, 'complete'); assert.equal(raw.prime.render, 'complete');
    assert.equal(raw.prime.observation, sample.enabled); assert(raw.prime.sent > 1000 && raw.prime.children > 1000);
    const arm = componentArms.find(a => a.name === sample.arm), rows = componentFixture(5000);
    checkComponentSample(raw.snapshot, raw.trace, arm, { rows, start: 0, visible: true }, {}, 'install', raw.model);
    if (arm.component) {
      assert.equal(raw.identity.hosts, 5000); assert.equal(raw.identity.uniqueNativeIds, 5000);
      const logical = raw.identity.logical, view = raw.identity.view, ids = new Map();
      assert.equal(logical.length, 5000); assert.equal(view.length, 5000);
      for (const row of logical) {
        assert(Number.isInteger(row.nativeId) && row.nativeId > 0); assert(!ids.has(row.nativeId));
        assert.equal(row.backendId, row.nativeId); assert.equal(row.reverseMatches, true);
        ids.set(row.nativeId, row.expectedId);
      }
      assert.equal(new Set(view.map(r => r.nativeId)).size, 5000);
      view.forEach((row, i) => {
        assert.equal(row.reverseMatches, true); assert.equal(ids.get(row.nativeId), rows[i].id);
        assert.deepEqual(row.dataset, rows[i]); assert(row.width > 0 && Math.abs(row.height - 32) < .1);
      });
    } else assert.equal(raw.identity, null);
    const ticks = [raw.started, ...raw.heartbeat, raw.ended]; assert(ticks.every(Number.isFinite));
    result.samples.push({ round: sample.round, arm: sample.arm, enabled: sample.enabled,
      callbackMs: raw.trace.callbackMs, componentCallbackMs: raw.trace.componentCallbackMs,
      nativeReturnMs: raw.trace.submissions[0].returnMs,
      maxHeartbeatGapMs: Math.max(...ticks.slice(1).map((n, i) => n - ticks[i])),
      prime: raw.prime, file: sample.file });
  }
  assert.deepEqual(actual, expected);
  const cleanupKeys = new Set();
  for (const cleanup of control.cleanup) {
    const key = `${cleanup.round}/${cleanup.arm}/${cleanup.enabled}`;
    assert(expected.has(key)); assert(!cleanupKeys.has(key)); cleanupKeys.add(key);
    assert.equal(cleanup.restored, true);
    for (const key of ['observation', 'dom', 'exparser', 'shared', 'mode']) assert.equal(cleanup.after[key], cleanup.before[key]);
    assert.equal(cleanup.after.observers, cleanup.before.observation ? cleanup.after.roots : 0);
  }
  assert.deepEqual(cleanupKeys, new Set(conditions.slice(0, partial ? 2 : 16)));
  result.unpaired = [];
  for (const arm of names) for (const round of [0, 1]) {
    const pair = control.samples.filter(s => s.arm === arm && s.round === round);
    if (partial && pair.length < 2) {
      if (pair.length) result.unpaired.push({ arm, round, available: pair.map(s => s.enabled) });
      continue;
    }
    assert.equal(pair.length, 2);
    const raw = await Promise.all(pair.map(s => readFile(path.join(directory, s.file)).then(JSON.parse)));
    for (const key of ['clock', 'calls', 'bytes', 'peak', 'patches', 'componentCalls', 'componentPeak', 'componentInstances']) {
      assert.deepEqual(raw[0].trace[key], raw[1].trace[key], `Paired input ${arm}/${round}/${key}`);
    }
    assert.deepEqual(raw[0].snapshot.model, raw[1].snapshot.model);
    result.pairs.push({ arm, round, matchingBusinessPatches: true,
      samples: result.samples.filter(s => s.arm === arm && s.round === round).map(({ top, prime, ...s }) => s) });
  }
  result.inputs = await hashFiles(root, [source, ...(exitSource ? [exitSource] : []), control.observerSource, 'benchmarks/audit-glass-easel-observation-control.mjs',
    'benchmarks/shared/wechat-component.mjs', 'benchmarks/shared/wechat-column-layout.mjs', 'benchmarks/shared/wechat-job-archives.mjs']);
  await writeFile(path.join(run.results, 'audit-source.mjs'), await readFile(new URL(import.meta.url)), { flag: 'wx' });
  await writeFile(path.join(run.results, 'archive-verifier.mjs'), await readFile('benchmarks/shared/wechat-job-archives.mjs'), { flag: 'wx' });
  result.artifacts = await hashFiles(run.results, ['audit-source.mjs', 'archive-verifier.mjs']);
  result.rawArtifacts = await hashFiles(directory, control.samples.map(s => s.file));
  result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); throw error; }
finally {
  await writeFile(path.join(run.results, 'audit.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ directory: run.results, state: result.state, samples: result.samples.length, pairs: result.pairs, error: result.error }));
}
