import test from 'node:test';
import assert from 'node:assert/strict';
import { createSignal, definePage, flush } from '../dist/index.js';

test('backpressure snapshots stay tracked and valid but encode only submitted objects', () => {
  let definition, write, reads = 0;
  const errors = [], callbacks = [], patches = [];
  globalThis.Page = page => { definition = page; };
  definePage(() => {
    const [value, set] = createSignal(0); write = set;
    return { data: { payload: () => { reads++; return { marker: 'encoding-contract', value: value() }; } } };
  }, { onError: error => errors.push(error) });
  const host = { data: {}, setData(patch, callback) {
    patches.push(JSON.parse(JSON.stringify(patch))); callbacks.push(callback);
  } };
  const stringify = JSON.stringify;
  let encodings = 0;
  JSON.stringify = function(value, ...args) {
    if (value?.marker === 'encoding-contract') encodings++;
    return stringify.call(this, value, ...args);
  };
  try {
    definition.onLoad.call(host, {}); flush();
    assert.equal(encodings, 1);
    for (let value = 1; value <= 20; value++) { write(value); flush(); }
    assert.equal(reads, 21, 'Every changed source is still read and tracked');
    assert.equal(encodings, 1, 'Unsubmitted intermediate objects need no fingerprint');
    assert.equal(patches.length, 1);
    // Invalid state must be rejected while the bridge is occupied, too.
    write(NaN); flush(); assert.equal(errors.length, 1);
    assert.equal(encodings, 1);
    callbacks.shift()(); flush();
    assert.equal(encodings, 2);
    // Field diffs address the changed leaf. The first frame is still the whole object.
    assert.equal(patches[1]['payload.value'], 20, 'Latest valid stable snapshot is sent');
    assert.equal(patches[0].payload.value, 0, 'In-flight data stays immutable');
    callbacks.shift()(); write(0); flush();
    assert.equal(patches[2]['payload.value'], 0, 'Reversion to a previous sent value still submits');
  } finally {
    JSON.stringify = stringify;
    definition.onUnload.call(host);
  }
});

test('validated scalars compare directly and preserve null, undefined and signed zero semantics', () => {
  let definition, write;
  const errors = [], patches = [];
  globalThis.Page = page => { definition = page; };
  definePage(() => {
    const [value, set] = createSignal(0); write = set;
    return { data: { value } };
  }, { onError: error => errors.push(error) });
  const host = { data: {}, setData(patch, callback) {
    patches.push(JSON.parse(JSON.stringify(patch))); callback?.();
  } };
  definition.onLoad.call(host, {}); flush();
  write(-0); flush(); assert.equal(patches.length, 1);
  write(undefined); flush(); assert.equal(patches.length, 2); assert.equal(patches[1].value, null);
  write(null); flush(); assert.equal(patches.length, 2);
  write('null'); flush(); assert.equal(patches.length, 3); assert.equal(patches[2].value, 'null');
  write(Infinity); flush(); assert.equal(errors.length, 1); assert.equal(patches.length, 3);
  write(false); flush(); assert.equal(patches.length, 4); assert.equal(patches[3].value, false);
  write({ value: false }); flush(); assert.equal(patches.length, 5);
  write(false); flush(); assert.equal(patches.length, 6, 'Object/scalar transitions stay distinct');
  definition.onUnload.call(host);
});
