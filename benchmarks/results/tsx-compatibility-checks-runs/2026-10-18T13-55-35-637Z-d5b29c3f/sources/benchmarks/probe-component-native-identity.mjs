import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { bounded, navigate } from './wechat-appservice.mjs';
import { callLongRunning } from './wechat-long-call.mjs';
import { componentFixture } from './shared/wechat-component.mjs';
import { installNativeIdentityScan } from './shared/native-identity-scan.mjs';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd();
const source = 'benchmarks/results/wechat-column-component-runs/2026-10-14T13-30-56-322Z-aa5a1a65/results.json';
const original = JSON.parse(await readFile(source));
const cycles = Number(process.argv[2] ?? 64);
assert(Number.isSafeInteger(cycles) && cycles > 0 && cycles <= 256);
const run = runPaths(root, 'component-native-identity');
await reserveRun(run);
const result = { state: 'running', source, cycles, scans: [], exceptions: [], recoveries: [],
  scope: 'Original sealed build, repeated native 5000-row hide/show. Query.in descriptor interception records host identity without changing the build or SDK. Diagnostic only; stop at first mismatch, preserve the live page and full counterexample.' };
const save = () => writeFile(path.join(run.results, 'probe.json'), JSON.stringify(result, null, 2) + '\n');
let mini;
try {
  result.inputs = await hashFiles(root, ['benchmarks/probe-component-native-identity.mjs',
    'benchmarks/shared/native-identity-scan.mjs',
    'benchmarks/wechat-appservice.mjs', 'benchmarks/wechat-long-call.mjs', 'benchmarks/shared/wechat-component.mjs']);
  result.original = await hashFiles(root, [source]);
  await verifyHashes(original.projectEvidence.project, original.projectEvidence.projectHashes);
  mini = await bounded(automator.connect({ wsEndpoint: 'ws://127.0.0.1:9515' }), 'Connect original identity build');
  assert.equal(await mini.evaluate(() => getApp().__benchmarkBuild), original.projectEvidence.buildId);
  result.before = await mini.evaluate(() => ({ build: getApp().__benchmarkBuild, route: getCurrentPages().slice(-1)[0].route }));
  mini.on('exception', error => result.exceptions.push(String(error)));
  mini.on('benchmark:rpc-recovery', event => result.recoveries.push(event));
  await navigate(mini, '/pages/native-value-component/index');
  await mini.evaluate(installNativeIdentityScan);
  for (let cycle = 0; cycle <= cycles; cycle++) {
    result.pending = { cycle, phase: cycle ? 'hide/show' : 'install' };
    await save();
    if (cycle) {
      await callLongRunning(mini, 'windowMeasure', 300000, { type: 'visible', visible: false }, false);
      assert.equal(await mini.evaluate(() => getCurrentPages().slice(-1)[0].__componentInstances.size), 0);
      await callLongRunning(mini, 'windowMeasure', 300000, { type: 'visible', visible: true }, false);
    } else await callLongRunning(mini, 'windowMeasure', 300000, componentFixture(5000), true);
    const raw = await callLongRunning(mini, '__nativeIdentityScan', 300000);
    const file = `${cycle}.json`;
    await writeFile(path.join(run.results, file), JSON.stringify(raw) + '\n');
    const nativeIds = new Map(), returnedIds = new Map(), mismatches = [];
    for (let i = 0; i < raw.hosts.length; i++) {
      const host = raw.hosts[i], id = raw.rows[i]?.row?.dataset?.id;
      nativeIds.set(host.nativeId, [...(nativeIds.get(host.nativeId) ?? []), host.expectedId]);
      returnedIds.set(id, (returnedIds.get(id) ?? 0) + 1);
      if (host.expectedId !== id) mismatches.push({ index: i, ...host, returnedId: id });
    }
    const scan = { cycle, file, rows: raw.rows.length, uniqueNativeIds: nativeIds.size,
      uniqueReturnedIds: returnedIds.size, missingNativeIds: raw.hosts.filter(h => typeof h.nativeId !== 'string').length,
      nativeCollisions: [...nativeIds].filter(([, ids]) => ids.length > 1), mismatches,
      hashes: await hashFiles(run.results, [file]) };
    result.scans.push(scan);
    console.log(JSON.stringify(scan));
    await save();
    assert.equal(raw.pending, 0);
    assert.equal(raw.props.length, 5000);
    assert.equal(scan.rows, 5000);
    assert.equal(scan.missingNativeIds, 0);
    if (scan.nativeCollisions.length || mismatches.length || returnedIds.size !== 5000) {
      // Keep a second read from the same live state, rather than navigating away.
      const repeated = await callLongRunning(mini, '__nativeIdentityScan', 300000);
      const repeatFile = `${cycle}-repeat.json`;
      await writeFile(path.join(run.results, repeatFile), JSON.stringify(repeated) + '\n');
      result.counterexample = { cycle, file, repeatFile, hashes: await hashFiles(run.results, [file, repeatFile]) };
      await save();
      throw new Error(`Native identity counterexample at cycle ${cycle}; live page preserved`);
    }
    assert(raw.rows.every(row => row.row?.width > 0 && row.row?.height > 0));
    delete result.pending;
    await save();
  }
  assert.deepEqual(result.exceptions, []);
  await verifyHashes(root, { ...result.inputs, ...result.original });
  await verifyHashes(original.projectEvidence.project, original.projectEvidence.projectHashes);
  await navigate(mini, `/${result.before.route}`);
  result.state = 'complete'; await save(); completeRun(run);
  console.log(run.results);
} catch (error) {
  result.state = 'failed'; result.error = error.stack;
  if (mini && result.before?.build === original.projectEvidence.buildId) try {
    const partial = await bounded(mini.evaluate(() => {
      const page = getCurrentPages().slice(-1)[0];
      if (page?.__nativeIdentityState?.active) return page.__nativeIdentityCancel();
    }), 'Capture partial identity scan and restore descriptor', 20000);
    if (partial) {
      const file = 'pending-scan.json';
      await writeFile(path.join(run.results, file), JSON.stringify(partial) + '\n');
      result.partial = { file, hashes: await hashFiles(run.results, [file]), completed: partial.completed,
        hosts: partial.hosts.length, descriptorRestored: !partial.active };
    }
  } catch (cleanupError) { result.cleanupError = cleanupError.stack; }
  await save(); failRun(run, error); throw error;
} finally { mini?.disconnect(); }
