import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdir, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), run = runPaths(root, 'public-runtime-checks'); await reserveRun(run);
const result = { state: 'running', command: ['npm', 'run', 'check'], node: process.version,
  scope: 'Actual full public npm check: both test conditions, types, native example smoke and all TSX example builds. Archive project sources/configuration, dependency lock/manifests and raw output; does not include online WeChat acceptance.' };
try {
  const listed = spawnSync('rg', ['--files', '--hidden', 'src', 'tests', 'compiler', 'scripts', 'examples'],
    { cwd: root, encoding: 'utf8' });
  assert.equal(listed.status, 0, listed.stderr);
  const configs = (await readdir(root)).filter(file => /^tsconfig.*\.json$/.test(file));
  result.inputs = await hashFiles(root, [...listed.stdout.trim().split('\n'), ...configs,
    'package.json', 'package-lock.json', 'benchmarks/check-public-runtime.mjs', 'benchmarks/shared/evidence.mjs',
    ...['@solidjs/signals', 'solid-js', 'esbuild', 'typescript', 'typescript-compiler'].map(name => 'node_modules/' + name + '/package.json')]);
  for (const file of Object.keys(result.inputs)) {
    const destination = path.join(run.results, 'sources', file); await mkdir(path.dirname(destination), { recursive: true });
    await cp(file, destination, { force: false, errorOnExist: true });
  }
  await verifyHashes(path.join(run.results, 'sources'), result.inputs);
  const child = spawnSync('npm', ['run', 'check'], { cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  await writeFile(path.join(run.results, 'check.log'), (child.stdout ?? '') + (child.stderr ?? ''));
  result.status = child.status; result.signal = child.signal;
  result.testRuns = [...(child.stdout ?? '').matchAll(/\bpass (\d+)[\s\S]*?\bfail (\d+)/g)]
    .map(match => ({ passed: Number(match[1]), failed: Number(match[2]) }));
  assert.equal(child.status, 0, (child.stdout + child.stderr).slice(-4000));
  assert.equal(result.testRuns.length, 2); assert(result.testRuns.every(test => test.passed > 0 && test.failed === 0));
  await verifyHashes(root, result.inputs); await verifyHashes(path.join(run.results, 'sources'), result.inputs);
  result.artifacts = await hashFiles(run.results, ['check.log']);
  result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
await writeFile(path.join(run.results, 'checks.json'), JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify({ directory: run.results, state: result.state, testRuns: result.testRuns, error: result.error }));
