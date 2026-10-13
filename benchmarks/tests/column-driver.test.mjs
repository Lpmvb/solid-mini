import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { columnArms, columnFixture, columnOperation, applyColumnOperation,
  checkPatchShape } from '../shared/column-cases.mjs';
import { applyColumnPatch, canonicalColumnView } from '../shared/column-view.mjs';

for (const arm of columnArms) {
  test(`${arm.name}: driver normalizes cross-realm rows and measures callback-fenced operations`, async () => {
    const built = await build({ bundle: true, platform: 'neutral', format: 'cjs', write: false,
      conditions: process.execArgv.includes('--conditions=development') ? ['development'] : ['default'],
      stdin: { contents: `import {registerPage} from './adapters/column-comparison.mjs';
        import {installColumnPage} from './wechat-column-driver.mjs';
        installColumnPage(registerPage,${JSON.stringify(arm)});`,
      resolveDir: fileURLToPath(new URL('../', import.meta.url)), loader: 'js' } });
    let definition;
    vm.runInNewContext(built.outputFiles[0].text, {
      Page(value) { definition = value; }, console, setTimeout, clearTimeout, queueMicrotask,
      wx: { nextTick: queueMicrotask, getPerformance: () => ({ now: () => performance.now() }) },
    });
    const host = { ...definition, data: {}, setData(patch, callback) {
      applyColumnPatch(this.data, JSON.parse(JSON.stringify(patch)));
      queueMicrotask(() => callback?.());
    } };
    host.onLoad({});
    try {
      for (const scenario of [
        { id: 'hot', n: 8, type: 'hot', count: 4 },
        { id: 'metadata', n: 8, type: 'metadata', count: 1 },
        ...['append', 'remove', 'move', 'clear'].map(type => ({ id: type, type, n: 8 })),
      ]) {
        const initial = columnFixture(scenario.n);
        const setup = await host.columnReset(initial);
        assert.deepEqual(canonicalColumnView(host.data, arm.split), initial);
        assert(setup.installationMs >= 0);
        assert(setup.installationAndCallbackMs >= setup.installationMs);
        const operation = columnOperation(scenario);
        const measured = await host.columnStep(operation);
        assert.equal(measured.calls, 1);
        assert.equal(measured.peak, 1);
        assert.equal(measured.pending, 0);
        assert(measured.callbackMs >= 0);
        assert(measured.barrierMs >= measured.callbackMs);
        assert.equal(measured.bytes, Buffer.byteLength(measured.patches[0]));
        // Driver arrays come from the VM; compare their JSON boundary values.
        checkPatchShape(arm, scenario, JSON.parse(JSON.stringify(measured.patches)));
        const expected = applyColumnOperation(structuredClone(initial), operation);
        assert.deepEqual(canonicalColumnView(host.data, arm.split), expected, scenario.id);
        const replay = arm.split
          ? { listData: initial.map(({ amount, ...meta }) => meta),
            listDataAmount: initial.map(row => row.amount) }
          : { listData: structuredClone(initial) };
        for (const json of measured.patches) applyColumnPatch(replay, JSON.parse(json));
        assert.deepEqual(canonicalColumnView(replay, arm.split), expected);
      }
    } finally { host.onUnload(); }
  });
}
