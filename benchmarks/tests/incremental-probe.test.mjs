import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createIncrementalProbeWriter, auditSubmissionJournal } from '../shared/incremental-probe.mjs';

test('stage persistence excludes old task graphs and preserves complete terminal evidence', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'incremental-probe-'));
  try {
    const save = createIncrementalProbeWriter(directory);
    const first = { patch: { rows: Array.from({ length: 5000 }, (_, id) => ({ id })) }, stages: [] };
    const result = { state: 'running', submissions: [first] };
    await save(result);
    first.stages.push({ phase: 'persisting-result' }); first.value = { id: 0 };
    await save(result);
    const archived = JSON.parse(await readFile(path.join(directory, 'submissions/00000.json')));
    assert.deepEqual(archived.value, { id: 0 });
    assert.equal(archived.stages.at(-1).phase, 'persisting-result');
    const previous = await readFile(path.join(directory, 'submissions/00000.json'), 'utf8');
    first.toJSON = () => { throw new Error('Completed history was serialized again'); };
    result.submissions.push({ patch: { rows: [] }, stages: [{ phase: 'submitting' }] });
    await save(result);
    assert.equal(await readFile(path.join(directory, 'submissions/00000.json'), 'utf8'), previous);
    const progress = JSON.parse(await readFile(path.join(directory, 'probe.json')));
    assert.equal(progress.submissionCount, 2); assert(!Object.hasOwn(progress, 'submissions'));
    assert((await readFile(path.join(directory, 'probe.json'))).length < 1000);
    delete first.toJSON; result.state = 'complete'; await save(result);
    const terminal = JSON.parse(await readFile(path.join(directory, 'probe.json')));
    assert.deepEqual(terminal, result); await auditSubmissionJournal(directory, terminal);
    await writeFile(path.join(directory, 'submissions/00000.json'), '{}\n');
    await assert.rejects(auditSubmissionJournal(directory, terminal), /changed/);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('failure keeps active result and journal errors reject before release', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'incremental-probe-'));
  try {
    const result = { state: 'failed', submissions: [{ value: { state: 'complete' }, stages: [{ phase: 'persisting-result' }] }] };
    await createIncrementalProbeWriter(directory)(result);
    await auditSubmissionJournal(directory, JSON.parse(await readFile(path.join(directory, 'probe.json'))));
    const blocked = path.join(directory, 'blocked'); await writeFile(blocked, 'not a directory');
    await assert.rejects(createIncrementalProbeWriter(blocked)(result));
  } finally { await rm(directory, { recursive: true, force: true }); }
});
