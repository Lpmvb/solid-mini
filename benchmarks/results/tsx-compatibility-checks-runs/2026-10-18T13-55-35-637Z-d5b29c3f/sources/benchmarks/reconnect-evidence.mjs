import assert from 'node:assert/strict';
import { copyFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { hashFiles, verifyHashes } from './shared/evidence.mjs';

// A verifier correction may reuse sealed application bytes. Record both sets
// of inputs; never edit the source run or silently accept application drift.
export async function reconnectEvidence(root, run, source, sourceFile, verifierFiles) {
  const changed = new Set(verifierFiles);
  const application = Object.fromEntries(Object.entries(source.buildInputs).filter(([file]) => !changed.has(file)));
  await verifyHashes(root, application);
  await verifyHashes(source.project, source.projectHashes);
  const current = await hashFiles(root, [...verifierFiles, 'benchmarks/reconnect-evidence.mjs']);
  const snapshot = path.join(run.results, 'artifacts');
  await mkdir(snapshot);
  for (const file of Object.keys(source.projectHashes)) {
    const target = path.join(snapshot, file);
    await mkdir(path.dirname(target), { recursive: true });
    await copyFile(path.join(source.project, file), target);
  }
  await verifyHashes(snapshot, source.projectHashes);
  await verifyHashes(source.project, source.projectHashes);
  assert(source.buildId);
  return { project: source.project, buildId: source.buildId, projectHashes: source.projectHashes,
    buildInputs: { ...application, ...current },
    originalInputs: source.buildInputs,
    resumedFrom: await hashFiles(root, [sourceFile]),
    verifierChanges: verifierFiles.map(file => ({ file, before: source.buildInputs[file] ?? null, after: current[file] })),
    bundleHashes: Object.fromEntries(Object.entries(source.projectHashes)
      .map(([file, hash]) => [path.relative(root, path.join(snapshot, file)), hash])) };
}
