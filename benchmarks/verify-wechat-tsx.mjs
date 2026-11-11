import assert from 'node:assert/strict';
import { cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { buildPage } from '../compiler/index.mjs';
import { bounded } from './wechat-appservice.mjs';
import { openWeChatProject, runWeChatCli } from './shared/wechat-launch.mjs';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';
import { verifyTasks } from './shared/tsx-tasks.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const { values } = parseArgs({ options: {
  'previous-project': { type: 'string' }, 'previous-build': { type: 'string' },
  port: { type: 'string', default: '9573' },
  'resume-run': { type: 'string' },
  example: { type: 'string', default: 'counter' },
} });
assert(['counter', 'tasks'].includes(values.example), 'Unknown example');
const example = values.example === 'tasks' ? 'examples/tsx-tasks/src' : 'examples/tsx/src';
assert(values['previous-project'] && values['previous-build'], 'Provide the currently open project and its build ID');
const port = Number(values.port);
assert(Number.isInteger(port) && port > 0 && port < 65536, 'Invalid port');
const previous = path.resolve(values['previous-project']);
const run = runPaths(root, 'wechat-tsx');
await reserveRun(run);
const evidence = { purpose: 'TSX semantic verification, not a performance benchmark or physical input test',
  port, project: path.join(run.generated, 'project'), previous,
  buildId: `tsx-${run.id}`, events: [], checks: [], exceptions: [] };
const save = () => writeFile(path.join(run.results, 'verification.json'), JSON.stringify(evidence, null, 2) + '\n');
let mini;
try {
  const inputs = ['compiler/index.mjs', 'src/renderer.ts', 'src/runtime.ts', 'src/binding.ts', 'src/bridge.ts',
    'src/json.ts', 'src/list.ts', 'package-lock.json', 'benchmarks/verify-wechat-tsx.mjs',
    'benchmarks/shared/wechat-launch.mjs', 'benchmarks/wechat-appservice.mjs',
    'benchmarks/shared/tsx-tasks.mjs', `${example}/index.tsx`,
    `${example}/${values.example === 'tasks' ? 'Task' : 'Counter'}.tsx`,
    `${example}/app.json`, `${example}/app.wxss`, `${example}/index.wxss`];
  evidence.inputs = await hashFiles(root, inputs);
  if (values['resume-run']) {
    assert(/^[a-z0-9-]+$/i.test(values['resume-run']), 'Invalid source run');
    const source = path.join(root, 'benchmarks/results/wechat-tsx-runs', values['resume-run'], 'verification.json');
    const original = JSON.parse(await readFile(source));
    assert.equal(original.previous, previous);
    assert.equal(original.before, values['previous-build']);
    assert.equal(original.port, port);
    // Verifier-only corrections can reconnect to sealed application artifacts.
    // Application inputs, dependencies and artifact hashes must still match.
    const { ['benchmarks/verify-wechat-tsx.mjs']: oldVerifier,
      ['benchmarks/shared/tsx-tasks.mjs']: oldTaskVerifier, ...application } = original.inputs;
    await verifyHashes(root, application);
    Object.assign(evidence, { project: original.project, buildId: original.buildId,
      artifacts: original.artifacts, runtimeInputs: original.runtimeInputs,
      resumedFrom: await hashFiles(root, [path.relative(root, source)]), oldVerifier, oldTaskVerifier,
      before: original.before });
    await verifyHashes(evidence.project, evidence.artifacts);
    for (const file of Object.keys(evidence.artifacts)) {
      const destination = path.join(run.results, 'artifacts', file);
      await mkdir(path.dirname(destination), { recursive: true });
      await cp(path.join(evidence.project, file), destination, { errorOnExist: true });
    }
    mini = await openWeChatProject({ project: evidence.project, port, buildId: evidence.buildId, open: false });
    evidence.events.push({ action: 'connect unchanged TSX project; no rebuild or relaunch' });
  } else {
  const program = path.join(evidence.project, 'miniprogram');
  await mkdir(program, { recursive: true });
  const built = await buildPage({ entry: path.join(root, example, 'index.tsx'),
    outdir: path.join(program, 'pages/index') });
  evidence.runtimeInputs = built.runtimeInputs;
  await writeFile(path.join(program, 'app.js'), `App({__benchmarkBuild:${JSON.stringify(evidence.buildId)}});\n`);
  for (const filename of ['app.json', 'app.wxss']) {
    await cp(path.join(root, example, filename), path.join(program, filename));
  }
  await cp(path.join(root, example, 'index.wxss'), path.join(program, 'pages/index/index.wxss'));
  const config = JSON.parse(await readFile(path.join(root, 'benchmarks/wechat/project.config.json')));
  await writeFile(path.join(evidence.project, 'project.config.json'), JSON.stringify({
    appid: config.appid, projectname: `solid-tsx-${run.id}`, compileType: 'miniprogram',
    miniprogramRoot: 'miniprogram/', libVersion: '3.16.2', setting: { es6: true },
  }, null, 2));
  const files = (await readdir(evidence.project, { recursive: true, withFileTypes: true }))
    .filter(entry => entry.isFile()).map(entry => path.relative(evidence.project, path.join(entry.parentPath, entry.name)));
  evidence.artifacts = await hashFiles(evidence.project, files);
  await cp(evidence.project, path.join(run.results, 'artifacts'), { recursive: true, errorOnExist: true });
  await save();

  // This is an intentional test-project switch on the same port. Never use it
  // as compiler recovery, and never close a window whose identity differs.
  mini = await openWeChatProject({ project: previous, port, buildId: values['previous-build'], open: false });
  evidence.before = await bounded(mini.evaluate(() => getApp().__benchmarkBuild), 'Read previous identity');
  mini.disconnect(); mini = undefined;
  evidence.events.push({ action: 'close previous once', output: await runWeChatCli(['close', '--project', previous], 'Close previous test project') });
  await save();
  console.log(`Launching sealed TSX project on ${port}: ${run.id}`);
  evidence.events.push({ action: 'open TSX once', output: await runWeChatCli(['auto', '--project', evidence.project,
    '--auto-port', String(port), '--trust-project'], 'Open TSX test project') });
  await save();
  mini = await openWeChatProject({ project: evidence.project, port, buildId: evidence.buildId, open: false });
  }
  mini.on('exception', error => evidence.exceptions.push(error));
  if (values.example === 'tasks') {
    await verifyTasks(mini, run, evidence, save);
  } else {
  async function witness(label, expected) {
    for (let attempt = 0; attempt < 50; attempt++) {
      const nodes = await bounded(mini.evaluate(() => new Promise(resolve => {
        const query = wx.createSelectorQuery();
        query.selectAll('#count, #step, #empty, #increment, #toggle, #step-up, #reset, #groups')
          .fields({ id: true, dataset: true, rect: true });
        query.exec(result => resolve(result[0]));
      })), `Native WXML query: ${label}`);
      evidence.pending = { label, nodes };
      const byId = Object.fromEntries(nodes.map(node => [node.id, node]));
      if (Object.entries(expected).every(([id, value]) => value === null ? !byId[id]
        : byId[id] && Number(byId[id].dataset.value) === value)) {
        for (const node of nodes) assert(node.right > node.left && node.bottom > node.top, `Invisible native node ${node.id}`);
        evidence.checks.push({ label, expected, nodes }); delete evidence.pending;
        await save(); return byId;
      }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw new Error(`Native WXML did not reach ${label}`);
  }
  async function dispatch(dataset) {
    await bounded(mini.evaluate(dataset => {
      getCurrentPages().slice(-1)[0].__sm_event({ type: 'tap', currentTarget: { dataset }, detail: {} });
    }, dataset), 'Dispatch handler with native WXML dataset');
  }
  let nodes = await witness('initial', { count: 0, step: 1, groups: 0, empty: null });
  await bounded(mini.screenshot({ path: path.join(run.results, 'preview.png') }), 'Capture example preview');
  evidence.screenshots = await hashFiles(run.results, ['preview.png']);
  const stale = nodes.increment.dataset;
  await dispatch(stale);
  nodes = await witness('increment', { count: 1, step: 1 });
  await dispatch(nodes['step-up'].dataset);
  nodes = await witness('reactive props', { count: 1, step: 2 });
  await dispatch(nodes.increment.dataset);
  nodes = await witness('updated event closure', { count: 3, step: 2 });
  for (let i = 0; i < 4; i++) await dispatch(nodes.increment.dataset);
  nodes = await witness('derived groups', { count: 11, step: 2, groups: 1 });
  await dispatch(nodes.reset.dataset);
  nodes = await witness('reset keeps props', { count: 0, step: 2, groups: 0 });
  await dispatch(nodes.toggle.dataset);
  nodes = await witness('Show removed native subtree', { count: null, step: null, increment: null });
  assert(nodes.empty, 'Missing native fallback');
  await dispatch(nodes.toggle.dataset);
  nodes = await witness('Show remounted fresh state', { count: 0, step: 2, empty: null });
  assert.notEqual(nodes.increment.dataset.smTap, stale.smTap, 'Reused stale event ID');
  await dispatch(stale);
  await witness('old handler remains inactive', { count: 0, step: 2 });
  }
  assert.deepEqual(evidence.exceptions, []);
  await verifyHashes(root, evidence.inputs);
  await verifyHashes(evidence.project, evidence.artifacts);
  await verifyHashes(path.join(run.results, 'artifacts'), evidence.artifacts);
  await verifyHashes(run.results, evidence.screenshots);
  mini.disconnect(); mini = undefined;
  evidence.events.push({ action: 'close verified TSX once', output: await runWeChatCli(['close', '--project', evidence.project], 'Close verified TSX project') });
  await save();
  evidence.events.push({ action: 'restore previous once', output: await runWeChatCli(['auto', '--project', previous,
    '--auto-port', String(port), '--trust-project'], 'Restore previous test project') });
  mini = await openWeChatProject({ project: previous, port, buildId: values['previous-build'], open: false });
  evidence.after = await bounded(mini.evaluate(() => getApp().__benchmarkBuild), 'Verify restored identity');
  evidence.state = 'passed'; await save();
  completeRun(run, { checks: evidence.checks.length, buildId: evidence.buildId });
  console.log(`Passed ${evidence.checks.length} native WXML checks; restored previous project. Evidence: ${path.relative(root, run.results)}`);
} catch (error) {
  evidence.state = 'failed'; evidence.error = error.stack ?? String(error);
  await save(); failRun(run, error);
  console.error(`Failed; project left for diagnosis, no compiler retry: ${path.relative(root, run.results)}`);
  throw error;
} finally { mini?.disconnect(); }
