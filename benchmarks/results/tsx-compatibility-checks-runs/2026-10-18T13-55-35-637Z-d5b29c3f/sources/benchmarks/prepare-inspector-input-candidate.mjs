import assert from 'node:assert/strict';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { prepareInspectorInputSDKCandidate } from './experimental/inspector-record-input-sdk.mjs';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), routeSource = path.relative(root, path.resolve(process.argv[2]));
const run = runPaths(root, 'inspector-input-candidate'); await reserveRun(run);
const result = { state: 'running', routeSource,
  limits: 'Source preparation only. No SDK installation, browser connection, live singleton or closure binding, restoration, online compatibility, performance or default enablement proof.' };
try {
  const route = JSON.parse(await readFile(routeSource)); assert.equal(route.state, 'complete');
  await verifyHashes(root, route.inputs);
  const candidate = prepareInspectorInputSDKCandidate(await readFile(route.runtimeSource.file, 'utf8'));
  result.sdkHash = candidate.sdkHash; result.classHashes = candidate.hashes;
  result.inputs = await hashFiles(root, [routeSource, route.runtimeSource.file,
    'benchmarks/prepare-inspector-input-candidate.mjs', 'benchmarks/experimental/inspector-record-input-sdk.mjs',
    'benchmarks/tests/inspector-record-input-sdk.test.mjs', 'benchmarks/shared/evidence.mjs']);
  for (const file of Object.keys(result.inputs)) {
    const destination = path.join(run.results, 'sources', file); await mkdir(path.dirname(destination), { recursive: true });
    await cp(file, destination, { errorOnExist: true, force: false });
  }
  const files = [];
  for (const [key, name] of Object.entries({ originalRecorder: 'recorder.original.txt', recorder: 'recorder.candidate.txt',
    originalReplayer: 'replayer.original.txt', replayer: 'replayer.candidate.txt' })) {
    await writeFile(path.join(run.results, name), candidate[key], { flag: 'wx' }); files.push(name);
  }
  await verifyHashes(root, result.inputs); await verifyHashes(path.join(run.results, 'sources'), result.inputs);
  result.artifacts = await hashFiles(run.results, files);
  result.runtimeBinding = 'deferred: exact live instance, dependencies, descriptors and restoration must be proved before any installation';
  result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
finally { await writeFile(path.join(run.results, 'candidate.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ directory: run.results, state: result.state, runtimeBinding: result.runtimeBinding, error: result.error })); }
