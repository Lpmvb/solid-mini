import assert from 'node:assert/strict';
import { cp, mkdtemp, mkdir, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { completeRun, hashFiles, openRun, reserveRun, runPaths } from '../shared/evidence.mjs';
import { validateComparison } from '../shared/comparison.mjs';
import { prepareWeChatProject, sealWeChatProject, verifyWeChatBuild } from '../shared/wechat-evidence.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
async function temporary(t) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'solid-mini-evidence-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  return directory;
}
async function fixture(t) {
  const directory = await temporary(t);
  for (const name of ['src', 'benchmarks']) {
    await cp(path.join(root, name), path.join(directory, name), { recursive: true,
      filter: file => !['.generated', 'results'].includes(path.basename(file)) });
  }
  for (const name of ['package.json', 'package-lock.json']) await cp(path.join(root, name), path.join(directory, name));
  await symlink(path.join(root, 'node_modules'), path.join(directory, 'node_modules'));
  await writeFile(path.join(directory, 'benchmarks/wechat/project.config.json'), '{"appid":"touristappid","libVersion":"3.16.2"}');
  const stub = path.join(directory, 'benchmarks/tests/fixtures/automator.mjs');
  const launchStub = path.join(directory, 'benchmarks/tests/fixtures/startup-launch.mjs');
  await writeFile(launchStub, `
    export {launchOrConnectWeChat} from '../../shared/wechat-launch.mjs';
    export async function closeWeChatProject() { return {closed:true}; }
  `);
  await writeFile(path.join(directory, 'loader.mjs'), `
    export async function resolve(specifier, context, next) {
      if(specifier === 'miniprogram-automator')
        return {url: ${JSON.stringify(new URL(`file://${stub}`).href)}, shortCircuit: true};
      if(specifier === './shared/wechat-launch.mjs' && context.parentURL?.endsWith('/run-wechat-startup.mjs'))
        return {url: ${JSON.stringify(new URL(`file://${launchStub}`).href)}, shortCircuit: true};
      return next(specifier, context);
    }`);
  await writeFile(path.join(directory, 'register.mjs'), "import {register} from 'node:module'; register('./loader.mjs', import.meta.url);");
  return directory;
}
function command(directory, script, env = {}, args = []) {
  const inherited = Object.fromEntries(Object.entries(process.env)
    .filter(([key]) => !key.startsWith('WECHAT_') && !key.startsWith('STUB_') && key !== 'NODE_OPTIONS'));
  return spawnSync(process.execPath, ['--import', path.join(directory, 'register.mjs'),
    path.join(directory, 'benchmarks', script), ...args], {
    cwd: directory, encoding: 'utf8', timeout: 30000,
    env: { ...inherited, STUB_STATE_FILE: path.join(directory, 'stub-state.json'), ...env },
  });
}
async function runs(directory, kind) {
  const parent = path.join(directory, 'benchmarks/results', `${kind}-runs`);
  return (await readdir(parent)).sort().map(id => ({ id, directory: path.join(parent, id) }));
}
const json = async file => JSON.parse(await readFile(file));
const successful = result => assert.equal(result.status, 0, result.stderr || result.error?.stack || result.stdout);

test('reserved run ids cannot be reused and completion is read without modifying evidence', async t => {
  const directory = await temporary(t);
  const run = runPaths(directory, 'fixture', 'one');
  const listenersBefore = ['SIGINT', 'SIGTERM', 'SIGHUP'].map(signal => process.listenerCount(signal));
  await reserveRun(run);
  await writeFile(path.join(run.results, 'evidence.txt'), 'original');
  completeRun(run);
  assert.deepEqual(['SIGINT', 'SIGTERM', 'SIGHUP'].map(signal => process.listenerCount(signal)), listenersBefore,
    'A finished run must release its interrupt handlers');
  assert.throws(() => completeRun(run), /finished run cannot be finished again/);
  const before = await hashFiles(directory, ['benchmarks/results/fixture-runs/one/run.json',
    'benchmarks/results/fixture-runs/one/evidence.txt']);
  await assert.rejects(reserveRun(runPaths(directory, 'fixture', 'one')), { code: 'EEXIST' });
  assert.equal((await openRun(directory, 'fixture', 'one')).metadata.state, 'complete');
  assert.deepEqual(await hashFiles(directory, Object.keys(before)), before);
  assert.throws(() => runPaths(directory, '../escape'));
});

test('uncaught and normal unfinished exits leave failed metadata; completed runs stay complete', async t => {
  const directory = await temporary(t);
  for (const [id, body, status] of [['crash', 'throw new Error("fixture crash")', 1],
    ['unfinished', '', 0], ['finished', 'completeRun(run)', 0]]) {
    const child = spawnSync(process.execPath, ['--input-type=module', '-e', `
      import {reserveRun, runPaths, completeRun} from ${JSON.stringify(new URL('../shared/evidence.mjs', import.meta.url).href)};
      const run=runPaths(${JSON.stringify(directory)}, 'fixture', '${id}');
      await reserveRun(run); ${body};
    `], { encoding: 'utf8' });
    assert.equal(child.status, status);
    const record = await json(path.join(directory, 'benchmarks/results/fixture-runs', id, 'run.json'));
    assert.equal(record.state, id === 'finished' ? 'complete' : 'failed');
    if (id === 'crash') assert.match(record.error, /fixture crash/);
  }
});

test('interrupted processes record each supported signal and completed runs stay complete', { timeout: 10000 }, async t => {
  const directory = await temporary(t);
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
    const id = signal.toLowerCase();
    const child = spawn(process.execPath, ['--input-type=module', '-e', `
      import {reserveRun, runPaths, completeRun} from ${JSON.stringify(new URL('../shared/evidence.mjs', import.meta.url).href)};
      const finished = runPaths(${JSON.stringify(directory)}, 'fixture', '${id}-complete');
      await reserveRun(finished);
      completeRun(finished);
      await reserveRun(runPaths(${JSON.stringify(directory)}, 'fixture', '${id}'));
      await reserveRun(runPaths(${JSON.stringify(directory)}, 'fixture', '${id}-second'));
      console.log('reserved');
      setInterval(() => {}, 1000);
    `], { stdio: ['ignore', 'pipe', 'inherit'] });
    t.after(() => child.kill('SIGKILL'));
    const reserved = new Promise((resolve, reject) => {
      child.on('error', reject);
      child.on('exit', (code, endedSignal) => reject(new Error(`Child exited early: ${code ?? endedSignal}`)));
      child.stdout.on('data', chunk => { if (chunk.includes('reserved')) resolve(); });
    });
    await reserved;
    const completedFile = path.join(directory, 'benchmarks/results/fixture-runs', `${id}-complete`, 'run.json');
    const completedBytes = await readFile(completedFile, 'utf8');
    const exited = new Promise(resolve => child.on('exit', (code, endedSignal) => resolve({ code, signal: endedSignal })));
    child.kill(signal);
    const ended = await exited;
    assert.equal(ended.signal, signal, 'Signal metadata must not change how the process dies');
    for (const runId of [id, `${id}-second`]) {
      const record = await json(path.join(directory, 'benchmarks/results/fixture-runs', runId, 'run.json'));
      assert.equal(record.state, 'failed');
      assert.equal(record.signal, signal);
      assert.equal(record.error, `Terminated by ${signal}`);
      assert.ok(record.finishedAt);
      assert.equal(record.exitCode, undefined);
    }
    assert.equal(await readFile(completedFile, 'utf8'), completedBytes);
  }
});

test('strict comparisons reject changes to environment, methods, provenance coverage, scenarios and harness', () => {
  const before = { environment: { node: 'fixture' }, versions: { signals: 'fixture' }, methodology: { samples: 15 },
    hashes: { 'src/runtime.ts': 'before', harness: 'same' }, summary: [{ id: 'one' }] };
  const after = structuredClone(before);
  after.hashes['src/runtime.ts'] = 'after';
  validateComparison(before, after);
  for (const mutate of [value => { value.environment.node = 'other'; },
    value => { value.methodology.samples = 1; }, value => { value.versions.signals = 'other'; },
    value => { value.hashes.harness = 'different'; }, value => { delete value.hashes.harness; },
    value => { value.hashes['src/runtime.ts'] = 'before'; }, value => { value.summary[0].id = 'other'; }]) {
    const invalid = structuredClone(after);
    mutate(invalid);
    assert.throws(() => validateComparison(before, invalid));
  }
});

test('artifact snapshots are independent and a wrong live build or changed build input is refused', async t => {
  const directory = await temporary(t);
  const run = runPaths(directory, 'fixture');
  await reserveRun(run);
  await writeFile(path.join(directory, 'input.txt'), 'before');
  const evidence = await prepareWeChatProject(directory, run, async project => {
    await mkdir(path.join(project, 'miniprogram'), { recursive: true });
    await writeFile(path.join(project, 'miniprogram/app.json'), '{}');
    await sealWeChatProject(directory, project, await hashFiles(directory, ['input.txt']));
  });
  const snapshotFile = Object.keys(evidence.bundleHashes).find(file => file.endsWith('app.json'));
  assert(snapshotFile.startsWith(path.relative(directory, run.results) + path.sep));
  await writeFile(path.join(evidence.project, 'miniprogram/app.json'), '{"changed":true}');
  assert.equal(await readFile(path.join(directory, snapshotFile), 'utf8'), '{}');
  await verifyWeChatBuild({ evaluate: async () => evidence.buildId }, evidence.buildId, promise => promise);
  await assert.rejects(verifyWeChatBuild({ evaluate: async () => 'other' }, evidence.buildId, promise => promise));
  completeRun(run);
});

test('all WeChat measurement entries save failed runs without changing archived files', async t => {
  const directory = await fixture(t);
  const sentinel = 'benchmarks/results/wechat-render/results.json';
  await mkdir(path.dirname(path.join(directory, sentinel)), { recursive: true });
  await writeFile(path.join(directory, sentinel), '{"archived":true}');
  const before = await hashFiles(directory, [sentinel]);
  for (const [script, kind] of [['run-wechat-render.mjs', 'wechat-render'], ['run-wechat-list.mjs', 'wechat-list'],
    ['run-wechat-density.mjs', 'wechat-density'], ['run-wechat-columns.mjs', 'wechat-columns'],
    ['run-wechat-startup.mjs', 'wechat-startup'],
    ['run-wechat-window.mjs', 'wechat-window'], ['run-wechat-column-component.mjs', 'wechat-column-component'],
    ['probe-wechat.mjs', 'wechat-probe'], ['run-wechat.mjs', 'wechat']]) {
    const child = command(directory, script);
    assert.equal(child.status, 1, child.stderr);
    const [run] = await runs(directory, kind);
    const metadata = await json(path.join(run.directory, 'run.json'));
    assert.equal(metadata.state, 'failed');
    assert.match(metadata.error, /Protocol fixture: connection unavailable/);
    if (['wechat-startup', 'wechat-window', 'wechat-column-component'].includes(kind)) {
      const report = await json(path.join(run.directory, kind === 'wechat-startup' ? 'startup.json' : 'results.json'));
      assert.equal(report.attempts.length, 1);
      assert(report.attempts.every(item => item.state === 'failed'));
      assert.deepEqual(report.attempts.map(item => item.port),
        [kind === 'wechat-startup' ? 9500 : kind === 'wechat-window' ? 9496 : 9515]);
      assert(report.attempts.every(item => !('close' in item)), 'Preserve the failed project window');
      assert.equal(report.measurements.length, 0, 'A failed open cannot produce startup measurements');
    }
  }
  assert.deepEqual(await hashFiles(directory, [sentinel]), before);
});

test('renderer, list and probe entries isolate repeated successful runs, snapshots and screenshots', async t => {
  const directory = await fixture(t);
  for (const [script, kind, resultFile] of [['run-wechat-render.mjs', 'wechat-render', 'results.json'],
    ['run-wechat-list.mjs', 'wechat-list', 'results.json'],
    ['run-wechat-density.mjs', 'wechat-density', 'results.json'],
    ['probe-wechat.mjs', 'wechat-probe', 'wechat-probe.json']]) {
    successful(command(directory, script, { STUB_MODE: 'pass' }));
    const [first] = await runs(directory, kind);
    const filenames = (await readdir(first.directory, { withFileTypes: true }))
      .filter(entry => entry.isFile() && entry.name !== 'progress.json').map(entry => entry.name);
    const before = await hashFiles(directory, filenames.map(file => path.relative(directory, path.join(first.directory, file))));
    successful(command(directory, script, { STUB_MODE: 'pass' }));
    assert.equal((await runs(directory, kind)).length, 2);
    assert.deepEqual(await hashFiles(directory, Object.keys(before)), before);
    assert.equal((await json(path.join(first.directory, 'run.json'))).state, 'complete');
    const result = await json(path.join(first.directory, resultFile));
    assert.equal(result.state, 'passed');
    assert.equal(result.runId, first.id);
    assert(Object.keys(result.projectEvidence.bundleHashes).length > 0);
    if (kind === 'wechat-render') assert.equal(result.measurements.length, 75);
    if (kind === 'wechat-list') assert.equal(result.measurements.length, 18);
    if (kind === 'wechat-density') {
      assert.equal(result.measurements.length, 192);
      assert(!(await readdir(first.directory)).includes('progress.json'),
        'A completed run keeps only the final report, not the mid-run snapshot');
    }
  }
});

test('summaries create new evidence, report source drift and reject damaged snapshots', async t => {
  const directory = await fixture(t);
  successful(command(directory, 'run-wechat-render.mjs', { STUB_MODE: 'pass' }));
  const [measurement] = await runs(directory, 'wechat-render');
  const resultFile = path.join(measurement.directory, 'results.json');
  const before = await hashFiles(directory, [path.relative(directory, resultFile)]);
  // Result artifacts remain verifiable after the ignored build directory is gone.
  await rm(path.join(directory, 'benchmarks/.generated'), { recursive: true });
  await writeFile(path.join(directory, 'src/runtime.ts'), '// fixture source drift');
  const env = { WECHAT_RENDER_RUN: measurement.id };
  successful(command(directory, 'summarize-wechat-render.mjs', env));
  successful(command(directory, 'summarize-wechat-render.mjs', env));
  const summaries = await runs(directory, 'wechat-render-summary');
  assert.equal(summaries.length, 2);
  const summary = await json(path.join(summaries[0].directory, 'summary.json'));
  assert(summary.drift.some(entry => entry.file === 'src/runtime.ts'));
  assert.equal(summary.validationStatus.realMouseEvents, 'not checked in this summary');
  assert.deepEqual(await hashFiles(directory, Object.keys(before)), before);
  const result = await json(resultFile);
  await writeFile(path.join(directory, Object.keys(result.bundleHashes)[0]), 'damaged');
  assert.equal(command(directory, 'summarize-wechat-render.mjs', env).status, 1);
  const failed = await runs(directory, 'wechat-render-summary');
  assert.equal((await json(path.join(failed.at(-1).directory, 'run.json'))).state, 'failed');
});

test('UI preparation and verification form immutable runs; wrong connected builds are rejected', async t => {
  const directory = await fixture(t);
  successful(command(directory, 'run-wechat-render.mjs', { STUB_MODE: 'pass' }));
  const [measurement] = await runs(directory, 'wechat-render');
  const result = await json(path.join(measurement.directory, 'results.json'));
  const env = { STUB_MODE: 'pass', WECHAT_RENDER_RUN: measurement.id, WECHAT_PROJECT_PATH: result.projectEvidence.project };
  successful(command(directory, 'wechat-ui-events.mjs', env, ['prepare', 'solid']));
  const [prepared] = await runs(directory, 'wechat-ui');
  const before = await hashFiles(directory, ['run.json', 'ui-pending.json', 'ui-events.json']
    .map(file => path.relative(directory, path.join(prepared.directory, file))));
  successful(command(directory, 'wechat-ui-events.mjs', { ...env, WECHAT_UI_RUN: prepared.id, STUB_CLICK: '1' }, ['verify', 'true']));
  const clicks = await runs(directory, 'wechat-ui');
  assert.equal(clicks.length, 2);
  assert.deepEqual(await hashFiles(directory, Object.keys(before)), before);
  const event = (await json(path.join(clicks[1].directory, 'ui-events.json')))[0];
  assert.equal(event.selectedBefore, false);
  assert.equal(event.selectedAfter, true);
  assert.equal(event.measurementRun, measurement.id);
  const child = command(directory, 'wechat-ui-events.mjs', { ...env, STUB_MODE: 'wrong-build' }, ['prepare', 'solid']);
  assert.equal(child.status, 1);
  assert.match(child.stderr, /Connected AppService must be running the recorded project build/);
});
