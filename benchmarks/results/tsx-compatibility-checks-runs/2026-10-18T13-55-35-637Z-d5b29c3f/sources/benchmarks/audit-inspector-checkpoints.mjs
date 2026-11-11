import assert from 'node:assert/strict';
import { cp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), sources = process.argv.slice(2).map(f => path.relative(root, path.resolve(f)));
assert.equal(sources.length, 2, 'Pass a completed probe and its business audit');
const [source, businessSource] = sources, run = runPaths(root, 'inspector-checkpoint-audit');
await reserveRun(run);
const result = { state: 'running', source, businessSource, checks: [],
  limits: 'Offline checkpoint order, seals and content association with independently audited final raw checks. Does not recreate a timeout, prove filesystem crash durability or close historical failure causality.' };
const json = async file => JSON.parse(await readFile(file));
try {
  result.inputs = await hashFiles(root, [...sources, 'benchmarks/audit-inspector-checkpoints.mjs', 'benchmarks/shared/evidence.mjs']);
  await cp('benchmarks/audit-inspector-checkpoints.mjs', path.join(run.results, 'auditor.mjs'), { errorOnExist: true });
  const p = await json(source), business = await json(businessSource), dir = path.dirname(source);
  assert.equal(p.state, 'complete'); assert.equal(p.restored.restored, true);
  assert.equal(business.state, 'complete'); assert.equal(business.source, source); assert.equal(business.replay.length, 42);
  await verifyHashes(root, business.inputs); await verifyHashes(path.dirname(businessSource), business.artifacts);
  await verifyHashes(dir, p.artifacts); await verifyHashes(dir, p.checkpointArtifacts);
  const fields = { ...(p.viewListenerSource ? { 'view-listener-events': 'viewListeners' } : {}),
    'queue-events': 'queueTiming', 'view-render-events': 'viewRenders',
    'backend-render-events': 'backendRenders', 'render-request-events': 'renderRequests',
    'pseudo-query-events': 'pseudoQueries', 'pseudo-reply-events': 'pseudoReplies',
    'attribute-events': 'attributeEvents' };
  const labels = ['operation-markers', 'identity-logical', 'identity-view', ...Object.keys(fields)];
  assert.equal(p.checks.length, 42); assert.equal(p.checkpoints.length, 42 * labels.length);
  assert.equal(Object.keys(p.checkpointArtifacts).length, p.checkpoints.length);
  for (const [index, check] of p.checks.entries()) {
    const raw = await json(path.join(dir, check.file));
    for (const [position, label] of labels.entries()) {
      const entry = p.checkpoints[index * labels.length + position];
      assert.deepEqual(entry, { n: check.n, id: check.id, label, file: `checkpoint-${check.n}-${check.id}-${label}.json` });
      const value = await json(path.join(dir, entry.file));
      if (label.startsWith('identity-')) assert.deepEqual(value, raw.nativeIdentity[label.slice(9)]);
      else if (label === 'operation-markers') {
        assert.deepEqual(value.before, raw.before);
        for (const [prefix, field] of [['query', 'pseudoQueries'], ['render', 'renderRequests'],
          ['queue', 'queueTiming'], ['viewRender', 'viewRenders'], ['backend', 'backendRenders']]) {
          assert.deepEqual(value[prefix + 'Before'], field === 'pseudoQueries' ? raw[field].beforeMark : raw[field].before);
          assert.deepEqual(value[prefix + 'Measured'], raw[field].measured);
        }
        assert.deepEqual(value.pseudoBeforeRecord.replies, raw.pseudoReplies.before);
        assert.deepEqual(value.viewMeasured.replies, raw.pseudoReplies.measured);
        if (p.viewListenerSource) {
          assert.deepEqual(value.listenerBefore, raw.viewListeners.before);
          assert.deepEqual(value.listenerMeasured, raw.viewListeners.measured);
        }
      } else assert.deepEqual(value, raw[fields[label]]);
    }
    result.checks.push({ n: check.n, id: check.id, checkpoints: labels.length });
  }
  await verifyHashes(root, result.inputs);
  result.artifacts = await hashFiles(run.results, ['auditor.mjs']);
  result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
await writeFile(path.join(run.results, 'audit.json'), JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify({ directory: run.results, state: result.state, checks: result.checks.length, error: result.error }));
