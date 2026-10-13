import test from 'node:test';
import assert from 'node:assert/strict';
import { flush } from '@solidjs/signals';
import { registerPage as partitioned } from '../adapters/solid-partitioned.mjs';
import { registerPage as batched } from '../adapters/native-path-batched.mjs';
import { initialState } from '../shared/workloads.mjs';

function definition(register) {
  const previous = globalThis.Page;
  let value;
  globalThis.Page = page => { value = page; };
  try { register(); } finally { globalThis.Page = previous; }
  return value;
}
function instance(page) {
  const patches = [], callbacks = [];
  const host = { ...page, data: structuredClone(page.data), setData(patch, done) {
    const copy = structuredClone(patch); patches.push(copy);
    for (const [key, value] of Object.entries(copy)) {
      const path = /^listData\[(\d+)\]\.amount$/.exec(key);
      if (path) this.data.listData[Number(path[1])].amount = value;
      else this.data[key] = value;
    }
    callbacks.push(done);
  } };
  host.onLoad();
  return { host, patches, callbacks };
}
const settle = async () => { flush(); await new Promise(resolve => setImmediate(resolve)); };

for (const [name, register] of [['partitioned', partitioned], ['native-batched', batched]]) {
  test(`${name}: reopening owns fresh state and ignores a previous instance callback`, async () => {
    const page = definition(register), fixture = initialState(2);
    const first = instance(page);
    first.host.resetBenchmark(structuredClone(fixture)); first.callbacks.shift()(); await settle();
    first.host.applyBenchmark({type:'one'}); await settle();
    assert.equal(first.patches.length, 2);
    const late = first.callbacks.shift(); first.host.onUnload();
    const next = instance(page);
    next.host.resetBenchmark(structuredClone(fixture)); next.callbacks.shift()(); await settle();
    next.host.applyBenchmark({type:'one'}); await settle();
    next.host.applyBenchmark({type:'one'}); await settle();
    assert.equal(next.patches.length, 2, 'new instance has one native update in flight');
    late(); await settle();
    assert.equal(next.patches.length, 2, 'old callback cannot release the new request');
    next.callbacks.shift()(); await settle();
    assert.equal(next.patches.length, 3);
    assert.equal(next.patches[2]['listData[0].amount'], fixture.listData[0].amount + 2);
    next.callbacks.shift()(); next.host.onUnload();
  });
}
