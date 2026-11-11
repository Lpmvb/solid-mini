import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const references = process.argv.slice(2);
assert.equal(references.length, 2, 'Pass immutable before and after TSX run ids');
assert(references.every(id => /^[a-z0-9-]+$/i.test(id)));
const run = runPaths(root, 'tsx-cost'); await reserveRun(run);
const result = { runId: run.id, layer: 'Node VM with synchronous mock callback, no WeChat rendering', pairs: [] };
const save = () => writeFile(path.join(run.results, 'comparison.json'), JSON.stringify(result, null, 2) + '\n');
try {
  const versions = await Promise.all(references.map(async (id, index) => {
    const directory = path.join(root, 'benchmarks/results/tsx-runs', id);
    const report = JSON.parse(await readFile(path.join(directory, 'tsx.json')));
    await verifyHashes(root, report.bundleHashes);
    return { id, label: index ? 'after' : 'before', directory, hashes: report.bundleHashes, sourceHashes: report.hashes };
  }));
  const common = ['benchmarks/tsx/list.tsx', 'package.json', 'package-lock.json',
    ...Object.keys(versions[0].sourceHashes).filter(file => file.startsWith('node_modules/'))];
  for (const file of common) {
    assert(versions[0].sourceHashes[file], `Missing input hash: ${file}`);
    assert.equal(versions[0].sourceHashes[file], versions[1].sourceHashes[file], `Changed fixture/dependency: ${file}`);
  }
  result.identicalFixtureAndDependencies = common;
  const fixture = 'artifacts/workloads/tsx/index.wxml';
  assert.equal(await readFile(path.join(versions[0].directory, fixture), 'utf8'),
    await readFile(path.join(versions[1].directory, fixture), 'utf8'), 'Template must be identical');
  result.sources = versions;
  result.inputs = await hashFiles(root, ['benchmarks/probe-tsx-cost.mjs', 'benchmarks/shared/tsx-worker.mjs', 'benchmarks/shared/evidence.mjs',
    ...versions.map(version => path.relative(root, path.join(version.directory, 'tsx.json')))]);
  // Alternate first position to reduce order/thermal bias. Every arm is a new process.
  for (let pair = 0; pair < 6; pair++) {
    const samples = [];
    for (const version of pair % 2 ? [...versions].reverse() : versions) {
      const args = ['benchmarks/shared/tsx-worker.mjs', path.join(version.directory, 'artifacts/workloads'), 'tsx', '1000'];
      if (version.label === 'after') args.push('leaves');
      const measured = JSON.parse(execFileSync(process.execPath, args, { cwd: root, encoding: 'utf8' }));
      samples.push({ label: version.label, ...measured });
    }
    result.pairs.push({ pair, samples }); await save();
  }
  const median = values => { const sorted = [...values].sort((a, b) => a - b); return (sorted[(sorted.length - 1) >> 1] + sorted[sorted.length >> 1]) / 2; };
  result.summary = versions.map(version => {
    const samples = result.pairs.flatMap(pair => pair.samples.filter(sample => sample.label === version.label).flatMap(sample => sample.samples));
    const times = samples.map(sample => sample.firstFrameMs).sort((a, b) => a - b);
    return { label: version.label, vms: samples.length, firstFrameMs: median(times), p10: times[Math.floor(times.length * .1)],
      p90: times[Math.floor(times.length * .9)], updateMs: median(samples.flatMap(sample => sample.updateMs)),
      initialBytes: median(samples.map(sample => sample.initialBytes)), updateBytes: median(samples.map(sample => sample.updateBytes)) };
  });
  for (const version of versions) await verifyHashes(root, version.hashes);
  await verifyHashes(root, result.inputs);
  result.state = 'passed'; await save(); completeRun(run);
  await writeFile(path.join(run.results, 'README.md'), `# TSX 初始化交错对照\n\n1000 行、相同 WXML、同一当前 worker；六对独立进程交替先后，每进程 4 次预热、16 个正式新 VM、每 VM 30 次更新。每侧 96 个正式 VM，校验首写一次、值与稀疏补丁，改后额外校验仅叶路径。\n\n${result.summary.map(row => `${row.label}: 首帧中位数 ${row.firstFrameMs.toFixed(3)} ms，p10–p90 ${row.p10.toFixed(3)}–${row.p90.toFixed(3)} ms；更新 ${row.updateMs.toFixed(3)} ms / ${row.updateBytes} B。`).join('\n\n')}\n\n[原始样本与封签](comparison.json)。含模块求值和同步 mock 编码，不含微信或设备；旧输入源码可漂移，但归档产物与来源报告在运行前后均核对哈希。\n`);
  console.log(JSON.stringify({ results: run.results, summary: result.summary }, null, 2));
} catch (error) { result.state = 'failed'; result.error = error.stack; await save(); failRun(run, error); throw error; }
