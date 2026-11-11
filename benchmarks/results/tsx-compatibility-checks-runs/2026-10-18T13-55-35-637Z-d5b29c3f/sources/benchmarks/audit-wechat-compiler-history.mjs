import assert from 'node:assert/strict';
import { access, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const run = runPaths(root, 'wechat-compiler-history');
await reserveRun(run);
try {
  const source = 'benchmarks/results/wechat-compiler-diagnostic-runs/2026-10-14T01-59-09-574Z-99b9cb38/compiler.json';
  const captured = JSON.parse(await readFile(path.join(root, source)));
  assert.equal(captured.invalidCalls[0].args[0].type, 'undefined');
  const oldArtifact = '/Applications/wechatwebdevtools.app/Contents/Resources/package.nw';
  const support = '/Users/lpmvb/Library/Application Support/微信开发者工具';
  const patterns = ['ERR_INVALID_ARG_TYPE', 'filterFactory', 'getRawProject',
    'miniprogramRoot', 'summerCompiler', 'getProjectConfig'];
  const result = { runId: run.id, state: 'investigation-open',
    conclusion: 'No fault-time main return or backend raw source was recovered; the historical root cause remains unresolved.',
    inputs: await hashFiles(root, [source, 'benchmarks/audit-wechat-compiler-history.mjs']),
    captured: { args: captured.invalidCalls[0].args, stack: captured.invalidCalls[0].stack,
      laterRoot: captured.current.miniprogramRoot, originalProject: captured.projectRoot },
    profiles: [], limitations: [
      'Only retained WeappLog/logs files in the currently present profile directories were searched.',
      'Absent text is not proof that the event did not occur; logs do not contain the required object snapshots.',
      'No private log bodies, configuration stores or login values are copied.',
      'Current Electron behavior does not prove the cause or correction of the historical NW failure.',
    ] };
  result.oldArtifactPresent = await access(oldArtifact).then(() => true, () => false);
  for (const profile of await readdir(support)) {
    if (!/^[a-f0-9]{32}$/.test(profile)) continue;
    const directory = path.join(support, profile, 'WeappLog/logs');
    let files;
    try { files = (await readdir(directory)).filter(file => file.endsWith('.log')).sort(); }
    catch (error) { if (error.code === 'ENOENT') continue; throw error; }
    const before = await hashFiles(directory, files), counts = {};
    for (const file of files) {
      const text = await readFile(path.join(directory, file), 'utf8');
      counts[file] = Object.fromEntries(patterns.map(pattern => [pattern, text.split(pattern).length - 1]));
    }
    await verifyHashes(directory, before);
    result.profiles.push({ profile, files: before, matches: counts });
  }
  const config = path.join(captured.projectRoot, 'project.config.json');
  const currentConfig = JSON.parse(await readFile(config));
  result.originalProjectConfigNow = { file: path.relative(root, config),
    ...(await hashFiles(root, [path.relative(root, config)])),
    rootType: typeof currentConfig.miniprogramRoot, miniprogramRoot: currentConfig.miniprogramRoot,
    limit: 'Current disk state only; not the config object captured by the old filter.' };
  result.nextRequiredEvidence = ['The failing filter captured raw object and its creation time',
    'The corresponding main-process config return, including root field type',
    'The backend raw cache generation, source and invalidation/request timing'];
  await verifyHashes(root, result.inputs);
  await writeFile(path.join(run.results, 'audit.json'), JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
  await writeFile(path.join(run.results, 'README.md'), `# Historical compiler evidence audit

The investigation remains open. ${result.profiles.reduce((sum, profile) => sum + Object.keys(profile.files).length, 0)} retained log files were searched and hashed without copying their bodies. The old NW package is ${result.oldArtifactPresent ? 'present' : 'absent'}. The original project config currently has a string root, but that is not a fault-time raw object snapshot.

No original main return/backend raw origin was recovered. No IDE restart, port rotation, package patch or old-failure rewrite was used. See audit.json for exact bounded search coverage, hashes and missing evidence. Run completion means the audit finished, not that the compiler defect was fixed.
`, { flag: 'wx' });
  completeRun(run, { investigation: 'open' });
  console.log(`Saved ${path.relative(root, run.results)}`);
} catch (error) { failRun(run, error); throw error; }
