import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';

export function runPaths(root, kind, id = `${new Date().toISOString().replace(/[:.]/g, '-')}-${randomUUID().slice(0, 8)}`) {
  if (!/^[a-z0-9-]+$/i.test(kind) || !/^[a-z0-9-]+$/i.test(id)) throw new TypeError('Invalid benchmark run name');
  return {
    id,
    generated: path.join(root, 'benchmarks', '.generated', kind, id),
    results: path.join(root, 'benchmarks', 'results', `${kind}-runs`, id),
  };
}

export async function reserveRun(run) {
  for (const directory of [run.generated, run.results]) {
    await mkdir(path.dirname(directory), { recursive: true });
    // An existing run is evidence, even when incomplete. Never reuse its directory.
    await mkdir(directory);
  }
}

export async function hashFiles(root, files) {
  return Object.fromEntries(await Promise.all(files.map(async file => [
    file, createHash('sha256').update(await readFile(path.join(root, file))).digest('hex'),
  ])));
}

export function hashDrift(recorded, current) {
  return Object.entries(recorded).flatMap(([file, before]) =>
    current[file] === before ? [] : [{ file, before, after: current[file] ?? null }]);
}

export async function verifyHashes(root, expected) {
  assert.deepEqual(await hashFiles(root, Object.keys(expected)), expected, 'Benchmark inputs or bundles changed during measurement');
}
