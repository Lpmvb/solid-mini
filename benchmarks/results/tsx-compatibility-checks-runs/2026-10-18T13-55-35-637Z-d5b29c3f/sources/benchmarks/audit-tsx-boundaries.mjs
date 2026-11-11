import assert from 'node:assert/strict';
import { readFile, writeFile, cp } from 'node:fs/promises';
import path from 'node:path';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), run = runPaths(root, 'tsx-template-boundaries-audit');
await reserveRun(run);
const result = { state: 'running', scope: 'Independent native boundary acceptance. Synthetic view touches are not physical inputs; no arbitrary-depth, slot/style equivalence or performance claim.', runs: [] };
const expected = [
  ['a:0', 'b:0', 'c:0'], ['a:0', 'b:1', 'c:0'], ['c:0', 'a:0', 'b:1'],
  ['c:0', 'a:0', 'b:7'], ['c:0'], ['c:0'], [], ['c:0'],
];
const cleanups = [0, 0, 0, 0, 2, 2, 3, 3];
const read = async file => JSON.parse(await readFile(file, 'utf8'));
try {
  await cp(process.argv[1], path.join(run.results, 'audit.mjs'));
  assert(process.argv.length > 2, 'Pass completed native probe directories');
  for (const input of process.argv.slice(2)) {
    const directory = path.resolve(input), probe = await read(path.join(directory, 'probe.json'));
    await verifyHashes(path.join(directory, 'artifacts'), probe.project.projectHashes);
    const lifecycle = await read(path.join(directory, 'run.json'));
    assert.deepEqual(probe.exceptions, []);
    const record = { directory: path.relative(root, directory), engine: probe.engine, originalState: probe.state,
      fixture: probe.fixture, inputs: await hashFiles(directory, ['probe.json', 'probe.mjs', 'run.json']), checks: [] };
    if (probe.state === 'failed') {
      assert.equal(lifecycle.state, 'failed'); assert.equal(probe.checks.length, 0);
      const file = probe.pendingCheck.file, first = await read(path.join(directory, file));
      assert.deepEqual(first.dom.rows, []); assert.deepEqual(first.nodes, []);
      assert.deepEqual(first.logical.mounts, ['a', 'b', 'c']); assert.equal(first.logical.pending, 0);
      record.failure = { file, hashes: await hashFiles(directory, [file]), nativeRows: 0 };
    } else {
      assert.equal(probe.state, 'passed'); assert.equal(lifecycle.state, 'complete');
      assert.equal(probe.checks.length, 8); assert.equal(probe.pendingCheck, undefined);
      assert.match(probe.eventDispatch, /CDP synthetic touch/);
      let target, pid;
      for (const [i, entry] of probe.checks.entries()) {
        await verifyHashes(directory, { [entry.file]: entry[entry.file] });
        const c = await read(path.join(directory, entry.file));
        target ??= c.target.id; pid ??= c.pid;
        assert.equal(c.target.id, target); assert.equal(c.pid, pid);
        assert.equal(c.dom.framework, probe.engine); assert.equal(c.logical.pending, 0);
        assert.deepEqual(c.dom.rows.map(row => row.text), expected[i]);
        assert(c.dom.rows.every(row => row.width > 0 && row.height > 0));
        assert.equal(c.nodes.length, expected[i].length);
        assert.equal(c.logical.mounts.length, i === 7 ? 4 : 3);
        assert.equal(c.logical.cleanups.length, cleanups[i]);
        record.checks.push(entry);
      }
      assert.equal(probe.unload.route, 'pages/blank/index');
      assert.deepEqual([...probe.unload.mounts].sort(), ['a', 'b', 'c', 'c']);
      assert.deepEqual([...probe.unload.cleanups].sort(), ['a', 'b', 'c', 'c']);
    }
    result.runs.push(record);
  }
  result.state = 'passed'; completeRun(run);
} catch (error) {
  result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1;
}
await writeFile(path.join(run.results, 'audit.json'), JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify({ directory: run.results, state: result.state, error: result.error }));
