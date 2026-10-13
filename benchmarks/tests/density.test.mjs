import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { densityArms, densityFixture, applyDensityPatch } from '../shared/density-cases.mjs';

test('density replay rejects unknown or missing child paths', () => {
  assert.throws(() => applyDensityPatch([], { 'listData[0].amount': 2 }), /Invalid density patch/);
  assert.throws(() => applyDensityPatch([{ id: 1 }], { 'listData[0].other': 2 }), /Invalid density patch/);
});

for (const arm of densityArms) {
  test(`${arm.name}: driver preserves a padded fixture and records actual JSON submissions`, async () => {
    const built = await build({ bundle: true, platform: 'neutral', format: 'cjs', write: false,
      conditions: process.execArgv.includes('--conditions=development') ? ['development'] : ['default'],
      stdin: { contents: `import {registerPage} from './adapters/${arm.adapter}.mjs'; import {installDensityPage} from './wechat-density-driver.mjs'; installDensityPage(registerPage,${JSON.stringify(arm)});`,
        resolveDir: fileURLToPath(new URL('../', import.meta.url)), loader: 'js' } });
    let definition;
    const context = { Page(value) { definition = value; }, console, setTimeout, clearTimeout, queueMicrotask,
      wx: { nextTick: queueMicrotask, getPerformance: () => ({ now: () => performance.now() }) } };
    vm.runInNewContext(built.outputFiles[0].text, context);
    const host = { ...definition, data: {}, setData(patch, callback) {
      this.data.listData = applyDensityPatch(this.data.listData, JSON.parse(JSON.stringify(patch)));
      queueMicrotask(() => callback?.());
    } };
    host.onLoad({});
    const initial = densityFixture({ n: 10, padding: 128 });
    await host.densityReset(initial);
    assert.deepEqual(host.data.listData, initial, 'Reset must preserve schema and field sizes');
    const measured = await host.densityStep(5);
    assert.equal(measured.calls, 1);
    assert.equal(measured.peak, 1);
    assert.equal(measured.pending, 0);
    assert.equal(measured.bytes, Buffer.byteLength(measured.patches[0]));
    const expected = structuredClone(initial);
    for (let i = 0; i < 5; i++) expected[i].amount++;
    assert.deepEqual(applyDensityPatch(structuredClone(initial), JSON.parse(measured.patches[0])), expected);
    assert.deepEqual(host.data.listData, expected);
    host.onUnload?.();
  });
}
