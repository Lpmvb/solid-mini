import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { bounded } from './wechat-appservice.mjs';
import { callLongRunning } from './wechat-long-call.mjs';
import { installNativeIdentityScan } from './shared/native-identity-scan.mjs';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd();
const source = 'benchmarks/results/wechat-column-component-runs/2026-10-14T13-30-56-322Z-aa5a1a65/results.json';
const original = JSON.parse(await readFile(source));
const run = runPaths(root, 'native-identity-cleanup');
await reserveRun(run);
const result = { state: 'running', source,
  scope: 'Existing sealed build and live page. Controlled withheld resolution after a real native callback validates diagnostic cancellation; a separate full native scan validates normal operation. The historical query and pre-existing Query.in wrapper are preserved, not repaired.' };
const save = () => writeFile(path.join(run.results, 'verification.json'), JSON.stringify(result, null, 2) + '\n');
let mini, pendingOutcome;
try {
  result.inputs = await hashFiles(root, ['benchmarks/verify-native-identity-cleanup.mjs',
    'benchmarks/shared/native-identity-scan.mjs', 'benchmarks/wechat-appservice.mjs',
    'benchmarks/wechat-long-call.mjs']);
  result.original = await hashFiles(root, [source]);
  await verifyHashes(original.projectEvidence.project, original.projectEvidence.projectHashes);
  mini = await bounded(automator.connect({ wsEndpoint: 'ws://127.0.0.1:9515' }), 'Connect retained page');
  assert.equal(await mini.evaluate(() => getApp().__benchmarkBuild), original.projectEvidence.buildId);
  result.before = await mini.evaluate(() => {
    const page = getCurrentPages().slice(-1)[0];
    return { build: getApp().__benchmarkBuild, route: page.route, stats: page.__componentStats(),
      queryIn: String(Object.getOwnPropertyDescriptor(Object.getPrototypeOf(page.createSelectorQuery()), 'in').value),
      jobs: Object.entries(getApp().__benchmarkLongCalls ?? {}).map(([id, job]) => ({ id, state: job.state })) };
  });
  assert.equal(result.before.route, 'pages/native-value-component/index');
  assert.equal(result.before.stats.instances, 5000);
  await save();
  await mini.evaluate(() => {
    const page = getCurrentPages().slice(-1)[0];
    if (page.__identityCleanupVerification) throw new Error('Cleanup verification already installed');
    const proto = Object.getPrototypeOf(page.createSelectorQuery());
    const members = [...page.__componentInstances];
    const fixture = page.__identityCleanupVerification = {
      createSelectorQuery: () => page.createSelectorQuery(), data: page.data,
      __componentStats: () => page.__componentStats(), descriptor: Object.getOwnPropertyDescriptor(proto, 'in'),
      proto, nativeCompleted: 0,
      __componentInstances: members.slice(0, 2).map((member, index) => ({
        witness: () => member.witness().then(row => {
          fixture.nativeCompleted++;
          if (!index) return row;
          // Deliberate harness fault after a real callback, not a reproduced SDK failure.
          return new Promise(resolve => { fixture.release = () => resolve(row); });
        }),
      })),
    };
    page.__cleanupVerificationScan = () => fixture.__nativeIdentityScan();
  });
  // Serialize the helper into AppService with a scoped registry of real witnesses.
  const declaration = installNativeIdentityScan.toString().replace(
    'page = getCurrentPages().slice(-1)[0]',
    'page = getCurrentPages().slice(-1)[0].__identityCleanupVerification');
  assert.notEqual(declaration, installNativeIdentityScan.toString());
  await writeFile(path.join(run.results, 'installed-helper.js'), declaration + '\n');
  result.installed = await hashFiles(run.results, ['installed-helper.js']);
  await mini.evaluate(declaration);
  result.phase = 'controlled-cancellation'; await save();
  const pending = callLongRunning(mini, '__cleanupVerificationScan', 20000);
  pendingOutcome = pending.then(value => ({ state: 'complete', value }), error => ({ state: 'failed', error: error.stack }));
  for (let attempt = 0; ; attempt++) {
    const state = await mini.evaluate(() => {
      const fixture = getCurrentPages().slice(-1)[0].__identityCleanupVerification;
      return { nativeCompleted: fixture.nativeCompleted, completed: fixture.__nativeIdentityState?.completed };
    });
    if (state.nativeCompleted === 2 && state.completed === 1) break;
    result.callbackProgress = state;
    if (attempt >= 100) { await save(); break; }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  result.cancelled = await mini.evaluate(() => {
    const fixture = getCurrentPages().slice(-1)[0].__identityCleanupVerification;
    const partial = fixture.__nativeIdentityCancel();
    return { partial, nativeCompleted: fixture.nativeCompleted,
      descriptorRestored: Object.getOwnPropertyDescriptor(fixture.proto, 'in').value === fixture.descriptor.value };
  });
  result.cancelOutcome = await pendingOutcome;
  assert.equal(result.cancelOutcome.state, 'failed');
  assert.match(result.cancelOutcome.error, /Identity scan cancelled after host timeout/);
  assert(result.cancelled.descriptorRestored);
  assert.equal(result.cancelled.partial.completed, Math.min(result.cancelled.nativeCompleted, 1));
  assert.equal(result.cancelled.partial.rows[1], null);
  result.cancelled.jobs = await mini.evaluate(() => Object.entries(getApp().__benchmarkLongCalls ?? {})
    .map(([id, job]) => ({ id, state: job.state, error: job.error })));
  assert(result.cancelled.jobs.some(job => job.state === 'failed' && /Identity scan cancelled/.test(job.error)));
  await save();
  assert.equal(result.cancelled.nativeCompleted, 2, 'Live view must deliver callbacks for the controlled withheld-resolution test');
  await mini.evaluate(() => {
    const fixture = getCurrentPages().slice(-1)[0].__identityCleanupVerification;
    fixture.release();
    fixture.__componentInstances = [...getCurrentPages().slice(-1)[0].__componentInstances];
  });
  result.phase = 'full-native-scan'; await save();
  const raw = await callLongRunning(mini, '__cleanupVerificationScan', 60000);
  await writeFile(path.join(run.results, 'native-scan.json'), JSON.stringify(raw) + '\n');
  result.native = { completed: raw.completed, hosts: raw.hosts.length, pending: raw.pending,
    uniqueNativeIds: new Set(raw.hosts.map(host => host.nativeId)).size,
    hashes: await hashFiles(run.results, ['native-scan.json']) };
  assert.equal(raw.completed, 5000);
  assert.equal(raw.pending, 0);
  assert.equal(result.native.uniqueNativeIds, 5000);
  assert.equal(raw.hosts.length, 5000);
  assert.equal(raw.props.length, 5000);
  for (let index = 0; index < 5000; index++) {
    const host = raw.hosts[index], row = raw.rows[index];
    assert.equal(host.expectedId, raw.props[index].id);
    assert.equal(host.expectedId, row.row?.dataset?.id);
    assert(row.row.width > 0 && row.row.height > 0);
  }
  result.state = 'complete';
} catch (error) {
  result.state = 'failed'; result.error = error.stack;
} finally {
  if (mini) try {
    result.after = await bounded(mini.evaluate(() => {
      const page = getCurrentPages().slice(-1)[0], fixture = page.__identityCleanupVerification;
      const partial = fixture?.__nativeIdentityState?.active ? fixture.__nativeIdentityCancel() : null;
      fixture?.release?.();
      const descriptorRestored = !fixture || Object.getOwnPropertyDescriptor(fixture.proto, 'in').value === fixture.descriptor.value;
      if (descriptorRestored) { delete page.__cleanupVerificationScan; delete page.__identityCleanupVerification; }
      return { build: getApp().__benchmarkBuild, route: page.route, stats: page.__componentStats(),
        descriptorRestored, partial,
        jobs: Object.entries(getApp().__benchmarkLongCalls ?? {}).map(([id, job]) => ({ id, state: job.state, error: job.error })) };
    }), 'Capture verification cleanup', 20000);
    assert(result.after.descriptorRestored);
    for (const job of result.before?.jobs ?? []) assert(result.after.jobs.some(after => after.id === job.id && after.state === job.state));
    await verifyHashes(root, { ...result.inputs, ...result.original });
    await verifyHashes(original.projectEvidence.project, original.projectEvidence.projectHashes);
  } catch (error) { result.state = 'failed'; result.cleanupError = error.stack; }
  if (pendingOutcome) result.settledJob = await pendingOutcome;
  mini?.disconnect();
  delete result.phase;
  await save();
  if (result.state === 'complete') completeRun(run);
  else failRun(run, new Error(result.error ?? result.cleanupError));
  console.log(JSON.stringify({ directory: run.results, state: result.state, native: result.native,
    error: result.error, cleanupError: result.cleanupError }));
  if (result.state !== 'complete') process.exitCode = 1;
}
