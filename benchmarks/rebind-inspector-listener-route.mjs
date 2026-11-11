import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { inspectorListenerSites } from './shared/inspector-listener-sites.mjs';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), sources = process.argv.slice(2).map(f => path.relative(root, path.resolve(f)));
assert.equal(sources.length, 2, 'Pass fresh context capture and previous exact-source static analysis');
const [source, previousSource] = sources, run = runPaths(root, 'inspector-sdk-listener-route'); await reserveRun(run);
const result = { state: 'running', source, previousSource,
  limits: 'Reuse static callback locations only after fresh runtime source bytes match the previous exact source. Runtime slot identity still requires fresh direct wrapper-frame observations; static registration order is not runtime order.' };
try {
  const script = 'benchmarks/rebind-inspector-listener-route.mjs';
  const context = JSON.parse(await readFile(source)), previous = JSON.parse(await readFile(previousSource));
  assert.equal(context.state, 'complete'); assert.equal(previous.state, 'complete');
  await verifyHashes(root, context.inputs); await verifyHashes(root, previous.inputs);
  const oldCode = await readFile(previous.runtimeSource.file, 'utf8');
  assert.equal(createHash('sha256').update(oldCode).digest('hex'), previous.runtimeSource.sha256);
  const matches = context.runtimeSources.filter(s => s.sha256 === previous.runtimeSource.sha256); assert.equal(matches.length, 1);
  result.runtimeSource = matches[0]; const code = await readFile(result.runtimeSource.file, 'utf8'); assert.equal(code, oldCode);
  result.registrations = previous.registrations; inspectorListenerSites(result, code);
  result.inputs = await hashFiles(root, [...sources, script, 'benchmarks/shared/inspector-listener-sites.mjs',
    'benchmarks/shared/evidence.mjs', result.runtimeSource.file, previous.runtimeSource.file]);
  await cp(script, path.join(run.results, 'analysis.mjs'), { errorOnExist: true });
  result.artifacts = await hashFiles(run.results, ['analysis.mjs']); await verifyHashes(root, result.inputs);
  result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
await writeFile(path.join(run.results, 'analysis.json'), JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify({ directory: run.results, state: result.state, runtimeSource: result.runtimeSource, error: result.error }));
