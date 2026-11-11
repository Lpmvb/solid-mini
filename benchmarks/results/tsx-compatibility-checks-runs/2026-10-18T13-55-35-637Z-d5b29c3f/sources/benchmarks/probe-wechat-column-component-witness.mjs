// Diagnostic only: this runner measures when a freshly created row component's
// own view node becomes selectable, so a witness failure can be attributed to
// the view layer instead of guessed at. It is not a performance measurement and
// its numbers must never be read as one.
import { rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { buildColumnComponentProject } from './build-wechat-column-component.mjs';
import { bounded, call, callBounded, navigate } from './wechat-appservice.mjs';
import { launchOrConnectWeChat } from './shared/wechat-launch.mjs';
import { componentArms, componentFixture, componentSteps, componentStructureSteps } from './shared/wechat-component.mjs';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';
import { prepareWeChatProject, verifyWeChatBuild } from './shared/wechat-evidence.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const run = runPaths(root, 'wechat-column-component-probe');
await reserveRun(run);
const result = { runId: run.id, generatedAt: new Date().toISOString(), state: 'running',
  scans: [], diagnosticSteps: [], exceptions: [], console: [] };
const arms = process.env.WECHAT_COMPONENT_PROBE_ARMS?.split(',') ?? ['split-component-scalar', 'flat-component'];
// A full-step replay of a slow arm can outlast any useful budget, so the probe
// can be narrowed to the install of each requested size. The narrowing is
// recorded with the numbers: an install-only diagnostic never stands in for the
// per-step replay it skipped.
const probeSteps = process.env.WECHAT_COMPONENT_PROBE_STEPS ?? 'all';
// Same reason as the runner: a component arm's own work can outlast the shared
// 60 s default, and the diagnostic must not mistake that for a hang.
const stepBudgetMs = Number(process.env.WECHAT_COLUMN_COMPONENT_STEP_MS ?? 300000);
// The runner's own component barrier default can hide a slow-but-progressing
// install behind a timeout, so a scaling diagnostic states its budget and
// seals it into the same archive as the numbers it produced.
const settleBudgetMs = Number(process.env.WECHAT_COLUMN_COMPONENT_SETTLE_MS ?? 45000);
const checkpoint = async phase => {
  result.phase = phase;
  await writeFile(path.join(run.results, 'progress.json'), JSON.stringify(result, null, 2) + '\n');
};
let mini;
try {
  if (!arms.length || arms.some(name => !componentArms.some(arm => arm.component && arm.name === name))) {
    throw new TypeError('Witness probe requires known component arms');
  }
  if (!['all', 'install'].includes(probeSteps)) {
    throw new TypeError('WECHAT_COMPONENT_PROBE_STEPS must be "all" or "install"');
  }
  if (!Number.isFinite(stepBudgetMs) || stepBudgetMs < 60000) {
    throw new TypeError('WECHAT_COLUMN_COMPONENT_STEP_MS must be at least the shared 60000 ms default');
  }
  if (!Number.isFinite(settleBudgetMs) || settleBudgetMs < 45000) {
    throw new TypeError('WECHAT_COLUMN_COMPONENT_SETTLE_MS must be at least the 45000 ms default');
  }
  result.arms = arms;
  result.probeSteps = probeSteps;
  result.stepBudgetMs = stepBudgetMs;
  result.settleBudgetMs = settleBudgetMs;
  const evidence = await prepareWeChatProject(root, run, buildColumnComponentProject);
  result.projectEvidence = evidence;
  result.hashes = { ...evidence.buildInputs,
    ...await hashFiles(root, ['benchmarks/probe-wechat-column-component-witness.mjs']) };
  result.bundleHashes = evidence.bundleHashes;
  console.log(`Witness probe ${run.id}\nProject ${evidence.project}`);
  const launched = await launchOrConnectWeChat({
    project: evidence.project, port: Number(process.env.WECHAT_COLUMN_COMPONENT_PORT ?? 9532),
    timeout: 120000, probeTimeout: 15000,
  }, { buildId: evidence.buildId });
  mini = launched.mini;
  mini.on('exception', event => result.exceptions.push({ at: Date.now(), event }));
  mini.on('console', event => result.console.push({ at: Date.now(), event }));
  result.launch = { method: launched.method, port: launched.port };
  await verifyWeChatBuild(mini, evidence.buildId, bounded);
  // One scan answers the questions a witness failure raises: how many instances
  // the page scope holds, whether their own query finds a row node at all, and
  // whether the ids those nodes carry cover the props array the page holds.
  const scan = label => bounded(mini.evaluate(source => {
    const page = getCurrentPages().slice(-1)[0];
    const instances = [...page.__componentInstances];
    const props = page.data.componentRows ?? [];
    return Promise.all(instances.map(instance => instance.witness())).then(entries => {
      const ids = entries.map(entry => entry.row?.dataset?.id);
      const counts = new Map();
      for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
      const present = new Set(ids);
      const rendered = page.data.windowVisible === false ? [] : props;
      const missing = rendered.map(entry => (entry.row ?? entry.meta ?? entry.hot).id).filter(id => !present.has(id));
      const duplicated = [...counts].filter(([, count]) => count > 1).map(([id]) => id);
      return { label: source, at: Date.now(), instances: instances.length, props: props.length,
        rendered: rendered.length,
        visible: page.data.windowVisible, stats: page.__componentStats(),
        noNode: entries.filter(entry => !entry.row).length,
        noDataset: entries.filter(entry => !entry.row?.dataset).length,
        emptyId: ids.filter(id => id === undefined || id === null || id === '').length,
        distinct: counts.size, duplicateCount: duplicated.length, duplicates: duplicated.slice(0, 6),
        missingCount: missing.length, missing: missing.slice(0, 6),
        idPrefix: ids.findIndex(id => typeof id !== 'number'), head: ids.slice(0, 4), tail: ids.slice(-4) };
    });
  }, label), `Component witness scan ${label}`, stepBudgetMs);
  const install = async n => {
    const started = Date.now();
    await checkpoint({ ...result.phase, n, step: 'install', operation: 'windowMeasure' });
    const trace = await callBounded(mini, 'windowMeasure', stepBudgetMs, componentFixture(n), true);
    // The probe records its own wall clock per step so a scaling question can
    // be answered without reading the diagnostic's timing as a measurement.
    const elapsedMs = Date.now() - started;
    result.diagnosticSteps.push({ arm: result.phase.arm, n, step: 'install', elapsedMs, trace });
    await checkpoint({ ...result.phase, n, step: 'install', elapsedMs });
  };
  const step = async (label, operation) => {
    const started = Date.now();
    await checkpoint({ ...result.phase, step: label, operation: 'windowMeasure' });
    const trace = await callBounded(mini, 'windowMeasure', stepBudgetMs, operation);
    const elapsedMs = Date.now() - started;
    result.diagnosticSteps.push({ arm: result.phase.arm, n: result.phase.n, step: label, elapsedMs, trace });
    await checkpoint({ ...result.phase, step: label, elapsedMs });
    await capture(label);
  };
  const capture = async label => {
    await checkpoint({ ...result.phase, step: label, operation: 'witness' });
    const entry = await scan(label);
    result.scans.push(entry);
    console.log(JSON.stringify(entry));
  };
  const sizes = (process.env.WECHAT_COMPONENT_PROBE_SIZES ?? '100,1000,5000').split(',').map(Number);
  if (!sizes.length || sizes.some(size => !Number.isInteger(size) || size < 1)) {
    throw new TypeError('WECHAT_COMPONENT_PROBE_SIZES must list positive integers');
  }
  result.sizes = sizes;
  // The probe replays the runner's own sequence for the failing arm: the 100-row
  // cell with its five structural steps, then each requested size, so a lost
  // witness can be pinned to one step instead of one cell.
  for (const arm of arms) {
    await checkpoint({ arm, operation: 'navigate' });
    await navigate(mini, `/pages/${arm}/index`);
    for (const size of sizes) {
      await install(size);
      await capture(`${arm}/${size}/install`);
      if (probeSteps === 'install') continue;
      for (const entry of componentSteps(size)) await step(`${arm}/${size}/${entry.id}`, entry.operation);
      if (size === 100) {
        for (const entry of componentStructureSteps(size)) {
          await step(`${arm}/${size}/structure-${entry.id}`, entry.operation);
        }
      }
    }
  }
  await verifyHashes(root, result.hashes);
  await verifyHashes(root, evidence.bundleHashes);
  await verifyHashes(evidence.project, evidence.projectHashes);
  result.state = 'complete';
  await writeFile(path.join(run.results, 'witness-probe.json'), JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
  await rm(path.join(run.results, 'progress.json'), { force: true });
  completeRun(run, { project: evidence.project });
} catch (error) {
  result.state = 'failed';
  result.error = error.stack ?? String(error);
  await writeFile(path.join(run.results, 'witness-probe.json'), JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
  failRun(run, error);
  throw error;
} finally {
  mini?.disconnect();
}
