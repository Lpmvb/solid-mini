import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, unlink, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { hashFiles } from '../shared/evidence.mjs';
import { jobArchiveFormat, verifyJobArchives } from '../shared/wechat-job-archives.mjs';

async function fixture(t) {
  const directory = await mkdtemp(path.join(tmpdir(), 'solid-mini-job-archive-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const status = { id: '4de21b52-7c7f-4d47-901d-c8e5c02986dc', method: 'snapshot',
    phase: 'persisting-result', operationState: 'complete', releaseState: 'not-requested' };
  const file = `job-${status.id}.json`;
  await writeFile(path.join(directory, file), JSON.stringify({ status, value: { rows: [7] } }));
  const jobs = [{ file, method: status.method, status: { ...status, phase: 'released', releaseState: 'acknowledged' } }];
  return { directory, file, jobs, hashes: await hashFiles(directory, [file]) };
}

test('completed job archives verify, but deletion or content changes invalidate the seal', async t => {
  const { directory, file, jobs, hashes } = await fixture(t), target = path.join(directory, file);
  assert.deepEqual(await verifyJobArchives(directory, jobs, hashes), { jobs: 1, files: 1 });
  const original = await readFile(target);
  await writeFile(target, '{}');
  await assert.rejects(verifyJobArchives(directory, jobs, hashes), { code: 'ERR_ASSERTION' });
  await writeFile(target, original); await unlink(target);
  await assert.rejects(verifyJobArchives(directory, jobs, hashes), /ENOENT/);
});

test('job archives must belong to the released job even when a different file has a valid hash', async t => {
  const { directory, file, jobs } = await fixture(t);
  const raw = JSON.parse(await readFile(path.join(directory, file)));
  raw.status.id = '00000000-0000-0000-0000-000000000000';
  await writeFile(path.join(directory, file), JSON.stringify(raw));
  await assert.rejects(verifyJobArchives(directory, jobs, await hashFiles(directory, [file])));
});

test('missing, duplicate or unacknowledged archive records cannot pass completion audit', async t => {
  const { directory, jobs, hashes } = await fixture(t);
  await assert.rejects(verifyJobArchives(directory, jobs, {}));
  await assert.rejects(verifyJobArchives(directory, [...jobs, ...jobs], hashes), /Duplicate/);
  jobs[0].status.releaseState = 'requested';
  await assert.rejects(verifyJobArchives(directory, jobs, hashes));
});

test('dropping archive fields cannot downgrade a new probe to the historical audit path', () => {
  const key = 'benchmarks/probe-glass-easel-observation-control.mjs', known = new Set(['old-sealed-probe']);
  assert.equal(jobArchiveFormat({ inputs: { [key]: 'old-sealed-probe' } }, known), 'historical');
  const current = { formatVersion: 2, inputs: { [key]: 'new-sealed-probe' }, jobs: [], jobArtifacts: {} };
  assert.equal(jobArchiveFormat(current, known), 'version-2');
  for (const removed of [['jobs'], ['jobArtifacts'], ['jobs', 'jobArtifacts'], ['formatVersion'],
    ['formatVersion', 'jobs', 'jobArtifacts']]) {
    const damaged = { ...current }; removed.forEach(field => delete damaged[field]);
    assert.throws(() => jobArchiveFormat(damaged, known));
  }
});
