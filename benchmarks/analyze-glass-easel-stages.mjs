import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), source = process.argv[2];
assert(source, 'Pass the completed diagnostic probe.json');
const run = runPaths(root, 'glass-easel-stage-analysis'); await reserveRun(run);
const result = { state: 'running', source, samples: [],
  scope: 'Offline analysis of diagnostic CPU profiles and heartbeats. CPU windows include setup/transport; time-delta weights are sampled wall time, not exact function duration. Allocation sampling reports sampled surviving bytes, not all allocations. No performance-fix or historical attribution claim.' };
const heartbeat = (start, end, ticks) => {
  const all = [start, ...ticks, end];
  assert(all.every(Number.isFinite));
  return { ticks: ticks.length, spanMs: end - start,
    maxGapMs: Math.max(...all.slice(1).map((n, i) => n - all[i])) };
};
try {
  const record = JSON.parse(await readFile(source)), directory = path.dirname(source);
  assert.equal(record.state, 'complete'); assert.equal(record.samples.length, 12); assert.equal(record.checks.length, 324);
  assert.equal(record.engines.length, 12); assert.equal(record.cleanup.length, 12);
  assert.deepEqual(record.exceptions, []);
  await verifyHashes(root, record.inputs); await verifyHashes(directory, record.artifacts);
  const keys = new Set();
  for (const sample of record.samples) {
    assert.equal(sample.n, 5000); assert.equal(sample.id, 'install');
    const key = `${sample.round}/${sample.arm}`; assert(!keys.has(key)); keys.add(key);
    const raw = JSON.parse(await readFile(path.join(directory, sample.file)));
    assert.deepEqual(raw.trace, sample.trace); assert.deepEqual(raw.stage, sample.stage);
    assert.equal(raw.snapshot.rows.length, 5000); assert.equal(raw.snapshot.pending, 0);
    if (sample.arm !== 'flat-local') {
      assert.equal(raw.identity.hosts, 5000); assert.equal(raw.identity.uniqueNativeIds, 5000);
    }
    const analyzed = { round: sample.round, arm: sample.arm, trace: sample.trace,
      appHeartbeat: heartbeat(raw.stage.started, raw.ended, raw.stage.heartbeat),
      viewHeartbeat: heartbeat(raw.viewHeartbeat.started, raw.viewHeartbeat.ended, raw.viewHeartbeat.ticks),
      performance: raw.stage.performance.map(p => ({ ...p,
        waitingMs: p.updateStartTimestamp - p.pendingStartTimestamp,
        updateMs: p.updateEndTimestamp - p.updateStartTimestamp })), cpu: [], allocation: [] };
    assert.equal(raw.viewHeartbeat.visibility, 'visible'); assert.equal(raw.viewHeartbeat.visibilityAfter, 'visible');
    for (const entry of raw.profiles) {
      const cpu = JSON.parse(await readFile(path.join(directory, entry.cpu)));
      assert.equal(cpu.samples.length, cpu.timeDeltas.length);
      const parents = new Map(), nodes = new Map(cpu.nodes.map(n => [n.id, n])), weights = new Map();
      for (const n of cpu.nodes) for (const child of n.children ?? []) {
        assert(!parents.has(child)); parents.set(child, n.id);
      }
      cpu.samples.forEach((id, index) => {
        assert(nodes.has(id)); assert(cpu.timeDeltas[index] >= 0);
        weights.set(id, (weights.get(id) ?? 0) + cpu.timeDeltas[index]);
      });
      let observerUs = 0;
      for (const [id, weight] of weights) {
        const seen = new Set();
        for (let at = id; at !== undefined; at = parents.get(at)) {
          assert(!seen.has(at)); seen.add(at);
          if (nodes.get(at).callFrame.functionName === 'onChildListChanged') { observerUs += weight; break; }
        }
      }
      const hottest = cpu.nodes.map(n => ({ frame: n.callFrame, sampledMs: (weights.get(n.id) ?? 0) / 1000 }))
        .sort((a, b) => b.sampledMs - a.sampledMs);
      analyzed.cpu.push({ target: entry.target, file: entry.cpu, spanMs: (cpu.endTime - cpu.startTime) / 1000,
        samples: cpu.samples.length, observerSubtreeSampledMs: observerUs / 1000, top: hottest.slice(0, 15) });
      if (entry.allocation) {
        const heap = JSON.parse(await readFile(path.join(directory, entry.allocation)));
        const allocation = [], queue = [heap.head];
        for (let i = 0; i < queue.length; i++) {
          const n = queue[i]; queue.push(...n.children);
          if (n.selfSize) allocation.push({ frame: n.callFrame, sampledBytes: n.selfSize });
        }
        analyzed.allocation.push({ target: entry.target, file: entry.allocation,
          sampledSurvivingBytes: allocation.reduce((n, x) => n + x.sampledBytes, 0),
          top: allocation.sort((a, b) => b.sampledBytes - a.sampledBytes).slice(0, 15) });
      }
    }
    result.samples.push(analyzed);
  }
  result.inputs = await hashFiles(root, [source, 'benchmarks/analyze-glass-easel-stages.mjs']);
  await writeFile(path.join(run.results, 'analysis-source.mjs'), await readFile(new URL(import.meta.url)));
  result.artifacts = await hashFiles(run.results, ['analysis-source.mjs']);
  result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); throw error; }
finally {
  await writeFile(path.join(run.results, 'analysis.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ directory: run.results, state: result.state, samples: result.samples.length }));
}
