import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const bench = fileURLToPath(new URL('./', import.meta.url));
const results = ['native', 'vue', 'solid'].map(framework => {
  const child = spawnSync(process.execPath, [`${bench}node-worker.mjs`, framework, '--stress'], {
    encoding: 'utf8', timeout: 30000,
  });
  if (child.status !== 0) throw new Error(child.stderr || child.error?.message);
  return JSON.parse(child.stdout);
});
const report = { generatedAt: new Date().toISOString(),
  methodology: '20 updates in separate scheduling turns; callbacks deliberately held, then fully released. Counts only; no artificial latency speed ranking.', results };
writeFileSync(`${bench}results/backpressure.json`, JSON.stringify(report, null, 2)+'\n');
console.log(JSON.stringify(report, null, 2));
