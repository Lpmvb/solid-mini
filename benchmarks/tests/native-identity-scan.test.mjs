import assert from 'node:assert/strict';
import { test } from 'node:test';
import { installNativeIdentityScan } from '../shared/native-identity-scan.mjs';

function fixture(witnesses) {
  class Query { in(host) { return host; } }
  const descriptor = Object.getOwnPropertyDescriptor(Query.prototype, 'in');
  const page = { createSelectorQuery: () => new Query(), data: { componentRows: [] },
    __componentStats: () => ({ pending: 0 }), __componentInstances: [] };
  const rows = witnesses.map((run, index) => {
    const host = { __wxExparserNodeId__: String(index), properties: { row: { id: index + 1 } },
      data: { value: { id: index + 1 } } };
    page.data.componentRows.push({ id: index + 1 });
    return { witness() { page.createSelectorQuery().in(host); return run(); } };
  });
  page.__componentInstances = rows;
  installNativeIdentityScan(page);
  return { page, restored: () => assert.deepEqual(Object.getOwnPropertyDescriptor(Query.prototype, 'in'), descriptor) };
}

test('lost callback exposes partial results and permits descriptor restoration without resolving it', async () => {
  let release;
  const lost = new Promise(resolve => { release = resolve; });
  const { page, restored } = fixture([() => Promise.resolve({ row: { dataset: { id: 1 } } }), () => lost]);
  const scan = page.__nativeIdentityScan();
  const rejected = assert.rejects(scan, /cancelled after host timeout/);
  await new Promise(resolve => setImmediate(resolve));
  await assert.rejects(page.__nativeIdentityScan(), /already active/);
  const captured = page.__nativeIdentityCancel();
  restored();
  assert.equal(captured.completed, 1);
  assert.equal(captured.hosts.length, 2);
  assert.equal(captured.rows[1], null);
  assert.equal(captured.active, false);
  assert.equal(captured.cancelled, true);
  // Cancellation must finish the scan even if the native callback never arrives.
  await rejected;
  release({ row: { dataset: { id: 2 } } });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(captured.completed, 1);
  assert.equal(captured.rows[1], null);
  restored();
});

test('a cancelled scan cannot overwrite a subsequent scan when its callback arrives late', async () => {
  let releaseOld, releaseNew;
  const { page, restored } = fixture([() => new Promise(resolve => { releaseOld = resolve; })]);
  const old = page.__nativeIdentityScan();
  const rejected = assert.rejects(old, /cancelled after host timeout/);
  await new Promise(resolve => setImmediate(resolve));
  const partial = page.__nativeIdentityCancel();
  await rejected;
  page.__componentInstances[0].witness = () => new Promise(resolve => { releaseNew = resolve; });
  const next = page.__nativeIdentityScan();
  const nextRejected = assert.rejects(next, /cancelled after host timeout/);
  await new Promise(resolve => setImmediate(resolve));
  releaseOld({ row: { dataset: { id: 1 } } });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(page.__nativeIdentityState.active, true);
  assert.equal(partial.rows[0], null);
  page.__nativeIdentityCancel();
  await nextRejected;
  restored();
  releaseNew({ row: { dataset: { id: 1 } } });
});

test('completed scans preserve host order and restore the exact original descriptor', async () => {
  const { page, restored } = fixture([() => ({ row: { dataset: { id: 1 } } })]);
  const captured = await page.__nativeIdentityScan();
  assert.equal(captured.completed, 1);
  assert.equal(captured.hosts[0].expectedId, captured.rows[0].row.dataset.id);
  restored();
});

test('rejected witness remains an error with its partial state preserved', async () => {
  const { page, restored } = fixture([() => Promise.reject(new Error('view disconnected'))]);
  await assert.rejects(page.__nativeIdentityScan(), /view disconnected/);
  assert.equal(page.__nativeIdentityState.errors.length, 1);
  assert.equal(page.__nativeIdentityState.rows[0], null);
  restored();
});
