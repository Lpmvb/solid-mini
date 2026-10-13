import assert from 'node:assert/strict';

export function validateComparison(before, after) {
  assert.deepEqual(after.environment, before.environment, 'Same Node/CPU/OS');
  assert.deepEqual(after.versions, before.versions, 'Same dependency versions');
  assert.deepEqual(after.methodology, before.methodology, 'Same measurement rules');
  assert.deepEqual(Object.keys(after.hashes).sort(), Object.keys(before.hashes).sort(), 'Same provenance coverage');
  assert.notEqual(after.hashes['src/runtime.ts'], before.hashes['src/runtime.ts'], 'Runtime must actually differ');
  for (const [file, hash] of Object.entries(after.hashes)) {
    if (file !== 'src/runtime.ts') assert.equal(hash, before.hashes[file], `Unchanged harness/dependency/input: ${file}`);
  }
  assert.deepEqual(after.summary.map(row => row.id).sort(), before.summary.map(row => row.id).sort(), 'Same scenarios');
}
