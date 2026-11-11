import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { bounded } from './wechat-appservice.mjs';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), source = process.argv[2];
assert(source, 'Pass the stalled component-native-identity probe.json');
const original = JSON.parse(await readFile(source));
const baseline = JSON.parse(await readFile(original.source));
const run = runPaths(root, 'component-query-stall'); await reserveRun(run);
const out = { state: 'running', source,
  scope: 'Capture component references through existing witness closures by rejecting at Query.in before any view query is issued. This is host-state evidence, never a fabricated query result. Restore the exact pre-existing descriptor, preserve the stuck job and page.' };
const save = () => writeFile(path.join(run.results, 'snapshot.json'), JSON.stringify(out, null, 2) + '\n');
let mini;
try {
  out.inputs = await hashFiles(root, ['benchmarks/capture-component-query-stall.mjs', 'benchmarks/wechat-appservice.mjs']);
  mini = await bounded(automator.connect({ wsEndpoint: 'ws://127.0.0.1:9515' }), 'Connect stalled original build');
  assert.equal(await mini.evaluate(() => getApp().__benchmarkBuild), baseline.projectEvidence.buildId);
  out.raw = await bounded(mini.evaluate(async () => {
    const page = getCurrentPages().slice(-1)[0], proto = Object.getPrototypeOf(page.createSelectorQuery());
    const descriptor = Object.getOwnPropertyDescriptor(proto, 'in'), hosts = [], errors = [];
    const stop = new Error('Diagnostic host capture: no view query');
    Object.defineProperty(proto, 'in', { ...descriptor, value(host) { hosts.push(host); throw stop; } });
    try {
      await Promise.all([...page.__componentInstances].map(member => Promise.resolve().then(() => member.witness())
        .then(() => errors.push('Unexpected witness completion'), error => { if (error !== stop) errors.push(String(error)); })));
    } finally { Object.defineProperty(proto, 'in', descriptor); }
    return { at: Date.now(), build: getApp().__benchmarkBuild, route: page.route,
      pageNativeId: page.__wxExparserNodeId__, descriptorRestored: Object.getOwnPropertyDescriptor(proto, 'in').value === descriptor.value,
      previousQueryIn: String(descriptor.value), errors, stats: page.__componentStats(),
      hosts: hosts.map(host => ({ nativeId: host.__wxExparserNodeId__,
        expectedId: (host.properties.row ?? host.properties.meta ?? host.properties.hot)?.id,
        valueId: host.data.value?.id })), props: page.data.componentRows,
      jobs: Object.entries(getApp().__benchmarkLongCalls ?? {}).map(([id, job]) => ({ id, state: job.state, error: job.error })) };
  }), 'Capture stalled host references without view queries', 20000);
  const ids = new Map();
  for (const host of out.raw.hosts) ids.set(host.nativeId, [...(ids.get(host.nativeId) ?? []), host.expectedId]);
  out.summary = { hosts: out.raw.hosts.length, uniqueNativeIds: ids.size,
    nativeCollisions: [...ids].filter(([, values]) => values.length > 1),
    pageIdCollisions: out.raw.hosts.filter(host => host.nativeId === out.raw.pageNativeId) };
  await save();
  assert(out.raw.descriptorRestored); assert.deepEqual(out.raw.errors, []);
  assert.equal(out.raw.hosts.length, 5000); assert.equal(out.raw.stats.pending, 0);
  await verifyHashes(root, out.inputs);
  await verifyHashes(baseline.projectEvidence.project, baseline.projectEvidence.projectHashes);
  out.state = 'complete'; await save(); completeRun(run);
  console.log(JSON.stringify({ directory: run.results, ...out.summary, jobs: out.raw.jobs }));
} catch (error) {
  out.state = 'failed'; out.error = error.stack; await save(); failRun(run, error); throw error;
} finally { mini?.disconnect(); }
