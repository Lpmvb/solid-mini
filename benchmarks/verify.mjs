import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { initialState, coupons, mutate } from './shared/workloads.mjs';
const bench = fileURLToPath(new URL('./', import.meta.url));
assert.deepEqual(coupons(100), coupons(100));
const state = initialState(100, 100);
const background = structuredClone(state.listData2);
const amount = state.listData[0].amount;
mutate(state, { type: 'one' });
assert.equal(state.listData[0].amount, amount + 1);
assert.deepEqual(state.listData2, background);
mutate(state, { type: 'delete' }); assert.equal(state.listData.length, 99);
mutate(state, { type: 'append', count: 100 }); assert.equal(state.listData.length, 199);
mutate(state, { type: 'clear' }); assert.equal(state.listData.length, 0);
function run(framework, args = []) {
  const child = spawnSync(process.execPath, [`${bench}node-worker.mjs`, framework, ...args], {
    env: { ...process.env, BENCH_WARMUPS: '0', BENCH_SAMPLES: '1' }, encoding: 'utf8', timeout: 30000,
  });
  assert.equal(child.status, 0, child.stderr || String(child.error));
  return JSON.parse(child.stdout);
}
const workers = ['native','vue','solid'].map(framework => run(framework));
for (const native of workers[0].results) {
  for (const worker of workers.slice(1)) {
    const result = worker.results.find(r => r.id === native.id);
    assert.equal(result.calls, native.calls, `${worker.framework}/${native.id} calls`);
    assert.equal(result.bytes, native.bytes, `${worker.framework}/${native.id} UTF-8 payload`);
  }
}
for (const framework of ['native','vue','solid']) {
  const stress = run(framework, ['--stress']);
  assert.equal(stress.beforeRelease.pending, framework === 'solid' ? 1 : 20);
  assert.equal(stress.final.calls, framework === 'solid' ? 2 : 20);
  assert.equal(stress.final.pending, 0);
  assert.equal(stress.finalDataVerified, true);
}
console.log('Benchmark verification passed: fixture operations, all 16 cases, equal payloads, final state, held callbacks.');
