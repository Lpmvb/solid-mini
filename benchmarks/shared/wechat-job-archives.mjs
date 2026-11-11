import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { verifyHashes } from './evidence.mjs';

export function jobArchiveFormat(control, legacyProbeHashes) {
  if (control.formatVersion === undefined && !Object.hasOwn(control, 'jobs') && !Object.hasOwn(control, 'jobArtifacts')) {
    assert(legacyProbeHashes.has(control.inputs?.['benchmarks/probe-glass-easel-observation-control.mjs']),
      'Historical format requires an explicitly known sealed probe version');
    return 'historical';
  }
  assert.equal(control.formatVersion, 2, 'Job archive format version required');
  assert(Array.isArray(control.jobs) && control.jobArtifacts && typeof control.jobArtifacts === 'object',
    'Both job records and archive seals are required');
  return 'version-2';
}

export async function verifyJobArchives(directory, jobs, hashes) {
  assert(Array.isArray(jobs) && hashes && typeof hashes === 'object');
  const files = new Set();
  for (const job of jobs) {
    const status = job.status;
    assert.match(status.id, /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/);
    assert.equal(status.method, job.method);
    assert.equal(status.phase, 'released');
    assert.equal(status.operationState, 'complete');
    assert.equal(status.releaseState, 'acknowledged');
    assert.equal(job.file, `job-${status.id}.json`);
    assert(!files.has(job.file), 'Duplicate job archive'); files.add(job.file);
  }
  assert.deepEqual([...files].sort(), Object.keys(hashes).sort(), 'Every completed job needs one sealed archive');
  await verifyHashes(directory, hashes);
  for (const job of jobs) {
    const raw = JSON.parse(await readFile(path.join(directory, job.file)));
    assert.equal(raw.status.id, job.status.id); assert.equal(raw.status.method, job.method);
    assert.equal(raw.status.phase, 'persisting-result');
    assert.equal(raw.status.operationState, 'complete');
    assert.equal(raw.status.releaseState, 'not-requested');
  }
  return { jobs: jobs.length, files: files.size };
}
