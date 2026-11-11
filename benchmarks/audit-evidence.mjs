// Inventory evidence without rewriting measurements or treating absent hashes as a match.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { completeRun, failRun, reserveRun, runPaths } from './shared/evidence.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const primaryReports = new Set(['node.json', 'backpressure.json', 'costs.json', 'density.json',
  'optimization.json', 'projection.json', 'public-list.json', 'scaling.json', 'results.json',
  'batch-list.json', 'column-list.json', 'window-list.json', 'encoding.json', 'resources.json', 'size.json', 'startup.json',
  'wechat.json', 'wechat-probe.json', 'wechat-attempt.json', 'witness-probe.json', 'tsx.json']);

function category(file) {
  if (file.startsWith('src/')) return 'runtime';
  if (file.includes('/adapters/') || file.includes('/experimental/')) return 'adapter';
  if (file.includes('/templates/') || file.endsWith('/workloads.mjs') || file === 'package-lock.json') return 'workload-or-dependency';
  if (file === 'package.json') return 'manifest';
  return 'harness';
}

async function bytesAt(directory, file) {
  try { return await readFile(path.resolve(directory, file)); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}

function observe(observed, file, hash) {
  if (observed.has(file)) assert.equal(hash, observed.get(file), `Input changed during inventory: ${file}`);
  observed.set(file, hash);
}

export async function auditReport(directory, file, observed = new Map()) {
  const bytes = await bytesAt(directory, file);
  assert(bytes, `Missing report: ${file}`);
  const report = JSON.parse(bytes);
  observe(observed, file, sha256(bytes));
  async function inspect(hashes, group) {
    const entries = [];
    for (const [input, recorded] of Object.entries(hashes ?? {})) {
      const currentBytes = await bytesAt(directory, input);
      const current = currentBytes === null ? null : sha256(currentBytes);
      observe(observed, input, current);
      entries.push({ file: input, category: group === 'inputs' ? category(input) : group, recorded, current,
        state: current === null ? 'missing' : recorded == null ? 'not recorded' : current === recorded ? 'match' : 'drift' });
    }
    return entries;
  }
  const inputs = await inspect(report.hashes ?? report.projectEvidence?.buildInputs, 'inputs');
  const comparisonInputs = await inspect(report.inputHashes, 'comparison-input');
  const artifacts = await inspect(report.bundleHashes ?? report.projectEvidence?.bundleHashes, 'artifact');
  // Older reports list { file, sha256 } entries; newer ones store a file-to-hash map.
  const screenshots = await inspect(Object.fromEntries(Array.isArray(report.screenshots)
    ? report.screenshots.map(entry => [path.join(path.dirname(file), entry.file),
      entry.sha256 ?? entry.hashes?.[entry.file] ?? entry[entry.file]])
    : Object.entries(report.screenshots ?? {}).map(([name, hash]) => [path.join(path.dirname(file), name), hash])), 'screenshot');
  const references = [];
  // Old comparisons predate inputHashes. Preserve the linked inputs as explicit references.
  for (const name of ['baseline', 'optimized', 'baselineSource']) {
    const reference = report.evidence?.[name];
    if (!reference) continue;
    const target = path.normalize(path.join(path.dirname(file), reference));
    const value = await bytesAt(directory, target);
    const hash = value === null ? null : sha256(value);
    observe(observed, target, hash);
    references.push({ role: name, file: target, currentSha256: hash });
  }
  const isRun = file.split(path.sep).some(part => part.endsWith('-runs'));
  const metadataFile = path.join(path.dirname(file), 'run.json');
  const metadataBytes = isRun ? await bytesAt(directory, metadataFile) : null;
  const metadata = metadataBytes ? JSON.parse(metadataBytes) : null;
  if (metadataBytes) observe(observed, metadataFile, sha256(metadataBytes));
  return { file, sha256: sha256(bytes), storage: isRun ? 'run' : 'archive', runId: report.runId ?? metadata?.runId ?? null,
    runState: metadata?.state ?? null, measurementState: report.state ?? null, generatedAt: report.generatedAt ?? null,
    layer: report.layer ?? report.purpose ?? report.control ?? null,
    inputStatus: !inputs.length ? 'not recorded' : inputs.every(entry => entry.state === 'match') ? 'recorded inputs match' : 'recorded inputs drift',
    comparisonOnly: comparisonInputs.length > 0 || references.length > 0,
    inputs, comparisonInputs, references, artifacts, screenshots };
}

async function reportFiles(directory, projectRoot) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map(entry => {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory() && entry.name !== 'artifacts' && entry.name !== 'evidence-audit-runs') return reportFiles(file, projectRoot);
    return entry.isFile() && (primaryReports.has(entry.name) || entry.name === 'run.json')
      ? [path.relative(projectRoot, file)] : [];
  }));
  return nested.flat().sort();
}

export async function auditInventory(directory, observed = new Map()) {
  const files = await reportFiles(path.join(directory, 'benchmarks/results'), directory);
  const reports = [];
  const runs = [];
  for (const file of files) {
    if (path.basename(file) === 'run.json') {
      const bytes = await readFile(path.join(directory, file));
      observe(observed, file, sha256(bytes));
      runs.push({ file, ...JSON.parse(bytes) });
    } else reports.push(await auditReport(directory, file, observed));
  }
  return { reports, runs };
}

async function main() {
  const run = runPaths(root, 'evidence-audit');
  await reserveRun(run);
  try {
    const observed = new Map();
    for (const file of ['benchmarks/audit-evidence.mjs', 'benchmarks/shared/evidence.mjs']) {
      observed.set(file, sha256(await readFile(path.join(root, file))));
    }
    const { reports, runs } = await auditInventory(root, observed);
    for (const [file, expected] of observed) {
      const bytes = await bytesAt(root, file);
      assert.equal(bytes === null ? null : sha256(bytes), expected, `Evidence changed during inventory: ${file}`);
    }
    const snapshot = { runId: run.id, generatedAt: new Date().toISOString(),
      commit: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
      dirty: Boolean(execFileSync('git', ['status', '--porcelain', '--', '.', ':!benchmarks/results/evidence-audit-runs/**'],
        { cwd: root, encoding: 'utf8' }).trim()),
      purpose: 'Provenance inventory only; no measurements, no current-performance claims',
      observedHashes: Object.fromEntries(observed), reports, runs };
    const lines = ['# 基准证据现状核对', '', `核对于 ${snapshot.generatedAt}，HEAD \`${snapshot.commit}\`，工作树 ${snapshot.dirty ? '有未提交改动' : '干净'}。`, '',
      '这是一份哈希与文件可用性的快照，不是复测。输入匹配只覆盖报告记录的文件；没有哈希不等于没有漂移。历史耗时不重新标记为当前结果。', '',
      '| 报告 | 来源 / 运行状态 | 输入覆盖 | 漂移或缺失输入 | 产物可用性 | 截图可用性 |',
      '| --- | --- | --- | --- | --- | --- |'];
    for (const report of reports) {
      const drift = report.inputs.filter(entry => entry.state !== 'match');
      const artifacts = report.artifacts;
      const screenshots = report.screenshots;
      lines.push(`| [${path.relative(path.join(root, 'benchmarks/results'), path.join(root, report.file))}](${path.relative(run.results, path.join(root, report.file))}) | ${report.storage}${report.runState ? ` / ${report.runState}` : ''}${report.comparisonOnly ? ' / 比较摘要' : ''} | ${report.inputs.length}，${report.inputStatus} | ${drift.map(entry => `\`${entry.file}\``).join('、') || (report.inputs.length ? '无已记录漂移' : '未知')} | ${artifacts.length ? `${artifacts.filter(entry => entry.state === 'match').length}/${artifacts.length} 哈希匹配` : '未记录'} | ${screenshots.length ? `${screenshots.filter(entry => entry.state === 'match').length}/${screenshots.length} 哈希匹配` : '未记录'} |`);
    }
    lines.push('', '## 未完成运行', '');
    const unfinished = runs.filter(item => item.state !== 'complete');
    lines.push(...(unfinished.length ? unfinished.map(item =>
      `- [${item.runId}](${path.relative(run.results, path.join(root, item.file))})：${item.state}，${item.error?.split('\n')[0] ?? '未记录原因'}。`)
      : ['已发现的运行元数据中没有未完成项。旧运行缺少元数据时状态仍为未知。']));
    lines.push('', '原始数据、当前哈希、输入分类、产物与截图状态、比较引用及失败运行元数据见 [audit.json](audit.json)。',
      '复跑：`npm run benchmark:audit`。每次另建运行目录，不改写测量、旧摘要或旧核对。', '');
    await writeFile(path.join(run.results, 'audit.json'), JSON.stringify(snapshot, null, 2) + '\n', { flag: 'wx' });
    await writeFile(path.join(run.results, 'README.md'), lines.join('\n'), { flag: 'wx' });
    completeRun(run);
    console.log(`Saved ${path.relative(root, run.results)}/README.md`);
  } catch (error) { failRun(run, error); throw error; }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
