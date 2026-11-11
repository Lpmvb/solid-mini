import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { bounded } from './wechat-appservice.mjs';
import { runWeChatCli } from './shared/wechat-launch.mjs';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), source = process.argv[2], auditSource = process.argv[3];
const previousSource = process.argv[4];
assert(source && auditSource, 'Pass the failed launch probe and its successful partial audit');
const run = runPaths(root, 'glass-easel-completed-pair-release'); await reserveRun(run);
const result = { state: 'running', source, auditSource, closed: [],
  scope: 'Release only two successfully restored, independently audited diagnostic projects. No failed target is closed or restarted; the original failed launch result is unchanged.' };
const save = () => writeFile(path.join(run.results, 'release.json'), JSON.stringify(result, null, 2) + '\n');
let relay;
try {
  const probe = JSON.parse(await readFile(source)), audit = JSON.parse(await readFile(auditSource));
  assert.equal(probe.state, 'failed'); assert(['launch', 'final-verification'].includes(probe.phase));
  assert.equal(audit.state, 'complete'); assert.equal(audit.completeExperiment, false); assert.equal(audit.source, source);
  await verifyHashes(root, audit.inputs); await verifyHashes(path.dirname(source), audit.rawArtifacts);
  const released = new Set(probe.pairRelease?.state === 'complete'
    ? probe.pairRelease.legs.filter(leg => leg.closed).map(leg => leg.index) : []);
  const legs = probe.legs.filter(leg => leg.state === 'complete' && !released.has(leg.index)); assert.equal(legs.length, 2);
  const previous = previousSource ? JSON.parse(await readFile(previousSource)) : undefined;
  if (previous) {
    assert.equal(previous.source, source); assert.equal(previous.auditSource, auditSource);
    assert.equal(previous.state, 'failed');
    await verifyHashes(path.dirname(previousSource), {
      'release-source.mjs': previous.inputs['benchmarks/release-glass-easel-completed-pair.mjs'],
    });
    result.previousSource = previousSource;
  }
  result.inputs = await hashFiles(root, [source, auditSource, 'benchmarks/release-glass-easel-completed-pair.mjs',
    'benchmarks/shared/wechat-launch.mjs', 'benchmarks/shared/evidence.mjs', 'benchmarks/wechat-appservice.mjs',
    ...(previousSource ? [previousSource] : [])]);
  await writeFile(path.join(run.results, 'release-source.mjs'), await readFile(new URL(import.meta.url)), { flag: 'wx' });
  relay = await bounded(automator.connect({ wsEndpoint: 'ws://127.0.0.1:9518' }), 'Release relay');
  const service = async (name, method, ...args) => JSON.parse(await bounded(relay.evaluate(async (name, method, args) =>
    JSON.stringify(await top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', name, method, ...args)),
  name, method, args), `Release witness ${method}`));
  const retained = async () => {
    const rows = []; for (const id of [875, 948, 874]) rows.push({ id, pid: await service('IWebviewManagerServiceMain', 'getProcessId', id) });
    return rows;
  };
  result.retainedBefore = await retained(); await save();
  for (const leg of legs) {
    assert.equal(leg.dispose.removed, true); assert.deepEqual(leg.finalPids, leg.pids);
    await verifyHashes(leg.project.project, leg.project.projectHashes);
    const contents = await service('IProxyService', 'getWebContentsSnapshot');
    const ids = [leg.engine.app.id, leg.engine.view.id, leg.engine.ui.id];
    if (!contents.some(v => ids.includes(v.id))) {
      const requested = previous?.closed.find(c => c.index === leg.index && c.project === leg.project.project);
      assert(requested?.output && !/\[error\]|^✖/mu.test(requested.output), 'Absent window needs a recorded prior close request');
      result.closed.push({ index: leg.index, project: leg.project.project, state: 'already-closed', previousSource });
      await save(); continue;
    }
    const ui = contents.find(v => v.id === leg.engine.ui.id); assert(ui);
    assert.equal(new URL(ui.url).searchParams.get('projectpath'), leg.project.project);
    for (const [key, target] of [['app', leg.engine.app], ['view', leg.engine.view], ['ui', leg.engine.ui]])
      assert.equal(await service('IWebviewManagerServiceMain', 'getProcessId', target.id), leg.pids[key]);
    const closed = { index: leg.index, project: leg.project.project, pids: leg.pids, state: 'closing' };
    result.closed.push(closed); await save();
    closed.output = await runWeChatCli(['close', '--project', leg.project.project], 'Close audited successful diagnostic');
    assert(!/\[error\]|^✖/mu.test(closed.output), closed.output);
    const deadline = Date.now() + 15000;
    let after;
    do {
      after = await service('IProxyService', 'getWebContentsSnapshot');
      if (!after.some(v => ids.includes(v.id))) break;
      await new Promise(resolve => setTimeout(resolve, 100));
    } while (Date.now() < deadline);
    assert(!after.some(v => ids.includes(v.id)), 'Close acknowledged but exact targets still present');
    closed.state = 'closed'; await save();
  }
  result.retainedAfter = await retained(); assert.deepEqual(result.retainedAfter, result.retainedBefore);
  await verifyHashes(root, result.inputs); result.artifacts = await hashFiles(run.results, ['release-source.mjs']);
  result.state = 'complete'; await save(); completeRun(run);
} catch (error) {
  result.state = 'failed'; result.error = error.stack; await save(); failRun(run, error); throw error;
} finally {
  relay?.disconnect(); console.log(JSON.stringify({ directory: run.results, state: result.state, error: result.error }));
}
