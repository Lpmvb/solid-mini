import assert from 'node:assert/strict';
import { cp, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { buildUpstreamTSX, helloWorldTSX } from './build-upstream-tsx.mjs';
import { exerciseUpstreamTSX } from './shared/upstream-tsx-vm.mjs';
import { hashFiles, verifyHashes, runPaths, reserveRun, completeRun, failRun } from './shared/evidence.mjs';
import { prepareWeChatProject } from './shared/wechat-evidence.mjs';

const root = process.cwd(), run = runPaths(root, 'upstream-tsx-preparation'); await reserveRun(run);
const result = { state: 'running', checks: [],
  limits: 'Offline production artifact VM conformance only. All seven histories, 48 model/rendered-prop checks, local component selections and disposal. Mock native callbacks and component lifetimes do not measure SDK, WXML layout, real navigation, simulator or device performance.' };
try {
  assert(!process.env.WECHAT_SKIP_BUILD && !process.env.WECHAT_CONNECT);
  result.project = await prepareWeChatProject(root, run, project => buildUpstreamTSX(project));
  result.inputs = await hashFiles(root, [...Object.keys(result.project.buildInputs),
    'benchmarks/prepare-upstream-tsx.mjs', 'benchmarks/tests/upstream-tsx.test.mjs']);
  for (const file of Object.keys(result.inputs)) {
    assert(!file.startsWith('..') && !path.isAbsolute(file));
    const target = path.join(run.results, 'sources', file); await mkdir(path.dirname(target), { recursive: true });
    await cp(path.join(root, file), target, { force: false, errorOnExist: true });
  }
  await mkdir(path.join(run.results, 'checks'));
  const contract = await exerciseUpstreamTSX(result.project.project, async row => {
    const file = `checks/${result.checks.length}-${row.case}-${row.step}.json`;
    await writeFile(path.join(run.results, file), JSON.stringify(row) + '\n');
    result.checks.push({ file, ...await hashFiles(run.results, [file]), rows: row.rows });
  });
  const { results, ...counts } = contract; result.contract = counts;
  result.helloWorld = await helloWorldTSX(path.join(run.results, 'hello-world'));
  await verifyHashes(root, result.inputs); await verifyHashes(path.join(run.results, 'sources'), result.inputs);
  await verifyHashes(result.project.project, result.project.projectHashes);
  await verifyHashes(path.join(run.results, 'artifacts'), result.project.projectHashes);
  for (const check of result.checks) await verifyHashes(run.results, { [check.file]: check[check.file] });
  result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
await writeFile(path.join(run.results, 'preparation.json'), JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify({ directory: run.results, state: result.state, contract: result.contract,
  helloWorld: result.helloWorld?.bytes, error: result.error }));
