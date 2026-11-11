import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { bounded } from './wechat-appservice.mjs';
import { readTsxNativeSnapshot, disposeTsxNativeWitness } from './shared/wechat-tsx-native.mjs';
import { runPaths, reserveRun, hashFiles, verifyHashes, completeRun, failRun } from './shared/evidence.mjs';

const root = process.cwd(), source = process.argv[2], prior = JSON.parse(await readFile(source));
assert.equal(prior.state, 'failed'); assert.equal(prior.checks.length, 5); assert(prior.failedNativeCapture);
const run = runPaths(root, 'retained-tsx-native'); await reserveRun(run);
const result = { state: 'running', source, scope: 'Read the same retained scene after the failed native witness. No event, navigation, rebuild, retry or original witness cleanup.' };
let mini;
try {
  result.inputs = await hashFiles(root, [source, 'benchmarks/probe-retained-tsx-native.mjs',
    'benchmarks/shared/wechat-tsx-native.mjs', 'benchmarks/wechat-appservice.mjs', 'benchmarks/shared/evidence.mjs']);
  await verifyHashes(prior.project, prior.artifacts);
  mini = await bounded(automator.connect({ wsEndpoint: `ws://127.0.0.1:${prior.port}` }), 'Retained native connection');
  result.before = JSON.parse(await bounded(mini.evaluate(() => JSON.stringify({ build: getApp().__benchmarkBuild,
    route: getCurrentPages().slice(-1)[0].route, events: getApp().events })), 'Retained scene'));
  assert.equal(result.before.build, prior.buildId);
  result.capture = await readTsxNativeSnapshot(mini, prior.engines.at(-1).engine, run.id, {
    buildId: prior.buildId, route: 'pages/home/index', slots: true,
    hosts: [{ id: 'primary', value: 4, local: 3, step: 2 }, { id: 'secondary', value: 100, local: 1, step: 10 }] });
  result.disposal = await disposeTsxNativeWitness(mini, prior.engines.at(-1).engine, run.id, prior.buildId);
  assert.equal(result.disposal.removed, true);
  result.after = JSON.parse(await bounded(mini.evaluate(() => JSON.stringify({ build: getApp().__benchmarkBuild,
    route: getCurrentPages().slice(-1)[0].route, events: getApp().events })), 'Retained scene after'));
  assert.deepEqual(result.after, result.before);
  await verifyHashes(root, result.inputs); await verifyHashes(prior.project, prior.artifacts);
  result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack;
  if (error.nativeCapture) result.capture = error.nativeCapture;
  failRun(run, error); process.exitCode = 1;
} finally { mini?.disconnect();
  await writeFile(path.join(run.results, 'probe.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ directory: run.results, state: result.state, capture: result.capture, error: result.error }));
}
