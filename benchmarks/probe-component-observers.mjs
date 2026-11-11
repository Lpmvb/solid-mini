import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { defineComponent, flush } from '../dist/index.js';
import { notifyObservers } from '../tests/native-observers.mjs';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const run = runPaths(root, 'component-observers');
await reserveRun(run);
const prior = globalThis.Component;
try {
  const inputs = await hashFiles(root, ['src/runtime.ts', 'src/binding.ts', 'src/bridge.ts', 'src/list.ts',
    'src/json.ts', 'dist/runtime.js', 'dist/binding.js', 'dist/bridge.js', 'dist/list.js', 'dist/json.js',
    'package-lock.json', 'tests/native-observers.mjs', 'benchmarks/probe-component-observers.mjs',
    'benchmarks/shared/evidence.mjs']);
  const cases = [];
  for (const n of [100, 1000]) {
    for (const wildcard of [true, false]) {
      let native, reads = 0, calls = 0;
      globalThis.Component = definition => { native = definition; };
      defineComponent({ properties: { row: Object }, setup: props => ({ data: {
        revision: () => 0, value: () => { reads++; return props.row; },
      } }) });
      if (wildcard) native.observers = { '**': Object.values(native.observers)[0] };
      const instances = Array.from({ length: n }, (_, id) => ({
        data: {}, properties: { row: { id, amount: id } },
        setData(patch, done) {
          calls++; Object.assign(this.data, structuredClone(patch));
          notifyObservers(native, this, Object.keys(patch)); done();
        },
      }));
      for (const instance of instances) native.lifetimes.attached.call(instance);
      flush();
      const installed = { reads, calls };
      assert.deepEqual(installed, { reads: n * (wildcard ? 2 : 1), calls: n });
      for (const instance of instances) {
        instance.properties.row.amount++;
        notifyObservers(native, instance, ['row.amount']);
      }
      flush();
      for (const instance of instances) {
        assert.deepEqual(instance.data.value, instance.properties.row);
        native.lifetimes.detached.call(instance);
      }
      const updated = { reads, calls };
      assert.deepEqual(updated, { reads: n * (wildcard ? 4 : 2), calls: n * 2 });
      for (const instance of instances) notifyObservers(native, instance, ['row.amount']);
      flush(); assert.deepEqual({ reads, calls }, updated);
      cases.push({ n, observer: wildcard ? 'controlled-global-wildcard' : 'declared-property-subtrees', installed, updated });
    }
  }
  await verifyHashes(root, inputs);
  await writeFile(path.join(run.results, 'probe.json'), JSON.stringify({ runId: run.id,
    state: 'passed', inputs, cases,
    scope: 'Native observer notifications are emulated; only observer registration differs between arms of the current runtime.',
    limits: 'Read/call counts establish redundant reactive work, not simulator timings, WXML behavior, or a native performance ratio.',
  }, null, 2) + '\n', { flag: 'wx' });
  completeRun(run, { cases: cases.length, scope: 'controlled-observer-read-counts' });
  console.log(`Observer probe: ${run.results}`);
} catch (error) { failRun(run, error); throw error; }
finally {
  if (prior === undefined) delete globalThis.Component;
  else globalThis.Component = prior;
}
