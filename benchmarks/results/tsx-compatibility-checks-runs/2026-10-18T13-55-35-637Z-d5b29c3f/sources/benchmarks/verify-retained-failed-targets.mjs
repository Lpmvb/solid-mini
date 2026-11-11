import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { bounded } from './wechat-appservice.mjs';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), source = process.argv[2];
assert(source, 'Pass the previous successful retained-target witness');
const run = runPaths(root, 'retained-failed-targets'); await reserveRun(run);
const result = { state: 'running', source,
  scope: 'Read process IDs and target metadata through the independent healthy relay. No evaluation, restoration, closing or restart of failed targets.' };
let relay;
try {
  const previous = JSON.parse(await readFile(source)); assert.equal(previous.state, 'complete');
  const expected = [{ id: 875, pid: 0 }, { id: 948, pid: 76564 }, { id: 874, pid: 99228 }];
  assert.deepEqual(previous.retainedAfter, expected);
  result.inputs = await hashFiles(root, [source, 'benchmarks/verify-retained-failed-targets.mjs',
    'benchmarks/wechat-appservice.mjs', 'benchmarks/shared/evidence.mjs']);
  relay = await bounded(automator.connect({ wsEndpoint: 'ws://127.0.0.1:9518' }), 'Retained-target relay');
  const service = async (name, method, ...args) => JSON.parse(await bounded(relay.evaluate(async (name, method, args) =>
    JSON.stringify(await top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', name, method, ...args)),
  name, method, args), `Retained-target witness ${method}`));
  const contents = await service('IProxyService', 'getWebContentsSnapshot');
  result.retainedAfter = [];
  for (const { id } of expected) result.retainedAfter.push({ id,
    pid: await service('IWebviewManagerServiceMain', 'getProcessId', id) });
  result.targets = contents.filter(item => expected.some(row => row.id === item.id));
  assert.deepEqual(result.retainedAfter, expected);
  await verifyHashes(root, result.inputs);
  await writeFile(path.join(run.results, 'witness-source.mjs'), await readFile(new URL(import.meta.url)), { flag: 'wx' });
  result.artifacts = await hashFiles(run.results, ['witness-source.mjs']);
  result.state = 'complete'; completeRun(run);
} catch (error) {
  result.state = 'failed'; result.error = error.stack; failRun(run, error); throw error;
} finally {
  relay?.disconnect();
  await writeFile(path.join(run.results, 'witness.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ directory: run.results, state: result.state, retained: result.retainedAfter, error: result.error }));
}
