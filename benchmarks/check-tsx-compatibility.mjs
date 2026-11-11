import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdir, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { runPaths, reserveRun, hashFiles, verifyHashes, completeRun, failRun } from './shared/evidence.mjs';

const root = process.cwd(), run = runPaths(root, 'tsx-compatibility-checks'); await reserveRun(run);
const result = { state: 'running', node: process.version, commands: [],
  scope: 'All benchmark tests plus TSX application and For/list contracts, serial within each development/default run. Source archives and input seals do not make this a full npm check.' };
const save = () => writeFile(path.join(run.results, 'checks.json'), JSON.stringify(result, null, 2) + '\n');
try {
  const listed = spawnSync('rg', ['--files', '--hidden', '-g', '*.mjs', '-g', '*.ts', '-g', '*.tsx',
    '-g', 'package.json', '-g', 'package-lock.json', '-g', '!node_modules/**', '-g', '!benchmarks/results/**',
    '-g', '!benchmarks/.generated/**', '-g', '!dist/**', '-g', '!.git/**'], { cwd: root, encoding: 'utf8' });
  assert.equal(listed.status, 0, listed.stderr);
  result.inputs = await hashFiles(root, listed.stdout.trim().split('\n').sort());
  for (const file of Object.keys(result.inputs)) {
    const destination = path.join(run.results, 'sources', file); await mkdir(path.dirname(destination), { recursive: true });
    await cp(path.join(root, file), destination, { force: false, errorOnExist: true });
  }
  await verifyHashes(path.join(run.results, 'sources'), result.inputs); await save();
  const tests = (await readdir('benchmarks/tests')).filter(file => file.endsWith('.test.mjs')).sort()
    .map(file => 'benchmarks/tests/' + file).concat('tests/tsx-app.test.mjs', 'tests/tsx-list.test.mjs');
  for (const label of ['development', 'default']) {
    const argv = [...(label === 'development' ? ['--conditions=development'] : []),
      '--test', '--test-concurrency=1', ...tests];
    const child = spawnSync(process.execPath, argv, { cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
    const log = child.stdout + child.stderr;
    await writeFile(path.join(run.results, label + '.log'), log);
    const passed = Number(/\bpass (\d+)/.exec(log)?.[1]), failed = Number(/\bfail (\d+)/.exec(log)?.[1]);
    result.commands.push({ label, argv, status: child.status, signal: child.signal, passed, failed }); await save();
    console.log(JSON.stringify({ label, status: child.status, passed, failed }));
    assert.equal(child.status, 0, log.slice(-4000)); assert(passed > 0); assert.equal(failed, 0);
  }
  await verifyHashes(root, result.inputs); await verifyHashes(path.join(run.results, 'sources'), result.inputs);
  result.logs = await hashFiles(run.results, ['development.log', 'default.log']);
  result.state = 'complete'; await save(); completeRun(run);
} catch (error) {
  result.state = 'failed'; result.error = error.stack; await save(); failRun(run, error); process.exitCode = 1;
}
console.log(JSON.stringify({ directory: run.results, state: result.state, error: result.error }));
