import assert from 'node:assert/strict';
import { cp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import automator from 'miniprogram-automator';
import { bounded } from './wechat-appservice.mjs';
import { readWeChatComponentEngine } from './shared/wechat-component-engine.mjs';
import { verifyWeChatBuild } from './shared/wechat-evidence.mjs';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const ownedDebugger = process.argv.includes('--owned-debugger');
const root = process.cwd(), sources = process.argv.slice(2).filter(f => f !== '--owned-debugger')
  .map(f => path.relative(root, path.resolve(f)));
assert.equal(sources.length, 3, 'Pass completed probe, business audit and packaged dispatch analysis');
const [source, auditSource, artifactSource] = sources, run = runPaths(root, 'inspector-preload-source');
await reserveRun(run);
const result = { state: 'running', source, auditSource, artifactSource, ownedDebugger,
  limits: 'Source request on an independently audited restored empty scene. Only --owned-debugger allows temporary Debugger enable after this same request proves the agent disabled, with finally restoration. No profiler, listener registration, business operation, navigation or restart. Byte identity does not identify native CPU frames.' };
let mini;
try {
  const scripts = ['benchmarks/capture-inspector-preload-source.mjs', 'benchmarks/wechat-appservice.mjs',
    'benchmarks/shared/wechat-component-engine.mjs', 'benchmarks/shared/wechat-evidence.mjs', 'benchmarks/shared/evidence.mjs'];
  result.inputs = await hashFiles(root, [...sources, ...scripts]);
  await cp(scripts[0], path.join(run.results, 'capture.mjs'), { errorOnExist: true });
  const p = JSON.parse(await readFile(source)), audit = JSON.parse(await readFile(auditSource));
  const artifact = JSON.parse(await readFile(artifactSource));
  assert.equal(p.state, 'complete'); assert.equal(p.restored.restored, true); assert.equal(p.checks.at(-1).id, 'clear');
  assert.equal(audit.state, 'complete'); assert.equal(audit.source, source); assert.equal(audit.replay.length, 42);
  assert.equal(artifact.state, 'complete');
  await verifyHashes(root, audit.inputs); await verifyHashes(root, p.project.buildInputs);
  await verifyHashes(p.project.project, p.project.projectHashes);
  const packed = await readFile(artifact.extracted);
  assert.equal(createHash('sha256').update(packed).digest('hex'), artifact.memberIdentity.sha256);
  await verifyHashes(path.dirname(source), p.profileArtifacts);
  const profile = JSON.parse(await readFile(path.join(path.dirname(source), 'cpu-5000-install-view.cpuprofile')));
  const frames = profile.nodes.filter(n => n.callFrame.url === 'ide:///extensions/inject/preload/electron/index.js');
  const ids = [...new Set(frames.map(n => n.callFrame.scriptId))]; assert.equal(ids.length, 1);
  result.scriptId = ids[0];
  mini = await bounded(automator.connect({ wsEndpoint: `ws://127.0.0.1:${p.port}` }), 'Connect audited empty source target');
  await verifyWeChatBuild(mini, p.project.buildId, bounded);
  const engine = result.engine = await readWeChatComponentEngine(mini, p.project.project, p.project.buildId);
  assert.equal(engine.nativeView.rows, 0);
  const service = async (method, ...args) => JSON.parse(await bounded(mini.evaluate(async (method, args) =>
    JSON.stringify({ value: await top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', 'IWebviewManagerServiceMain', method, ...args) }),
  method, args), method)).value;
  const pids = async () => {
    const values = {};
    for (const key of ['app', 'view', 'ui']) {
      assert.equal(engine[key].id, p.engine[key].id);
      values[key] = await service('getProcessId', engine[key].id);
    }
    return values;
  };
  result.pidsBefore = await pids(); assert.deepEqual(result.pidsBefore, p.pidsAfter);
  const command = (method, params = {}) => service('sendDebuggerCommand', engine.view.id, method, params);
  try {
    let response;
    try { response = await command('Debugger.getScriptSource', { scriptId: result.scriptId }); }
    catch (error) {
      if (!ownedDebugger || !/Debugger agent is not enabled/.test(error.message)) throw error;
      result.initialDebuggerDisabled = true;
      await command('Debugger.enable'); result.debuggerOwned = true;
      try { response = await command('Debugger.getScriptSource', { scriptId: result.scriptId }); }
      finally { await command('Debugger.disable'); result.debuggerRestoredDisabled = true; }
    }
    assert.equal(typeof response.scriptSource, 'string');
    const bytes = Buffer.from(response.scriptSource);
    await writeFile(path.join(run.generated, 'runtime-source.js'), bytes, { flag: 'wx' });
    const start = bytes.indexOf(packed);
    result.runtime = { sha256: createHash('sha256').update(bytes).digest('hex'), bytes: bytes.length,
      sourceFile: path.relative(root, path.join(run.generated, 'runtime-source.js')), packedStart: start,
      exactMemberEmbedded: start >= 0,
      prefix: start >= 0 ? bytes.subarray(0, start).toString() : null,
      suffix: start >= 0 ? bytes.subarray(start + packed.length).toString() : null };
  } catch (error) {
    if (result.debuggerOwned && !result.debuggerRestoredDisabled) throw error;
    result.sourceUnknown = error.stack;
  }
  result.pidsAfter = await pids(); assert.deepEqual(result.pidsAfter, result.pidsBefore);
  await verifyHashes(root, result.inputs); await verifyHashes(p.project.project, p.project.projectHashes);
  result.artifacts = await hashFiles(run.results, ['capture.mjs']);
  result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
finally {
  mini?.disconnect(); await writeFile(path.join(run.results, 'capture.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ directory: run.results, state: result.state, runtime: result.runtime, sourceUnknown: result.sourceUnknown, error: result.error }));
}
