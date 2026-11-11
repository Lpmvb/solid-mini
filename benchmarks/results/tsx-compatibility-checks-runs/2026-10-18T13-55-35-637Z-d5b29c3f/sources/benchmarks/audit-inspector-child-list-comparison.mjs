import assert from 'node:assert/strict';
import { cp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { runPaths, reserveRun, hashFiles, verifyHashes, completeRun, failRun } from './shared/evidence.mjs';

const root = process.cwd(), args = process.argv.slice(2);
assert.equal(args.length, 6, 'Pass candidate/source-audit, control/source-audit and message-witness/source-audit pairs');
const run = runPaths(root, 'inspector-child-list-comparison'); await reserveRun(run);
const result = { state: 'running', sources: args, messages: {}, comparison: [],
  limits: 'Three sequential diagnostics on the same sealed build and PIDs, retaining execution history. Candidate/control have different runner revisions and uncontrolled host load; their one-sample durations are observations, not a balanced causal performance estimate or stability proof. The third run adds an independent full-child message oracle; exclude its timings. Covers this flat-local expanded inspector scene, not every inspector mode, slots, components, default deployment or device.' };
const json = async file => JSON.parse(await readFile(file));
try {
  result.inputs = await hashFiles(root, [...args, 'benchmarks/audit-inspector-child-list-comparison.mjs',
    'benchmarks/shared/evidence.mjs', 'benchmarks/experimental/inspector-child-list.mjs',
    'benchmarks/inspector-message-witness.mjs']);
  await cp('benchmarks/audit-inspector-child-list-comparison.mjs', path.join(run.results, 'auditor.mjs'), { errorOnExist: true });
  const records = [];
  for (let i = 0; i < args.length; i += 2) {
    const evidence = await json(args[i]), audit = await json(args[i + 1]), directory = path.dirname(args[i]);
    assert.equal(evidence.state, 'complete'); assert.equal(audit.state, 'complete');
    assert.equal(audit.source, args[i]); assert.equal(audit.replay.length, 42);
    await verifyHashes(root, audit.inputs); await verifyHashes(path.join(directory, 'sources'), evidence.inputs);
    await verifyHashes(directory, evidence.artifacts); await verifyHashes(directory, evidence.jobArtifacts);
    records.push({ evidence, directory });
  }
  const [candidate, control, semantic] = records.map(value => value.evidence);
  assert.equal(candidate.candidate, true); assert(!candidate.verifyMessages);
  assert.equal(control.candidate, false); assert(!control.verifyMessages);
  assert.equal(semantic.candidate, true); assert.equal(semantic.verifyMessages, true);
  for (const current of [control, semantic]) {
    assert.equal(current.project.buildId, candidate.project.buildId);
    assert.equal(current.project.project, candidate.project.project);
    assert.deepEqual(current.project.projectHashes, candidate.project.projectHashes);
    assert.deepEqual(current.pidsBefore, candidate.pidsBefore); assert.deepEqual(current.pidsAfter, candidate.pidsAfter);
    assert.equal(current.observerHash, candidate.observerHash);
    for (const key of ['app', 'view', 'ui']) assert.equal(current.engine[key].id, candidate.engine[key].id);
    for (const key of ['observation', 'dom', 'exparser', 'shared', 'mode', 'roots', 'observers']) {
      assert.equal(current.fresh[key], candidate.fresh[key]); assert.equal(current.before[key], candidate.before[key]);
    }
    for (const file of ['benchmarks/experimental/inspector-child-list.mjs', 'benchmarks/shared/wechat-component.mjs',
      'benchmarks/shared/wechat-window.mjs', 'benchmarks/wechat-column-component-driver.mjs']) {
      assert.deepEqual(current.inputs[file], candidate.inputs[file]);
    }
  }
  let total = 0;
  for (let index = 0; index < 42; index++) {
    const raw = await Promise.all(records.map(async ({ evidence, directory }) => {
      const check = evidence.checks[index]; return { check, value: await json(path.join(directory, check.file)) };
    }));
    const [a, b, c] = raw, { n, id } = a.check;
    for (const item of raw) {
      assert.equal(item.check.n, n); assert.equal(item.check.id, id);
      assert.equal(item.check.wxmlRows, a.check.wxmlRows);
    }
    const count = (item, key) => item.value.after.counts[key] - item.value.before.counts[key];
    const messageCount = (item, name) => (item.value.after.counts.messages[name] ?? 0) - (item.value.before.counts.messages[name] ?? 0);
    const names = new Set(raw.flatMap(item => Object.keys(item.value.after.counts.messages)));
    for (const name of names) assert.equal(messageCount(a, name), messageCount(b, name));
    const witness = c.value.after.messageWitness, before = c.value.before.messageWitness;
    assert.equal(witness.owned, true); assert.equal(witness.errors, 0); assert.equal(witness.pending, 0);
    assert.equal(before.verified, total); assert(Array.isArray(c.value.messages));
    for (const event of c.value.messages) {
      assert.equal(event.matches, true); assert.deepEqual(event.actual, event.expected);
      assert(['childNodeInserted', 'childNodeRemoved', 'childNodeCountUpdated'].includes(event.name));
      assert(Number.isInteger(event.actual.nodeId) && event.actual.nodeId > 0);
      result.messages[event.name] = (result.messages[event.name] ?? 0) + 1;
    }
    for (const name of ['childNodeInserted', 'childNodeRemoved', 'childNodeCountUpdated']) {
      assert.equal(c.value.messages.filter(event => event.name === name).length, messageCount(c, name));
    }
    total += c.value.messages.length; assert.equal(witness.verified, total);
    result.comparison.push({ n, id, candidateMs: a.check.callbackMs, originalMs: b.check.callbackMs,
      candidateNotifications: count(a, 'notifications'), originalNotifications: count(b, 'notifications'),
      candidateReturnedChildren: count(a, 'returned'), originalReturnedChildren: count(b, 'returned'),
      insertionMessages: messageCount(a, 'childNodeInserted'), removalMessages: messageCount(a, 'childNodeRemoved'),
      independentlyVerifiedMessages: c.value.messages.length });
  }
  assert(total > 0); assert.equal(semantic.restored.messageWitness.restored, true);
  assert.deepEqual(semantic.restored.messageWitness, { restored: true, verified: total, errors: 0, pending: 0 });
  result.verifiedMessages = total;
  await verifyHashes(root, result.inputs); result.artifacts = await hashFiles(run.results, ['auditor.mjs']);
  result.state = 'complete'; completeRun(run);
} catch (error) {
  result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1;
} finally {
  await writeFile(path.join(run.results, 'audit.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ directory: run.results, state: result.state,
    checks: result.comparison.length, verifiedMessages: result.verifiedMessages, error: result.error }));
}
