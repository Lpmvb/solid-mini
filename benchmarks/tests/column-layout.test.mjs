import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { buildColumnLayoutProject } from '../build-wechat-column-layout.mjs';
import { verifyHashes } from '../shared/evidence.mjs';
import { applyWindowOperation } from '../shared/wechat-window.mjs';
import { columnLayoutArms, layoutFixture, layoutSteps, layoutStructureSteps, layoutTemplate,
  replayLayoutPatch, canonicalLayoutView, checkLayoutSample, checkLayoutControls } from '../shared/wechat-column-layout.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const copy = value => JSON.parse(JSON.stringify(value));
async function page(arm) {
  const built = await build({ bundle: true, platform: 'neutral', format: 'cjs', write: false,
    stdin: { contents: `import {installColumnCostPage} from './wechat-column-cost-driver.mjs';
      import {registerColumnLayoutPage} from './wechat-column-layout-driver.mjs';
      installColumnCostPage(()=>registerColumnLayoutPage(${JSON.stringify(arm.shape)}),${JSON.stringify(arm.name)},{clock:'Date.now'});`,
      resolveDir: path.join(root, 'benchmarks'), loader: 'js' } });
  let definition;
  vm.runInNewContext(built.outputFiles[0].text, {
    Page(value) { definition = value; }, console, setTimeout, clearTimeout, queueMicrotask,
    wx: { nextTick: queueMicrotask, getPerformance() { throw new Error('Date.now must bypass the SDK clock'); } },
  });
  const host = { ...definition, data: { __webviewId__: 123 }, setData(patch, callback) {
    replayLayoutPatch(this.data, copy(patch)); queueMicrotask(() => callback?.());
  }, createSelectorQuery() {
    const selectors = [];
    return { select(s) { selectors.push(s); return this; }, selectAll(s) { selectors.push(s); return this; },
      fields() { return this; }, boundingClientRect() { return this; }, exec(callback) {
        const data = host.data, rows = canonicalLayoutView(data, arm), rendered = data.windowVisible ? rows : [];
        const node = dataset => ({ dataset, width: 300, height: 32 });
        callback(selectors.map(s => {
          if (s === '#window-summary') return node({ start: data.windowStart, end: data.windowEnd,
            total: rows.length, visible: data.windowVisible, count: rows.length });
          if (s === '.window-row') return rendered.map(node);
          if (s === '.window-high' || s === '.window-low') {
            return rendered.filter(row => s === '.window-high' ? row.amount >= 20 : row.amount < 20)
              .map(row => node({ id: row.id, amount: row.amount }));
          }
          return null;
        }));
      } };
  } };
  host.onLoad({}); host.onReady({});
  assert.equal(host.__window.clock, 'Date.now');
  return host;
}

test('layout transformations preserve controls and isolate local expressions in named templates', async () => {
  const [flat, split] = await Promise.all(['window-full.wxml', 'window-columns.wxml']
    .map(file => readFile(path.join(root, 'benchmarks/templates', file), 'utf8')));
  const templates = Object.fromEntries(columnLayoutArms.map(arm => [arm.name, layoutTemplate(arm, flat, split)]));
  assert.equal(templates['flat-local'], flat);
  assert.equal(templates['split-index'], split);
  assert.equal(templates['flat-index'].replace(' wx:for-index="rowIndex"', '')
    .replaceAll('listData[rowIndex].amount', 'item.amount'), flat);
  assert.equal(templates['split-object-index'].replaceAll('listDataAmount[rowIndex].amount',
    'listDataAmount[rowIndex]'), split);
  for (const name of ['flat-template', 'split-template']) {
    const row = templates[name].split('</template>')[0];
    assert(!/\bitem\b|\blistData\b|\blistDataAmount\b|\browIndex\b/.test(row), 'Row has local parameters only');
    assert(row.includes('wx:if="{{amount >= 20}}"'));
    assert(row.includes('data-amount="{{amount}}"'));
    assert(row.includes('data-id="{{meta.id}}"'));
    assert(templates[name].includes('wx:key="id"'));
    assert.equal((templates[name].match(/<template is=/g) ?? []).length, 1);
  }
  assert.equal(templates['flat-template'].replace('amount: item.amount', 'amount: listDataAmount[rowIndex]'),
    templates['split-template']);
  assert(templates['split-object-local'].includes('wx:for="{{listDataAmount}}"'));
  assert(!templates['split-object-local'].includes('listDataAmount[rowIndex]'));
  assert(templates['split-object-local'].includes('data-city="{{listData[rowIndex].city}}"'));
  for (const template of Object.values(templates)) {
    assert.equal((template.match(/class="window-row"/g) ?? []).length, 1);
    assert.equal((template.match(/class="window-high"/g) ?? []).length, 1);
    assert.equal((template.match(/class="window-low"/g) ?? []).length, 1);
  }
});

test('native layouts agree on wire controls, preserve keyed structures and stop after unload', async () => {
  const samples = [];
  for (const arm of columnLayoutArms) {
    const host = await page(arm);
    const state = { rows: layoutFixture(100), start: 0, visible: true }, replay = {};
    const accept = async (id, measurement) => {
      const trace = copy(measurement), snapshot = copy(await host.windowSnapshot());
      checkLayoutSample(snapshot, trace, arm, state, replay, id);
      samples.push({ arm: arm.name, id, ...trace });
      if (id === 'install') {
        const withoutNativeId = copy(snapshot); delete withoutNativeId.view.__webviewId__;
        const a = checkLayoutSample(snapshot, trace, arm, state, copy(replay), id);
        const b = checkLayoutSample(withoutNativeId, trace, arm, state, copy(replay), id);
        assert.equal(a.retainedViewBytes, b.retainedViewBytes);
        assert(a.hostViewBytes > b.hostViewBytes);
        const extraOwnedField = copy(snapshot); extraOwnedField.view.unexpected = true;
        assert.throws(() => checkLayoutSample(extraOwnedField, trace, arm, state, copy(replay), id),
          /Independent wire replay/);
        const badRow = copy(snapshot);
        badRow.rows[0].dataset.city += 'wrong';
        assert.throws(() => checkLayoutSample(badRow, trace, arm, state, copy(replay), id), /WXML row 0/);
        const badBranch = copy(snapshot); badBranch.high[0].dataset.amount++;
        assert.throws(() => checkLayoutSample(badBranch, trace, arm, state, copy(replay), id));
        const badTiming = copy(trace); badTiming.submissions[0].nativeMs++;
        assert.throws(() => checkLayoutSample(snapshot, badTiming, arm, state, copy(replay), id), /Timing segments/);
        if (arm.shape === 'object') {
          const badView = copy(snapshot); badView.view.listDataAmount[0].id++;
          assert.throws(() => checkLayoutSample(badView, trace, arm, state, copy(replay), id), /key alignment/);
        }
      }
      if (id === 'visible-one') {
        const badTrace = copy(trace);
        badTrace.patches[0] = '{"windowVisible":false}';
        badTrace.bytes = Buffer.byteLength(badTrace.patches[0]);
        assert.throws(() => checkLayoutSample(snapshot, badTrace, arm, state, copy(replay), id), /Exact patch keys/);
      }
    };
    try {
      await accept('install', await host.windowMeasure(state.rows, true));
      for (const step of [...layoutSteps(100), ...layoutStructureSteps(100)]) {
        applyWindowOperation(state, step.operation);
        await accept(step.id, await host.windowMeasure(step.operation));
      }
      // Reinstall after clear to ensure the page can be reused between sizes.
      state.rows = layoutFixture(30); state.start = 0; state.visible = true;
      const reinstalled = copy(await host.windowMeasure(state.rows, true));
      checkLayoutSample(copy(await host.windowSnapshot()), reinstalled, arm, state, {}, 'install');
    } finally { host.onUnload(); }
    const calls = host.__window.calls;
    assert.equal(host.windowAct({ type: 'update', key: 1, patch: { amount: -1 } }), false);
    await host.windowSettle();
    assert.equal(host.__window.calls, calls);
  }
  for (const id of ['install', ...layoutSteps(100).map(s => s.id), ...layoutStructureSteps(100).map(s => s.id)]) {
    checkLayoutControls(samples.filter(sample => sample.id === id));
  }
  const wrong = copy(samples.filter(sample => sample.id === 'visible-one'));
  wrong.find(sample => sample.arm === 'flat-index').patches[0] = '{"listData[0].amount":21}';
  assert.throws(() => checkLayoutControls(wrong), /Byte-identical/);
  assert.throws(() => checkLayoutControls(wrong.slice(1)), /Missing control/);
});

test('wire replay rejects undocumented paths and object-column misalignment', () => {
  assert.throws(() => replayLayoutPatch({}, { 'other[0]': 1 }), /Unknown layout/);
  assert.throws(() => replayLayoutPatch({}, { 'listDataAmount[0].amount': 1 }), /Missing slot/);
  const arm = columnLayoutArms.find(a => a.shape === 'object');
  assert.throws(() => canonicalLayoutView({ listData: [{ id: 1 }], listDataAmount: [{ id: 2, amount: 20 }] },
    arm), /key alignment/);
});

test('sealed layout build includes every template, driver and contract input', async () => {
  const temporary = await mkdtemp(path.join(tmpdir(), 'solid-mini-column-layout-'));
  try {
    const project = path.join(temporary, 'project');
    await mkdir(project);
    await buildColumnLayoutProject(project);
    const manifest = JSON.parse(await readFile(path.join(project, 'benchmark-build.json')));
    for (const file of ['benchmarks/shared/wechat-column-layout.mjs', 'benchmarks/wechat-column-layout-driver.mjs',
      'benchmarks/wechat-column-cost-driver.mjs', 'benchmarks/tests/column-layout.test.mjs',
      'benchmarks/run-wechat-column-layout.mjs']) assert(manifest.inputs[file], file);
    await verifyHashes(root, manifest.inputs);
    await verifyHashes(project, manifest.artifacts);
    for (const arm of columnLayoutArms) {
      assert(manifest.artifacts[`miniprogram/pages/${arm.name}/index.wxml`]);
      assert(manifest.artifacts[`miniprogram/pages/${arm.name}/index.js`]);
    }
  } finally { await rm(temporary, { recursive: true, force: true }); }
});
