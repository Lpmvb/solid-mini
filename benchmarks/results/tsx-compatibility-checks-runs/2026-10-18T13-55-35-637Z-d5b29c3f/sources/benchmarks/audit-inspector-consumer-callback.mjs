import assert from 'node:assert/strict';
import { cp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), source = path.relative(root, path.resolve(process.argv[2]));
const run = runPaths(root, 'inspector-consumer-callback-audit'); await reserveRun(run);
const result = { state: 'running', source, limits: 'Offline verification of the independent native callback control. No claim about the exact cause or repair of prior instrumented failures.' };
try {
  const p = JSON.parse(await readFile(source)), directory = path.dirname(source);
  assert.equal(p.state, 'complete'); assert.deepEqual(p.exceptions, []);
  await verifyHashes(path.join(directory, 'sources'), p.inputs);
  await verifyHashes(path.join(directory, 'artifacts'), p.project.projectHashes);
  assert.equal(p.engine.logical.framework, 'exparser'); assert.equal(p.engine.nativeView.framework, 'exparser');
  assert.equal(p.engine.current.build, p.project.buildId);
  assert([2, 3].includes(p.steps.length));
  assert.deepEqual(p.steps.map(s => s.label), p.steps.length === 3 ? ['before-discovery', 'leaf-before-discovery', 'after-discovery'] : ['before-discovery', 'after-discovery']);
  for (const [id, step] of p.steps.entries()) {
    assert.equal(step.id, id); assert.equal(step.complete, true); assert(step.polls.length > 0);
    assert(step.polls.every(s => s.id === id && ['submitted', 'pending', 'complete'].includes(s.state)));
    assert.equal(step.polls.at(-1).state, 'complete'); assert.equal(step.data.label, step.label);
    assert.deepEqual(step.data.rows, step.expectedRows ?? step.patch.rows);
  }
  assert.equal(p.steps.at(-1).data.color, '#abcdef'); assert.equal(p.steps.at(-1).data.width, 147);
  if (p.steps.length === 3) assert.deepEqual(p.steps[1].data.rows,
    [{ id: 'a', text: 'changed', height: 43, color: '#aabbcc' }, { id: 'b', text: 'beta', height: 37, color: '#112233' }]);
  const script = 'benchmarks/audit-inspector-consumer-callback.mjs';
  result.inputs = await hashFiles(root, [source, script, 'benchmarks/shared/evidence.mjs']);
  await cp(script, path.join(run.results, 'audit.mjs'), { errorOnExist: true });
  result.artifacts = await hashFiles(run.results, ['audit.mjs']); result.steps = p.steps.length;
  result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
finally { await writeFile(path.join(run.results, 'audit.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ directory: run.results, state: result.state, error: result.error })); }
