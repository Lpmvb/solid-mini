import assert from 'node:assert/strict';
import { cp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { runPaths, reserveRun, hashFiles, verifyHashes, completeRun, failRun } from './shared/evidence.mjs';

const root = process.cwd(), sources = process.argv.slice(2).map(f => path.relative(root, path.resolve(f)));
assert.equal(sources.length, 5, 'Pass before probe/audit, cleanup receipt and after probe/audit');
const [beforeSource, beforeAuditSource, cleanupSource, afterSource, afterAuditSource] = sources;
const run = runPaths(root, 'inspector-index-control-audit'); await reserveRun(run);
const result = { state: 'running', beforeSource, beforeAuditSource, cleanupSource, afterSource, afterAuditSource, steps: [],
  limits: 'Independent offline seal, index-count arithmetic, retained-ID, unchanged-state and exact business/patch replay comparison. Live object identity is asserted by the archived synchronous diagnostic, not independently reobserved here. Sequential single control with explicit GC and profiler overhead; elapsed differences are not stable gains or exclusive causal attribution. Discarding historical debugger handles is not a default SDK fix or consumer compatibility proof.' };
const json = async f => JSON.parse(await readFile(f));
try {
  const scripts = ['benchmarks/audit-inspector-index-control.mjs', 'benchmarks/shared/evidence.mjs'];
  result.inputs = await hashFiles(root, [...sources, ...scripts]);
  for (const f of scripts) await cp(f, path.join(run.results, path.basename(f)), { errorOnExist: true });
  const [before, beforeAudit, cleanup, after, afterAudit] = await Promise.all(sources.map(json));
  for (const [source, p, auditSource, audit] of [[beforeSource,before,beforeAuditSource,beforeAudit], [afterSource,after,afterAuditSource,afterAudit]]) {
    const dir = path.dirname(source);
    assert.equal(p.state, 'complete'); assert.equal(p.restored.restored, true); assert.deepEqual(p.exceptions, []);
    assert.equal((await json(path.join(dir, 'run.json'))).state, 'complete');
    assert.equal(audit.state, 'complete'); assert.equal(audit.source, source); assert.equal(audit.replay.length, 42);
    assert.equal(p.checks.length, 42); assert.equal(p.jobs.length, 126); assert.deepEqual(p.pidsBefore, p.pidsAfter);
    await verifyHashes(root, audit.inputs); await verifyHashes(path.dirname(auditSource), audit.artifacts);
    await verifyHashes(path.join(dir, 'sources'), p.inputs); await verifyHashes(dir, p.artifacts);
    await verifyHashes(dir, p.jobArtifacts); await verifyHashes(dir, p.profileArtifacts);
    await verifyHashes(path.join(dir, 'artifacts'), p.project.projectHashes);
  }
  assert.equal(cleanup.state, 'complete'); assert.equal(cleanup.release, true);
  assert.equal(cleanup.source, beforeSource); assert.equal(cleanup.auditSource, beforeAuditSource);
  await verifyHashes(root, cleanup.inputs); await verifyHashes(path.dirname(cleanupSource), cleanup.artifacts);
  assert.equal(after.reuseSource, beforeSource); assert.equal(after.reuseAudit, beforeAuditSource);
  assert.equal(after.indexPreparationSource, cleanupSource); assert.equal(after.indexPreparation.source, cleanupSource);
  for (const state of [cleanup.pidsBefore,cleanup.pidsAfter,after.pidsBefore,after.pidsAfter]) assert.deepEqual(state,before.pidsAfter);
  for (const state of [cleanup.engine,cleanup.engineAfter,after.engine]) assert.deepEqual(state,before.engine);
  assert.equal(before.engine.nativeView.rows, 0);
  for (const key of ['buildId','project','projectHashes','buildInputs']) assert.deepEqual(before.project[key],after.project[key],key);
  assert.deepEqual(cleanup.before, cleanup.after); assert.deepEqual(before.fresh, after.fresh);
  for (const key of ['dom','exparser','observation']) assert.equal(cleanup.before[key], before.restored[key]);
  const flags = ['candidate','enableInspector','verifyMessages','profileAttributes','filterAttributes','exerciseCacheLifecycle',
    'arm','protocolVersion','exercisePageLifecycle','profileInstall','profilePseudoReplies','batchPseudoReplies',
    'profilePseudoQueries','profileNativeStyles','profileRenderAcks','batchRenderAcks','profileRenderRequests',
    'profileMessageQueue','profileViewBackend','attributeCacheVersion'];
  for (const key of flags) assert.deepEqual(after[key],before[key],key);
  const runner='benchmarks/probe-wechat-inspector-child-list.mjs';
  // This reviewed delta adds only receipt/preflight checks before probe setup.
  // Pin both versions rather than silently accepting arbitrary harness drift.
  const runnerHashes=[before.inputs[runner],after.inputs[runner]];
  assert.deepEqual(runnerHashes,[
    '22ad173221dda50250315744c95b0e20b39c0623a815afbc0c67648c7e5adc36',
    '229ce5d8b5025cc7338a92d69dfae1fefbc692299d0877438b2e2c5ca1ac306b']);
  result.runnerChange={beforeHash:runnerHashes[0],afterHash:runnerHashes[1],
    scope:'Reviewed archived diff: --index-preparation parsing, receipt archival, index/ID/allocator preflight before probe setup. Measurement body and imported helpers unchanged. Harness files are not identical.'};
  for (const [file, hash] of Object.entries(before.inputs)) if (file!==runner && Object.hasOwn(after.inputs,file)) assert.equal(after.inputs[file],hash,file);
  const c = cleanup.census, d = cleanup.disposal, a = cleanup.afterCensus;
  assert.equal(c.release,false); assert.equal(d.release,true); assert.equal(a.release,false);
  assert.deepEqual(c.before,c.after); assert.deepEqual(d.before,c.before); assert.deepEqual(d.counts,c.counts);
  assert.deepEqual(d.after,a.before); assert.deepEqual(a.before,a.after);
  for (const s of [c,d,a]) {
    assert.equal(s.before.nodes,s.counts.attached+s.counts.detached);
    assert.equal(s.before.pseudoNodes,s.counts.attachedPseudo+s.counts.detachedPseudo);
    assert.equal(s.connectedIds.length,s.counts.attached); assert.equal(new Set(s.connectedIds).size,s.connectedIds.length);
  }
  assert.equal(c.before.reverse-c.counts.reverseRemoved,a.after.reverse);
  assert.equal(a.counts.detached,0); assert.equal(a.counts.detachedPseudo,0);
  for (const s of [d,a]) { assert.deepEqual(s.connectedIds,c.connectedIds); assert.deepEqual(s.connectedPseudoIds,c.connectedPseudoIds); }
  const actual = after.indexPreparation.actual;
  assert.equal(actual.counter,cleanup.after.nodeCounter); assert.deepEqual(actual.ids,a.connectedIds);
  for (const k of ['nodes','reverse','pseudoNodes']) assert.equal(actual[k],a.after[k]);
  result.indexes = { before:c.before, after:a.after, removed:c.counts.reverseRemoved, liveIds:a.connectedIds };
  assert([cleanup.heapBefore.usedSize,cleanup.heapAfter.usedSize].every(n=>Number.isSafeInteger(n)&&n>=0));
  result.heap = { beforeBytes:cleanup.heapBefore.usedSize,afterBytes:cleanup.heapAfter.usedSize,
    decreaseBytes:cleanup.heapBefore.usedSize-cleanup.heapAfter.usedSize };
  for (let i=0;i<before.checks.length;i++) {
    const b=before.checks[i], a=after.checks[i]; assert.equal(a.n,b.n); assert.equal(a.id,b.id); assert.equal(a.file,b.file);
    const br=await json(path.join(path.dirname(beforeSource),b.file)), ar=await json(path.join(path.dirname(afterSource),a.file));
    for (const k of ['model','view','summary','rows','high','low','pending','componentPending']) assert.deepEqual(ar.snapshot[k],br.snapshot[k],k);
    for (const k of ['patches','componentPatches','bytes','calls','pending','componentCalls','componentPending','componentInstances','arm','stats'])
      assert.deepEqual(ar.trace[k],br.trace[k],k);
    assert.deepEqual(ar.componentRows,br.componentRows);
    result.steps.push({ n:a.n,id:a.id,beforeCallbackMs:br.trace.callbackMs,afterCallbackMs:ar.trace.callbackMs,
      beforeComponentCallbackMs:br.trace.componentCallbackMs,afterComponentCallbackMs:ar.trace.componentCallbackMs });
  }
  result.buildId=after.project.buildId; result.pids=after.pidsAfter;
  await verifyHashes(root,result.inputs); result.artifacts=await hashFiles(run.results,scripts.map(f=>path.basename(f)));
  result.state='complete'; completeRun(run);
} catch (error) { result.state='failed';result.error=error.stack;failRun(run,error);process.exitCode=1; }
finally {
  await writeFile(path.join(run.results,'audit.json'),JSON.stringify(result,null,2)+'\n');
  console.log(JSON.stringify({directory:run.results,state:result.state,steps:result.steps.length,error:result.error}));
}
