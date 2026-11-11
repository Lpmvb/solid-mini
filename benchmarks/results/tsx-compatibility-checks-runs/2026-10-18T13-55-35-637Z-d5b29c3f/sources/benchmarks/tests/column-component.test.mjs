import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { access, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { buildColumnComponentProject } from '../build-wechat-column-component.mjs';
import { verifyHashes } from '../shared/evidence.mjs';
import { applyWindowOperation } from '../shared/wechat-window.mjs';
import { componentArms, componentFixture, componentSteps, componentStructureSteps,
  componentTemplate, componentKeysFor, checkComponentSample, checkComponentControls,
  rowsOf } from '../shared/wechat-component.mjs';
import { layoutTemplate } from '../shared/wechat-column-layout.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const copy = value => JSON.parse(JSON.stringify(value));
const axisOf = arm => ({ shape: arm.shape, props: arm.shape === 'flat' ? 'row' : arm.props, window: !!arm.window });
const pageEntry = (arm, options = {}) => arm.component
  ? `import {installComponentPage, registerComponentColumnPage} from './wechat-column-component-driver.mjs';
     installComponentPage(registerComponentColumnPage,${JSON.stringify(axisOf(arm))},${JSON.stringify({ clock: 'Date.now', ...options })});`
  : `import {installColumnCostPage} from './wechat-column-cost-driver.mjs';
     import {registerColumnLayoutPage} from './wechat-column-layout-driver.mjs';
     installColumnCostPage(()=>registerColumnLayoutPage(${JSON.stringify(arm.shape)}),${JSON.stringify(arm.name)},{clock:'Date.now'});`;
const componentEntry = arm => `benchmarks/wechat/component/${arm.component === 'framework' ? 'framework-row.js'
  : arm.component === 'framework-sync' ? 'framework-sync-row.js'
  : arm.component === 'native-value' ? 'native-value-row.js'
  : arm.component === 'native-deferred' ? 'native-deferred-row.js'
  : arm.component === 'vue' ? 'vue-row.js'
  : arm.component === 'public' ? 'public-row.js'
  : arm.component === 'public-list' ? 'public-list-row.js' : 'row.js'}`;
// Arms are looked up by name: the matrix gains controls over time, and an index
// would silently retarget a test at a different component boundary.
const armNamed = name => {
  const arm = componentArms.find(candidate => candidate.name === name);
  assert(arm, `Unknown component arm: ${name}`);
  return arm;
};

// Minimal AppService: the page owns `componentRows`, and every change to that
// array creates, updates or destroys the matching component instances exactly
// like the simulator. What the shared witness counts is each component's own
// setData, because the page callback does not prove a component view converged.
function appservice({ notifyAfterAttached = false, nativeGroups = false } = {}) {
  const pages = [], components = [], tasks = [], writes = [], app = {};
  const groups = [];
  let activeGroup;
  const tick = () => { while (tasks.length) tasks.shift()(); };
  const apply = (data, patch) => {
    for (const [key, value] of Object.entries(patch)) {
      const match = /^(\w+)\[(\d+)\](?:\.([\w.]+))?$/.exec(key);
      if (!match) { data[key] = copy(value); continue; }
      const [, name, index, nested] = match;
      if (!Array.isArray(data[name])) throw new Error(`Missing array for ${key}`);
      if (!nested) { data[name][Number(index)] = copy(value); continue; }
      const [group, field] = nested.split('.');
      const item = data[name][Number(index)];
      if (field) item[group] = { ...item[group], [field]: copy(value) };
      else item[group] = copy(value);
    }
  };
  // WeChat matches observers per write: `**` covers properties *and* data,
  // while an explicit field list only covers the properties it names. Replaying
  // a data write through `**` is what catches a component that acknowledges
  // through its own setData and would therefore retrigger itself forever; the
  // counter turns that loop into a failure instead of a hang.
  const notify = (definition, kind, changed) => {
    definition.__observerDepth = (definition.__observerDepth ?? 0) + 1;
    try {
      if (definition.__observerDepth > 8) throw new Error(`${kind} observers did not settle`);
      for (const [key, observer] of Object.entries(components[0].observers ?? {})) {
        const listed = key.split(',').some(name => changed.includes(name.trim().replace(/\.\*\*$/, '')));
        if (key === '**' || (kind === 'properties' && listed)) observer.call(definition, definition.data[key]);
      }
    } finally { definition.__observerDepth--; }
  };
  const instance = item => {
    const definition = { ...components[0], data: copy(components[0].data ?? {}) };
    definition.properties = { ...copy(item), scalar: components[0].__scalar === true };
    for (const [key, property] of Object.entries(components[0].properties ?? {})) {
      if (!(key in definition.properties)) definition.properties[key] = copy(property.value ?? null);
    }
    Object.assign(definition.data, definition.properties);
    for (const name of ['triggerEvent', 'createIntersectionObserver', 'createMediaQueryObserver',
      'selectComponent', 'selectAllComponents', 'selectOwnerComponent', 'getRelationNodes', 'getTabBar',
      'getPageId', 'animate', 'clearAnimation', 'getOpenerEventChannel', 'applyAnimatedStyle',
      'clearAnimatedStyle', 'setUpdatePerformanceListener', 'getPassiveEvent', 'setPassiveEvent',
      'setInitialRenderingCache']) definition[name] = () => {};
    Object.assign(definition, components[0].methods);
    if (nativeGroups) {
      definition.getPageId = () => 'component-test-page';
      definition.groupSetData = function(callback) {
        assert.equal(this, definition, 'Native capability keeps its receiver');
        assert.equal(activeGroup, undefined);
        const members = activeGroup = [];
        try { callback(); } finally { activeGroup = undefined; groups.push(members); }
      };
    }
    // Keep every write a component instance makes to its own view: the native
    // control arm exists to match what the framework arm publishes, so the
    // payload shape has to be asserted, not assumed.
    definition.writes = [];
    definition.setData = (patch, callback) => {
      // The scope exposes shared counters rather than this definition, so the
      // payload log is collected beside the instances instead of on them.
      definition.writes.push(copy(patch));
      writes.push(copy(patch));
      activeGroup?.push(definition);
      for (const [key, value] of Object.entries(copy(patch))) {
        const parts = key.replace(/\[(\d+)\]/g, '.$1').split('.');
        let target = definition.data;
        for (const part of parts.slice(0, -1)) target = target[part];
        target[parts.at(-1)] = value;
      }
      tasks.push(() => callback?.());
      // A component's callback is delivered later than the page's own write, so
      // the page write alone must not be taken as proof the component settled.
      // The page drains this queue inline; the microtask also covers a
      // submission that a deferred scheduler delivers after the write.
      queueMicrotask(tick);
      if (Object.keys(patch).length) notify(definition, 'data', Object.keys(patch));
    };
    // The page cannot select inside the component's tree, so the harness
    // answers the instance's own query from the props the component holds,
    // which is what its WXML binds.
    definition.createSelectorQuery = () => {
      const selectors = [];
      const query = {
        select(selector) { selectors.push(selector); return query; },
        fields() { return query; },
        exec(callback) {
          const { row, meta, hot, amount, scalar } = definition.properties;
          const value = components[0].__list ? definition.data.items[0]
            : components[0].__framework ? definition.data.value
            : row ?? { ...meta, amount: scalar ? amount : hot?.amount };
          const branch = { dataset: { id: value.id, amount: value.amount }, width: 300, height: 32 };
          const values = { '.window-row': { dataset: value, width: 300, height: 32 },
            '.window-high': value.amount >= 20 ? branch : null,
            '.window-low': value.amount < 20 ? branch : null };
          callback(selectors.map(selector => values[selector]));
        },
      };
      return query;
    };
    components[0].lifetimes?.created?.call(definition);
    if (!notifyAfterAttached) notify(definition, 'properties', Object.keys(definition.properties));
    components[0].lifetimes?.attached?.call(definition);
    definition.__writesAtAttachReturn = definition.writes.length;
    if (notifyAfterAttached) notify(definition, 'properties', Object.keys(definition.properties));
    return definition;
  };
  const identity = item => item.id;
  const sync = host => {
    const rendered = host.data.windowVisible === false ? [] : (host.data.componentRows ?? []);
    const held = host.__instances ?? [];
    const keyed = new Map(held.map(instance => [identity(instance.properties), instance]));
    const next = rendered.map(item => {
      assert.notEqual(item.id, undefined, 'wx:key="id" requires a top-level props key');
      const existing = keyed.get(item.id);
      if (existing) {
        keyed.delete(item.id);
        existing.properties = { ...copy(item), scalar: existing.properties.scalar };
        Object.assign(existing.data, existing.properties);
        notify(existing, 'properties', Object.keys(item));
        return existing;
      }
      return instance(item);
    });
    for (const dropped of keyed.values()) dropped.lifetimes?.detached?.call(dropped);
    host.__instances = next;
  };
  const load = async (arm, options = {}) => {
    components.length = 0;
    const conditions = process.execArgv.includes('--conditions=development') ? ['development'] : ['default'];
    // The real component bundle is built with this production define, so Vue
    // Mini's dev-only branches cannot become the difference the VM sees.
    const define = { 'process.env.NODE_ENV': '"production"' };
    const [page, component] = await Promise.all([
      build({ bundle: true, platform: 'neutral', format: 'cjs', write: false, conditions, define,
        stdin: { contents: pageEntry(arm, options), resolveDir: path.join(root, 'benchmarks'), loader: 'js' } }),
      build({ bundle: true, platform: 'neutral', format: 'cjs', write: false, conditions, define,
        entryPoints: [path.join(root, componentEntry(arm))] }),
    ]);
    // The sandbox mirrors the AppService globals the page can rely on: it has
    // no `structuredClone`, so a driver that reaches for it fails here the same
    // way it failed in the simulator instead of passing in node only.
    const sandbox = { console, setTimeout, clearTimeout, queueMicrotask,
      getApp: () => app, wx: { nextTick: queueMicrotask,
        getPerformance() { throw new Error('Date.now must bypass the SDK clock'); } },
      Page(definition) { pages.push(definition); },
      Component(definition) { components.push(definition); } };
    const context = vm.createContext(sandbox);
    vm.runInContext(component.outputFiles[0].text, context, { filename: `${arm.name}-component.cjs` });
    components[0].__scalar = arm.props === 'scalar' && !!arm.component;
    components[0].__list = arm.component === 'public-list';
    components[0].__framework = ['framework', 'framework-sync', 'native-value', 'native-deferred', 'vue', 'public'].includes(arm.component);
    vm.runInContext(page.outputFiles[0].text, context, { filename: `${arm.name}.cjs` });
    const host = pages.pop();
    host.data = { __webviewId__: 123 };
    // The page's callback is its own delivery: the component queue drains after
    // the page write returns, which is what makes the component confirmation a
    // separate fence rather than a byproduct of the page barrier.
    host.setData = (patch, callback) => { apply(host.data, patch); sync(host); callback?.(); tick(); };
    // The witness stays the driver's own windowSnapshot; the harness only
    // answers the selector query it runs, from the page data the template
    // binds. A field the real driver never publishes must fail here instead of
    // passing in Node and only breaking against the simulator.
    host.createSelectorQuery = () => {
      const selectors = [];
      const query = {
        select(selector) { selectors.push(selector); return query; },
        selectAll(selector) { selectors.push(selector); return query; },
        fields() { return query; },
        boundingClientRect() { return query; },
        exec(callback) {
          const values = {
            '#window-summary': { dataset: { start: host.data.windowStart, end: host.data.windowEnd,
              total: host.data.windowTotal, visible: host.data.windowVisible,
              count: host.data.listData?.length ?? 0 }, width: 300, height: 24 },
            '.window-row': [], '.window-high': [], '.window-low': [],
            '#window-before': null, '#window-after': null,
          };
          callback(selectors.map(selector => values[selector]));
        },
      };
      return query;
    };
    host.onLoad({}); host.onReady({});
    host.__instanceWrites = writes;
    host.__nativeGroups = groups;
    assert.equal(host.__window.clock, 'Date.now');
    return host;
  };
  return { load };
}

async function page(arm, options = {}) {
  const harness = appservice();
  const host = await harness.load(arm, options);
  return host;
}

test('component templates keep the page layout and move only the row boundary', async () => {
  const [flat, split] = await Promise.all(['window-full.wxml', 'window-columns.wxml']
    .map(file => readFile(path.join(root, 'benchmarks/templates', file), 'utf8')));
  const templates = Object.fromEntries(componentArms.map(arm => [arm.name, componentTemplate(arm, flat, split)]));
  for (const arm of componentArms) {
    const template = templates[arm.name];
    if (!arm.component) {
      assert.equal(template, layoutTemplate(arm, flat, split), `${arm.name} keeps the page template`);
      assert(!template.includes('<row-view '), `${arm.name} renders no row component`);
      continue;
    }
    assert(template.includes('wx:for="{{componentRows}}" wx:key="id"'), `${arm.name} iterates the props array`);
    assert.equal((template.match(/<row-view /g) ?? []).length, 1, `${arm.name} renders one row component`);
    assert(!/<row-view[^>]*wx:for=/.test(template), `${arm.name} puts wx:for on the block`);
    // The row body lives in the component's own WXML, not in the page.
    assert(template.includes('wx:if="{{windowVisible}}"'), `${arm.name} keeps the visibility branch`);
    assert(!template.includes('window-high'), `${arm.name} keeps the row markup out of the page`);
  }
  assert(templates['flat-component'].includes('row="{{item.row}}"'));
  assert(templates['split-component-hot'].includes('meta="{{item.meta}}" hot="{{item.hot}}"'));
  for (const name of ['split-component-scalar', 'framework-split-component', 'column-list-component',
    'vue-split-component', 'framework-sync-component', 'public-component', 'public-list-component']) {
    assert(templates[name].includes('meta="{{item.meta}}" amount="{{item.amount}}" scalar="{{true}}"'), name);
  }
});

test('row props rebuild the page model and the window arm publishes only its slice', () => {
  const rows = componentFixture(40);
  for (const arm of componentArms.filter(arm => arm.component)) {
    const payload = rowsOf(axisOf(arm), rows, 0, true);
    assert.equal(payload.length, arm.window ? 30 : 40, `${arm.name} props count`);
    const first = payload[0];
    assert.deepEqual(payload.map(item => item.id), rows.slice(0, payload.length).map(row => row.id),
      `${arm.name} props keys match wx:key`);
    assert.deepEqual(first.row ?? { ...first.meta, amount: first.hot?.amount ?? first.amount },
      rows[0], arm.name);
    if (arm.props === 'hot') assert.deepEqual(payload[0].hot, { id: rows[0].id, amount: rows[0].amount });
    const hidden = rowsOf(axisOf(arm), rows, 0, false);
    if (arm.window) assert.deepEqual(hidden, [], `${arm.name} drops its slice while hidden`);
    else assert.equal(hidden.length, 40, `${arm.name} keeps its props array while hidden`);
  }
  assert.deepEqual(rowsOf(axisOf(armNamed('split-component-hot')), rows, 0, true).length, 40, 'Non-windowed arms render every row');
});

test('a component boundary is exercised per rendered row and gates the witness', async () => {
  const controls = [];
  for (const arm of componentArms.filter(arm => arm.component)) {
    const host = await page(arm);
    const state = { rows: componentFixture(100), start: 0, visible: true }, replay = {};
    const accept = async (id, measurement, structural = false) => {
      const trace = copy(measurement), snapshot = copy(await host.windowSnapshot());
      const model = copy(await host.windowComponentRows());
      checkComponentSample(snapshot, trace, arm, state, replay, id, model);
      if (arm.component && !structural) controls.push({ id, arm, patch: trace.patches[0] });
      if (id === 'install' && !arm.window) {
        assert.equal(trace.componentInstances, 100, 'One instance per rendered row');
        assert(trace.componentCalls >= 100, 'Every row component submitted');
        assert(trace.componentCalls / trace.componentInstances <= 2, 'Per-row submission bound');
      }
      if (id === 'install' && arm.window) assert.equal(trace.componentInstances, 30, 'Only the window is a component');
      if (id === 'visible-one') {
        const wrong = copy(snapshot);
        wrong.rows[0].dataset.amount += 5;
        assert.throws(() => checkComponentSample(wrong, trace, arm, state, copy(replay), id, model), /row 0/);
        const wrongProps = copy(model);
        const first = wrongProps[0];
        if (first.row) first.row.amount = 99;
        else if (first.hot) first.hot.amount = 99;
        else first.amount = 99;
        assert.throws(() => checkComponentSample(snapshot, trace, arm, state, copy(replay), id, wrongProps),
          /rebuild the business model|rebuild the rendered slice/);
        const pending = copy(snapshot);
        pending.componentPending = 1;
        assert.throws(() => checkComponentSample(pending, trace, arm, state, copy(replay), id, model),
          /Component callbacks settled/);
        const wrongBranch = copy(snapshot);
        wrongBranch.high[0].dataset.amount++;
        assert.throws(() => checkComponentSample(wrongBranch, trace, arm, state, copy(replay), id, model));
        const wrongView = copy(snapshot);
        wrongView.view.listData[0].city = 'stale';
        assert.throws(() => checkComponentSample(wrongView, trace, arm, state, copy(replay), id, model),
          /wire replay/);
        const wrongTiming = copy(trace);
        wrongTiming.submissions[0].nativeMs += 5;
        assert.throws(() => checkComponentSample(snapshot, wrongTiming, arm, state, copy(replay), id, model),
          /Timing segments/);
      }
      return trace;
    };
    await accept('install', await host.windowMeasure(state.rows, true));
    for (const step of componentSteps(100)) {
      applyWindowOperation(state, step.operation);
      await accept(step.id, await host.windowMeasure(copy(step.operation)));
    }
    for (const step of componentStructureSteps(100)) {
      applyWindowOperation(state, step.operation);
      await accept(step.id, await host.windowMeasure(copy(step.operation)), true);
    }
    assert.equal(host.__componentStats().instances, 0, `${arm.name} unloads every component instance`);
  }
  // Only non-structural steps are collected, so every listed step compares the
  // arms that published a page patch of the same data shape. The scalar shape
  // holds three non-windowed component arms; the flat shape holds one, which
  // has nothing to compare against inside this harness.
  const scalarArms = componentArms.filter(arm => arm.component && arm.shape === 'scalar' && !arm.window);
  for (const id of ['install', 'visible-one', 'metadata-one', 'hidden-one']) {
    assert.equal(checkComponentControls(controls.filter(item => item.id === id)), scalarArms.length,
      `${id} compares every non-windowed scalar component arm`);
  }
});

test('framework components settle after hide, show and scaling from 1000 to 5000 rows', async () => {
  const arm = componentArms.find(arm => arm.component === 'framework');
  const host = await page(arm);
  const state = { rows: componentFixture(1000), start: 0, visible: true }, replay = {};
  const accept = async (id, trace) => checkComponentSample(copy(await host.windowSnapshot()),
    copy(trace), arm, state, replay, id, copy(host.windowComponentRows()));
  await accept('install', await host.windowMeasure(state.rows, true));
  for (const visible of [false, true]) {
    const operation = { type: 'visible', visible };
    applyWindowOperation(state, operation);
    await accept(visible ? 'show' : 'hide', await host.windowMeasure(operation));
  }
  state.rows = componentFixture(5000);
  const trace = await host.windowMeasure(state.rows, true);
  await accept('install', trace);
  assert.equal(trace.componentInstances, 5000);
  assert.equal(trace.componentPending, 0);
  assert(trace.componentCalls >= 5000, 'Every framework row confirms its view');
  applyWindowOperation(state, { type: 'clear' });
  await accept('clear', await host.windowMeasure({ type: 'clear' }));
  assert.equal(host.__componentStats().instances, 0);
});

test('deferred native and internal bridge controls preserve native groups and independent acknowledgements', async () => {
  for (const name of ['framework-split-component', 'native-deferred-component']) {
  const host = await appservice({ nativeGroups: true }).load(armNamed(name));
  const rows = componentFixture(40);
  const trace = await host.windowMeasure(rows, true);
  assert.equal(trace.componentCalls, rows.length);
  assert.equal(trace.componentPending, 0);
  assert(host.__nativeGroups.some(members => new Set(members).size === rows.length),
    'Settled writes share the real page capability instead of losing it in the counting adapter');
  assert.equal((await host.windowSnapshot()).rows.length, rows.length);
  }
});

test('Vue row projection skips equal keyed moves but publishes every changed row field', async () => {
  const host = await page(armNamed('vue-split-component'));
  const rows = componentFixture(40);
  await host.windowMeasure(rows, true);
  const move = { type: 'move', key: rows.at(-1).id, to: 0 };
  assert.equal((await host.windowMeasure(move)).componentCalls, 0,
    'Reordering equal row projections does not rewrite every component');
  const fields = { type: 'different', city: 'other', limit: 1234, amount: 99,
    valid: !host.windowModel()[0].valid, date: 'changed' };
  for (const [field, value] of Object.entries(fields)) {
    const next = copy(host.windowModel());
    next[0][field] = value;
    const trace = await host.windowMeasure(next, true);
    assert.equal(trace.componentCalls, 1, field);
    assert.equal((await host.windowSnapshot()).rows[0].dataset[field], value, field);
  }
});

test('the native value control publishes the framework component payload without the scheduler', async () => {
  const rows = componentFixture(40);
  const expected = rows[0];
  // The two owned-view arms must differ only in their scheduler: a component
  // that submits `revision` alone renders the row from its properties, so
  // comparing it against the framework arm would measure the payload instead
  // of the reactive boundary.
  for (const name of ['native-value-component', 'native-deferred-component', 'framework-split-component',
    'vue-split-component', 'framework-sync-component', 'public-component']) {
    const host = await page(armNamed(name));
    const trace = await host.windowMeasure(rows, true);
    assert.equal(trace.componentInstances, rows.length, `${name} renders one instance per row`);
    assert.equal(trace.componentCalls, rows.length, `${name} submits once per instance on install`);
    const writes = host.__instanceWrites;
    assert.equal(writes.length, rows.length, `${name} writes one frame per instance`);
    for (const patch of writes) {
      assert.deepEqual(Object.keys(patch).sort(), ['revision', 'value'], `${name} writes revision + value`);
      assert.deepEqual(patch.value, rows.find(row => row.id === patch.value.id), `${name} writes the row it owns`);
    }
    // The row lives in the component's own data, which is what the component
    // WXML binds; a page-level props array would prove nothing about it.
    assert.deepEqual((await host.windowSnapshot()).rows[0].dataset, expected, `${name} renders its owned row`);
  }
  // The props-rendered arm stays the payload-different control it was: it
  // acknowledges a revision and renders from the properties the page gave it,
  // so it cannot stand in for the owned-view arms.
  const propsHost = await page(armNamed('split-component-scalar'));
  await propsHost.windowMeasure(rows, true);
  const propsWrites = propsHost.__instanceWrites;
  assert.equal(propsWrites.length, rows.length, 'Props arm acknowledges once per instance');
  for (const patch of propsWrites) {
    assert.deepEqual(Object.keys(patch), ['revision'], 'Props arm never publishes a row copy');
  }
});

test('synchronous initial Solid submission stays in attached and preserves later request fencing', async () => {
  for (const notifyAfterAttached of [false, true]) {
    for (const name of ['framework-split-component', 'framework-sync-component', 'public-component', 'public-list-component']) {
      const arm = armNamed(name);
      const host = await appservice({ notifyAfterAttached }).load(arm);
      const trace = await host.windowMeasure(componentFixture(4), true);
      const sync = ['framework-sync', 'public', 'public-list'].includes(arm.component);
      for (const instance of host.__instances) {
        assert.equal(instance.__writesAtAttachReturn, Number(sync), `${name} attached boundary`);
      }
      assert.equal(trace.componentPeak, 1, 'A late initial notification cannot overlap native requests');
      assert.equal(trace.componentPending, 0);
      assert.equal(trace.componentCalls, 4 * (['framework-sync', 'public-list'].includes(arm.component)
        && notifyAfterAttached ? 2 : 1), `${name} notification order ${notifyAfterAttached}`);
      await host.windowMeasure({ type: 'visible', visible: false });
      assert.equal(host.__componentStats().instances, 0, 'Unmount disposes the initial scope');
    }
  }
});

test('component witnesses reject missing and duplicate rendered row identities', async () => {
  const host = await page(armNamed('split-component-scalar'));
  await host.windowMeasure(componentFixture(40), true);
  const [first, second] = host.__componentInstances;
  const original = first.witness;
  first.witness = async () => ({ row: null });
  await assert.rejects(host.windowSnapshot(), /witness ids invalid/);
  assert.equal(host.__componentWitnessFailure.measured[0].row, null, 'Keep rejected native query results');
  first.witness = second.witness;
  await assert.rejects(host.windowSnapshot(), /witness ids invalid/);
  first.witness = original;
  assert.equal((await host.windowSnapshot()).rows.length, 40);
  assert.equal(host.__componentWitnessFailure, undefined, 'Successful reads release stale counterexamples');
  await host.windowMeasure({ type: 'visible', visible: false });
  assert.equal(host.data.componentRows.length, 40, 'Hidden props remain retained');
  assert.equal((await host.windowSnapshot()).rows.length, 0, 'Hidden props require no row witness');
});

test('component witnesses reject bijective wrong-target queries and colliding native node IDs', async () => {
  const host = await page(armNamed('split-component-scalar'));
  await host.windowMeasure(componentFixture(40), true);
  const [first, second] = host.__componentInstances;
  const a = first.witness, b = second.witness;
  first.witness = async () => ({ ...await b(), identity: (await a()).identity });
  second.witness = async () => ({ ...await a(), identity: (await b()).identity });
  await assert.rejects(host.windowSnapshot(), /query identity differs/,
    'Unique returned IDs must not hide each query addressing the wrong component');
  assert.equal(host.__componentWitnessFailure.measured.length, 40);
  first.witness = async () => ({ ...await a(), identity: { ...(await a()).identity, nativeId: 'collision' } });
  second.witness = async () => ({ ...await b(), identity: { ...(await b()).identity, nativeId: 'collision' } });
  await assert.rejects(host.windowSnapshot(), /native node identities collide/);
  first.witness = a; second.witness = b;
  assert.equal((await host.windowSnapshot()).rows.length, 40);
});

test('component props keys are the only additive page keys', () => {
  for (const arm of componentArms) {
    assert.deepEqual(componentKeysFor(arm, 'install', 100), arm.component ? ['componentRows'] : []);
    // Only a windowed page republishes its props array when the range moves.
    assert.deepEqual(componentKeysFor(arm, 'range', 100), arm.component && arm.window ? ['componentRows'] : []);
    const update = componentKeysFor(arm, 'visible-one', 100);
    if (!arm.component) assert.deepEqual(update, []);
    else {
      assert.equal(update.length, 1);
      const index = update[0];
      assert(index.startsWith('componentRows[0]'), index);
      assert(index.includes(arm.shape === 'flat' ? '.row.amount' : arm.props === 'hot' ? '.hot.amount' : '.amount'), index);
    }
  }
  // A row step on an empty page must be refused instead of naming row -1.
  assert.throws(() => componentKeysFor({ shape: 'scalar', component: true, props: 'scalar' }, 'visible-one', 0),
    /non-empty page/);
  assert.deepEqual(componentKeysFor(armNamed('split-component-hot'), 'hidden-range', 100), []);
  assert.deepEqual(componentKeysFor(armNamed('column-list-component'), 'hidden-range', 100), ['componentRows']);
});

test('sealed component build registers a component per arm and covers its sources', async () => {
  const temporary = await mkdtemp(path.join(tmpdir(), 'solid-mini-column-component-'));
  try {
    const project = path.join(temporary, 'project');
    await mkdir(project);
    await buildColumnComponentProject(project);
    const manifest = JSON.parse(await readFile(path.join(project, 'benchmark-build.json')));
    for (const file of ['benchmarks/shared/wechat-component.mjs', 'benchmarks/shared/component-rows.mjs',
      'benchmarks/wechat-column-component-driver.mjs', 'benchmarks/wechat/component/row.js',
      'benchmarks/wechat/component/framework-row.js', 'benchmarks/wechat/component/framework.wxml',
      'benchmarks/wechat/component/vue-row.js', 'benchmarks/wechat/component/public-row.js',
      'benchmarks/wechat/component/public-row.mjs', 'benchmarks/wechat/component/public-list-row.js',
      'benchmarks/wechat/component/witness.mjs',
      'benchmarks/wechat/component/public-list.wxml', 'src/binding.ts',
      'benchmarks/tests/column-component.test.mjs', 'benchmarks/run-wechat-column-component.mjs']) {
      assert(manifest.inputs[file], file);
    }
    await verifyHashes(root, manifest.inputs);
    await verifyHashes(project, manifest.artifacts);
    const read = file => readFile(path.join(project, file), 'utf8');
    const source = file => readFile(path.join(root, file), 'utf8');
    for (const [dir, file] of [['row', 'wire'], ['row-flat', 'flat'], ['row-framework', 'framework'],
      ['row-native-value', 'framework'], ['row-native-deferred', 'framework'], ['row-vue', 'framework'], ['row-public', 'framework'], ['row-public-list', 'public-list']]) {
      for (const extension of ['js', 'json', 'wxml']) {
        assert(manifest.artifacts[`miniprogram/components/${dir}/index.${extension}`], `${dir}/${extension}`);
      }
      assert.equal(await read(`miniprogram/components/${dir}/index.wxml`),
        await source(`benchmarks/wechat/component/${file}.wxml`));
    }
    for (const arm of componentArms) {
      const wxml = await read(`miniprogram/pages/${arm.name}/index.wxml`);
      assert.equal(wxml, componentTemplate(arm, await source('benchmarks/templates/window-full.wxml'),
        await source('benchmarks/templates/window-columns.wxml')));
      assert(manifest.artifacts[`miniprogram/pages/${arm.name}/index.js`]);
      const config = JSON.parse(await read(`miniprogram/pages/${arm.name}/index.json`));
      if (!arm.component) assert.deepEqual(config, {});
      else assert.match(config.usingComponents['row-view'], /^\.\.\/\.\.\/components\/row/);
    }
    assert.deepEqual(JSON.parse(await read('miniprogram/app.json')).pages,
      ['pages/startup/index', ...componentArms.map(arm => `pages/${arm.name}/index`)]);
    const app = JSON.parse(await read('miniprogram/app.json'));
    assert(!Object.hasOwn(app, 'componentFramework'));
    assert(!Object.hasOwn(app, 'glassEaselWebview'));
    assert(!Object.hasOwn(app.window, 'glassEaselWebview'));
    assert(!Object.hasOwn(app, 'lazyCodeLoading'));
  } finally { await rm(temporary, { recursive: true, force: true }); }
});

test('engine candidates change only requested configuration and reject incomplete enablement before writing', async () => {
  const temporary = await mkdtemp(path.join(tmpdir(), 'solid-mini-component-engine-'));
  try {
    const rejected = path.join(temporary, 'rejected');
    for (const options of [{ componentFramework: 'unknown' }, { glassEaselWebview: 'true' }, { glassEaselWebview: true },
      { lazyCodeLoading: 'unknown' }, { pageGlassEaselWebview: 'true' }, { pageGlassEaselWebview: true }]) {
      await assert.rejects(() => buildColumnComponentProject(rejected, options));
      await assert.rejects(() => access(rejected), { code: 'ENOENT' });
    }
    const projects = [path.join(temporary, 'default'), path.join(temporary, 'enabled'), path.join(temporary, 'page-enabled')];
    await buildColumnComponentProject(projects[0]);
    const enablement = { componentFramework: 'glass-easel', glassEaselWebview: true, lazyCodeLoading: 'requiredComponents' };
    await buildColumnComponentProject(projects[1], enablement);
    await buildColumnComponentProject(projects[2], { ...enablement, pageGlassEaselWebview: true });
    const manifests = await Promise.all(projects.map(async project => JSON.parse(await readFile(path.join(project, 'benchmark-build.json')))));
    for (const [file, hash] of Object.entries(manifests[0].artifacts)) {
      if (file === 'miniprogram/app.json' || file === 'miniprogram/app.js') continue;
      assert.equal(manifests[1].artifacts[file], hash, file);
    }
    const apps = await Promise.all(projects.map(async project => JSON.parse(await readFile(path.join(project, 'miniprogram/app.json')))));
    assert.deepEqual(apps[1], { ...apps[0], componentFramework: enablement.componentFramework,
      lazyCodeLoading: enablement.lazyCodeLoading, window: { ...apps[0].window, glassEaselWebview: true } });
    assert.deepEqual(apps[2], apps[1]);
    for (const [file, hash] of Object.entries(manifests[1].artifacts)) {
      if (file === 'miniprogram/app.js') continue;
      if (file.startsWith('miniprogram/pages/') && file.endsWith('/index.json')) {
        const configs = await Promise.all(projects.slice(1).map(async p => JSON.parse(await readFile(path.join(p, file)))));
        assert.deepEqual(configs[1], { ...configs[0], glassEaselWebview: true }, file);
      } else assert.equal(manifests[2].artifacts[file], hash, file);
    }
    for (let i = 0; i < projects.length; i++) await verifyHashes(projects[i], manifests[i].artifacts);
  } finally { await rm(temporary, { recursive: true, force: true }); }
});

test('the component barrier budget is sealed into the build and enforced by the driver', async () => {
  const temporary = await mkdtemp(path.join(tmpdir(), 'solid-mini-column-component-budget-'));
  const previous = process.env.WECHAT_COLUMN_COMPONENT_SETTLE_MS;
  try {
    // A budget below the default is rejected instead of silently shortening the
    // harness fence, and an accepted one is baked into the sealed page entry so
    // an archive proves which budget accepted its steps.
    process.env.WECHAT_COLUMN_COMPONENT_SETTLE_MS = '1000';
    await assert.rejects(() => buildColumnComponentProject(path.join(temporary, 'rejected')),
      /at least the 45000 ms default/);
    process.env.WECHAT_COLUMN_COMPONENT_SETTLE_MS = '60000';
    const project = path.join(temporary, 'accepted');
    await mkdir(project);
    await buildColumnComponentProject(project);
    const sealed = await readFile(path.join(project, 'miniprogram/pages/framework-split-component/index.js'), 'utf8');
    // Read the number instead of matching its literal: the sealed entry is
    // minified, so the same budget can be written as 60000 or 6e4.
    const sealedBudget = /settleBudgetMs:([0-9.e+]+)/.exec(sealed);
    assert(sealedBudget, 'The sealed component entry states its barrier budget');
    assert.equal(Number(sealedBudget[1]), 60000);
    const baseline = await readFile(path.join(project, 'miniprogram/pages/flat-local/index.js'), 'utf8');
    // The shared window driver now states the same default explicitly. A
    // page-level arm keeps the 45000 ms default while the configured budget
    // reaches the component arms, so the assertion pins both numbers instead
    // of the mere presence of the option name.
    const stripped = baseline.replace(/45e3|45000/g, '');
    assert.doesNotMatch(stripped, /4[5-9]000|6e4/,
      'The page-level baseline keeps the default barrier budget');
  } finally {
    if (previous === undefined) delete process.env.WECHAT_COLUMN_COMPONENT_SETTLE_MS;
    else process.env.WECHAT_COLUMN_COMPONENT_SETTLE_MS = previous;
    await rm(temporary, { recursive: true, force: true });
  }
  // The enforced budget is the configured one, not the built-in default: an
  // instance that never acknowledges must fail with the budget it was given.
  const arm = componentArms.find(arm => arm.component === 'framework');
  const host = await page(arm, { settleBudgetMs: 40 });
  const stalled = { calls: 1, pending: 1, peak: 1, lastCallback: 0 };
  host.__componentInstances.add(stalled);
  const started = Date.now();
  await assert.rejects(() => host.windowSettle(), /Component callback barrier timed out after 40 ms/);
  assert(Date.now() - started >= 40, 'The barrier waits its configured budget before failing');
  host.__componentInstances.delete(stalled);
  assert.equal(host.__componentStats().pending, 0);
});
