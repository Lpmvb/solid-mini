import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { columnArms, columnOperation, applyColumnOperation } from '../shared/column-cases.mjs';
import { applyColumnPatch, canonicalColumnView } from '../shared/column-view.mjs';
import { uiFixture, initialColumnUiView, checkColumnUi, checkColumnClick } from '../shared/column-ui.mjs';

for (const arm of columnArms) {
  test(`${arm.name}: UI driver keeps key-based taps correct through structures and unload`, async () => {
    const built = await build({ bundle: true, platform: 'neutral', format: 'cjs', write: false,
      conditions: process.execArgv.includes('--conditions=development') ? ['development'] : ['default'],
      stdin: { contents: `import {registerPage} from './adapters/column-comparison.mjs';
        import {installColumnUiPage} from './wechat-column-ui-driver.mjs';
        installColumnUiPage(registerPage,${JSON.stringify(arm)});`,
        resolveDir: fileURLToPath(new URL('../', import.meta.url)), loader: 'js' } });
    let definition;
    vm.runInNewContext(built.outputFiles[0].text, {
      Page(value) { definition = value; }, console, setTimeout, clearTimeout, queueMicrotask,
      wx: { nextTick: queueMicrotask, getPerformance: () => ({ now: () => performance.now() }) },
    });
    const host = { ...definition, data: {}, setData(patch, callback) {
      applyColumnPatch(this.data, JSON.parse(JSON.stringify(patch)));
      queueMicrotask(() => callback?.());
    }, createSelectorQuery() {
      const selections = [];
      const query = { select(selector) { selections.push(selector); return this; },
        selectAll(selector) { selections.push(selector); return this; }, fields() { return this; },
        boundingClientRect() { return this; }, exec(callback) {
          const rows = canonicalColumnView(host.data, arm.split);
          const node = dataset => ({ dataset, width: 300, height: 24 });
          callback(selections.map(selector => selector === '#columns-summary'
            ? node({ count: rows.length })
            : selector === '.columns-row' ? rows.map(node)
            : rows.filter(row => selector === '.columns-high' ? row.amount >= 20 : row.amount < 20)
              .map(row => node({ id: row.id, amount: row.amount }))));
        } };
      return query;
    } };
    const copy = value => JSON.parse(JSON.stringify(value));
    host.onLoad({});
    try {
      for (const type of ['move', 'remove', 'append']) {
        const initial = uiFixture(4);
        await host.columnReset(initial);
        const operation = columnOperation({ n: 4, type });
        await host.columnStep(operation);
        const expected = applyColumnOperation(structuredClone(initial), operation);
        host.columnUiArm();
        const before = copy(await host.columnUiSnapshot());
        checkColumnUi(before, expected);
        const index = type === 'append' ? 4 : 0;
        const key = expected[index].id;
        // Fixture event verifies driver semantics; actual input is a separate simulator gate.
        host.columnTap({ type: 'tap', currentTarget: { dataset: before.rows[index].dataset },
          target: { dataset: { id: -1 } } });
        const after = copy(await host.columnUiSnapshot());
        checkColumnClick(arm, before, after, key);
        const stale = copy(after);
        stale.high = [];
        assert.throws(() => checkColumnUi(stale, after.model), /high count/);
        const wrongEvent = copy(after);
        wrongEvent.events[0].key = -1;
        assert.throws(() => checkColumnClick(arm, before, wrongEvent, key), /currentTarget key/);
      }
      const count = host.__column.calls;
      host.tapBenchmark(-1);
      await host.columnSettle();
      assert.equal(host.__column.calls, count, 'Stale key has no update');
      const retained = host.tapBenchmark.bind(host);
      host.onUnload();
      retained(1);
      await host.columnSettle();
      assert.equal(host.__column.calls, count, 'Retained tap has no update after unload');
    } finally { host.onUnload(); }
  });
}

test('Tap oracle rejects wrong slot patches even if the rendered row is right', () => {
  const beforeRows = uiFixture(4);
  const afterRows = structuredClone(beforeRows);
  afterRows[1].amount = 19;
  const snapshot = rows => ({ model: rows, pending: 0, summary: { dataset: { count: rows.length } },
    rows: rows.map(dataset => ({ dataset, width: 300, height: 24 })),
    high: rows.filter(r => r.amount >= 20).map(r => ({ dataset: { id: r.id, amount: r.amount }, width: 10, height: 10 })),
    low: rows.filter(r => r.amount < 20).map(r => ({ dataset: { id: r.id, amount: r.amount }, width: 10, height: 10 })) });
  const after = snapshot(afterRows);
  const json = JSON.stringify({ 'listDataAmount[0]': 19 });
  Object.assign(after, { events: [{ key: 2, type: 'tap', accepted: true, dataset: beforeRows[1] }],
    trace: { calls: 1, pending: 0, peak: 1, bytes: Buffer.byteLength(json), patches: [json] } });
  assert.throws(() => checkColumnClick(columnArms[1], snapshot(beforeRows), after, 2), /Tap patch replay/);
  assert.deepEqual(canonicalColumnView(initialColumnUiView(beforeRows, true), true), beforeRows);
});
