import { spawnSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { buildNodeBundles } from './build.mjs';
import { completeRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';
const root = fileURLToPath(new URL('../', import.meta.url));
const bench = path.join(root, 'benchmarks');
const run = runPaths(root, 'backpressure');
const inputs = ['src/runtime.ts', 'src/index.ts', 'src/list.ts', 'src/bridge.ts', 'src/json.ts',
  'package.json', 'package-lock.json', 'benchmarks/build.mjs', 'benchmarks/run-stress.mjs',
  'benchmarks/node-worker.mjs', 'benchmarks/shared/workloads.mjs', 'benchmarks/shared/evidence.mjs',
  ...['native', 'vue', 'solid'].map(f => `benchmarks/adapters/${f}.mjs`)];
const hashes = await hashFiles(root, inputs);
await reserveRun(run);
await buildNodeBundles(run.generated);
const bundles = ['native', 'vue', 'solid'].map(f => path.relative(root, path.join(run.generated, 'node', `${f}.cjs`)));
const bundleHashes = await hashFiles(root, bundles);
const results = ['native', 'vue', 'solid'].map(framework => {
  const child = spawnSync(process.execPath, [path.join(bench, 'node-worker.mjs'), framework, '--stress'], {
    encoding: 'utf8', timeout: 30000,
    env: { ...process.env, BENCH_GENERATED_NODE: path.join(run.generated, 'node') },
  });
  if (child.status !== 0) throw new Error(child.stderr || child.error?.message);
  return JSON.parse(child.stdout);
});
await verifyHashes(root, hashes);
await verifyHashes(root, bundleHashes);
const report = { runId: run.id, generatedAt: new Date().toISOString(), hashes, bundleHashes,
  methodology: '20 updates in separate scheduling turns; callbacks deliberately held, then fully released. Counts only; no artificial latency speed ranking.', results };
await writeFile(path.join(run.results, 'backpressure.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
completeRun(run);
console.log(`Saved ${path.relative(root, run.results)}/backpressure.json`);
