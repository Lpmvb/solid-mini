import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { bounded, navigate } from './wechat-appservice.mjs';
import { callLongRunning } from './wechat-long-call.mjs';
import { componentFixture, componentSteps, componentStructureSteps } from './shared/wechat-component.mjs';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd();
const source = 'benchmarks/results/wechat-column-component-runs/2026-10-14T13-30-56-322Z-aa5a1a65';
const original = JSON.parse(await readFile(path.join(source, 'results.json')));
const run = runPaths(root, 'component-query-identity'); await reserveRun(run);
const result = { state: 'running', source, steps: [], scans: [], exceptions: [], recoveries: [] };
const save = () => writeFile(path.join(run.results, 'diagnostic.json'), JSON.stringify(result, null, 2) + '\n');
let mini;
try {
  result.inputs = await hashFiles(root, ['benchmarks/probe-component-query-identity.mjs',
    'benchmarks/wechat-long-call.mjs', 'benchmarks/shared/wechat-component.mjs']);
  result.original = await hashFiles(root, [path.join(source, 'results.json')]);
  await verifyHashes(original.projectEvidence.project, original.projectEvidence.projectHashes);
  await verifyHashes(root, original.projectEvidence.bundleHashes);
  mini = await bounded(automator.connect({ wsEndpoint: 'ws://127.0.0.1:9515' }), 'Connect original build');
  assert.equal(await mini.evaluate(() => getApp().__benchmarkBuild), original.projectEvidence.buildId);
  mini.on('exception', error => result.exceptions.push(String(error)));
  mini.on('benchmark:rpc-recovery', event => result.recoveries.push(event));
  await navigate(mini, '/pages/native-value-component/index');
  await mini.evaluate(() => {
    const page = getCurrentPages().slice(-1)[0];
    page.__queryScan = async concurrency => {
      const members = [...page.__componentInstances], rows = new Array(members.length);
      let cursor = 0;
      await Promise.all(Array.from({ length: Math.min(concurrency, members.length) }, async () => {
        for (;;) { const i = cursor++; if (i >= members.length) break; rows[i] = await members[i].witness(); }
      }));
      return { rows, props: page.data.componentRows, pending: page.__componentStats().pending };
    };
  });
  for (const n of [100, 1000, 5000]) {
    for (const step of [{ id: 'install', operation: componentFixture(n), install: true },
      ...componentSteps(n), ...componentStructureSteps(n)]) {
      result.pending = { n, step: step.id }; await save();
      const trace = await callLongRunning(mini, 'windowMeasure', 300000, step.operation, !!step.install);
      result.steps.push({ n, step: step.id, trace });
      if (['install', 'show'].includes(step.id)) {
        for (const concurrency of [5000, 32]) {
          const raw = await callLongRunning(mini, '__queryScan', 300000, concurrency);
          const file = `${n}-${step.id}-${concurrency}.json`;
          await writeFile(path.join(run.results, file), JSON.stringify(raw) + '\n');
          const counts = new Map();
          for (const entry of raw.rows) counts.set(entry.row?.dataset?.id, (counts.get(entry.row?.dataset?.id) ?? 0) + 1);
          const missing = raw.props.map(p => p.id).filter(id => !counts.has(id));
          const scan = { n, step: step.id, concurrency, rows: raw.rows.length, distinct: counts.size,
            duplicate: [...counts].filter(([, count]) => count > 1), missing,
            hashes: await hashFiles(run.results, [file]) };
          result.scans.push(scan); console.log(JSON.stringify(scan));
        }
      }
      delete result.pending; await save();
    }
  }
  await verifyHashes(root, result.inputs); await verifyHashes(root, result.original);
  await verifyHashes(original.projectEvidence.project, original.projectEvidence.projectHashes);
  assert.deepEqual(result.exceptions, []);
  result.state = 'complete'; await save(); completeRun(run); console.log(run.results);
} catch (error) { result.state = 'failed'; result.error = error.stack; await save(); failRun(run, error); throw error; }
finally { mini?.disconnect(); }
