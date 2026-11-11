import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { bounded } from './wechat-appservice.mjs';
import { runWeChatCli } from './shared/wechat-launch.mjs';
import { requireWeChatCliSuccess, waitForAbsentWeChatTargets } from './shared/wechat-cli-control.mjs';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), source = process.argv[2], auditSource = process.argv[3], relayPort = Number(process.argv[4]);
assert(source && auditSource && Number.isInteger(relayPort));
const run = runPaths(root, 'audited-tsx-app-release'); await reserveRun(run);
const result = { state: 'running', source, auditSource, relayPort,
    scope: 'Close one completed, independently audited TSX application or list after exact build/artifact/target/PID checks. All other live project target identities and PIDs must remain unchanged. No failed project is closed or restarted.' };
const save = () => writeFile(path.join(run.results, 'release.json'), JSON.stringify(result, null, 2) + '\n');
let mini;
try {
  const record = JSON.parse(await readFile(source)), audit = JSON.parse(await readFile(auditSource));
  assert.equal(record.state, 'passed'); assert.equal(audit.state, 'complete');
  const list = !record.engines;
  assert.equal(list ? audit.source : audit.sources.tsxSource, source);
  assert.equal(list ? record.disposal?.removed : record.nativeWitnessDisposal.removed, true);
  assert.equal(record.checks.length, list ? 14 : 10); assert.equal(record.nativeSnapshots.length, list ? 14 : 10);
  await verifyHashes(root, audit.inputs);
  await verifyHashes(record.project, record.artifacts);
  await verifyHashes(path.join(path.dirname(source), 'artifacts'), record.artifacts);
  await verifyHashes(path.dirname(source), record.screenshots);
  result.inputs = await hashFiles(root, [source, auditSource, 'benchmarks/release-audited-tsx-app.mjs',
    'benchmarks/shared/wechat-cli-control.mjs', 'benchmarks/shared/wechat-launch.mjs',
    'benchmarks/shared/evidence.mjs', 'benchmarks/wechat-appservice.mjs']);
  await writeFile(path.join(run.results, 'release-source.mjs'), await readFile(new URL(import.meta.url)), { flag: 'wx' });
  mini = await bounded(automator.connect({ wsEndpoint: `ws://127.0.0.1:${relayPort}` }), 'Successful-project release relay');
  const service = async (name, method, ...args) => JSON.parse(await bounded(mini.evaluate(async (name, method, args) =>
    JSON.stringify({ value: await top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', name, method, ...args) }),
  name, method, args), method)).value;
  const snapshot = () => service('IProxyService', 'getWebContentsSnapshot');
  const witness = async targets => {
    const values = [];
    for (const target of targets) values.push({ id: target.id, url: target.url,
      pid: await service('IWebviewManagerServiceMain', 'getProcessId', target.id) });
    return values.sort((a, b) => a.id - b.id);
  };
  const last = list ? { engine: record.engine, pids: record.pidsAfter } : record.engines.at(-1), engine = last.engine;
  const ids = ['app', 'view', 'ui'].map(key => engine[key].id);
  result.before = await witness(await snapshot());
  for (const key of ['app', 'view', 'ui']) {
    const live = result.before.find(value => value.id === engine[key].id);
    assert(live); assert.equal(live.url, engine[key].url); assert.equal(live.pid, last.pids[key]);
  }
  assert.equal(new URL(engine.ui.url).searchParams.get('projectpath'), record.project);
  result.project = record.project; result.ids = ids; await save();
  result.closeRequested = true; await save();
  result.output = requireWeChatCliSuccess(await runWeChatCli(['close', '--project', record.project], 'Close audited TSX success'));
  await save();
  const remaining = await waitForAbsentWeChatTargets(snapshot, ids);
  result.after = await witness(remaining);
  // Chromium may close that project's separate debugger window as well.
  const otherProjects = result.before.filter(value => !ids.includes(value.id) && !value.url.startsWith('devtools:'));
  for (const value of otherProjects) assert.deepEqual(result.after.find(after => after.id === value.id), value);
  await verifyHashes(root, result.inputs);
  result.artifacts = await hashFiles(run.results, ['release-source.mjs']);
  result.state = 'complete'; completeRun(run);
} catch (error) {
  result.state = 'failed'; result.error = error.stack; failRun(run, error); throw error;
} finally {
  mini?.disconnect(); await save(); console.log(JSON.stringify({ directory: run.results, state: result.state, error: result.error }));
}
