import assert from 'node:assert/strict';
import { cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { buildApp } from '../compiler/index.mjs';
import config from '../examples/tsx-app/solid-mini.config.mjs';
import { bounded } from './wechat-appservice.mjs';
import { openWeChatProject, runWeChatCli } from './shared/wechat-launch.mjs';
import { requireWeChatCliSuccess } from './shared/wechat-cli-control.mjs';
import { readWeChatComponentEngine } from './shared/wechat-component-engine.mjs';
import { waitForTsxNativeSnapshot, disposeTsxNativeWitness } from './shared/wechat-tsx-native.mjs';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const { values } = parseArgs({ options: { 'previous-project': { type: 'string' },
  'previous-build': { type: 'string' }, port: { type: 'string', default: '9573' },
  retained: { type: 'string' },
  fresh: { type: 'boolean', default: false }, 'glass-easel': { type: 'boolean', default: false } } });
assert(values.fresh ? !values['previous-project'] && !values['previous-build']
  : values['previous-project'] && values['previous-build'], 'Use --fresh or provide the open project and exact build ID');
assert(!values['glass-easel'] || values.fresh, 'Glass compatibility uses a fresh project without closing an existing window');
const port = Number(values.port), previous = values.fresh ? undefined : path.resolve(values['previous-project']);
assert(Number.isInteger(port) && port > 0 && port < 65536);
const retained = values.retained ? JSON.parse(await readFile(values.retained)) : undefined;
if (retained) {
  assert(values.fresh && retained.fresh && retained.state === 'failed');
  assert.equal(retained.port, port); assert.equal(retained.glassEaselRequested, values['glass-easel']);
  assert.deepEqual(retained.events, []); assert.deepEqual(retained.navigation, []);
  assert(retained.error.includes('requireWeChatCliSuccess') && retained.checks.length === 0
    || retained.error.includes('Page CSS crossed isolated component boundary') && retained.checks.length === 1
      && retained.checks[0].label === 'native props, two instances, default and named slots',
  'Reconnect only a launch acknowledgement or initial style-query failure before any business event');
}
const run = runPaths(root, 'wechat-tsx-app'); await reserveRun(run);
const evidence = { purpose: 'Native TSX component/application semantics; explicit event dispatch, not physical input',
  buildId: retained?.buildId ?? `tsx-app-${run.id}`, port, previous,
  project: retained?.project ?? path.join(run.generated, 'project'),
  fresh: values.fresh, glassEaselRequested: values['glass-easel'],
  limits: 'Synthetic event semantics and actual engine; physical input, performance, default-engine compatibility, TSX list behavior and device acceptance remain separate gates.',
  nativeWitnessToken: run.id,
  checks: [], exceptions: [], events: [], navigation: [], engines: [], nativeSnapshots: [], nativePending: [] };
const save = () => writeFile(path.join(run.results, 'verification.json'), JSON.stringify(evidence, null, 2) + '\n');
let mini;
try {
  const source = path.join(root, 'examples/tsx-app');
  const inputs = ['compiler/index.mjs', 'compiler/app.mjs', 'src/renderer.ts', 'src/runtime.ts', 'src/binding.ts',
    'src/bridge.ts', 'src/list.ts', 'src/json.ts', 'package-lock.json', 'benchmarks/verify-wechat-tsx-app.mjs',
    'benchmarks/shared/wechat-launch.mjs', 'benchmarks/wechat-appservice.mjs', 'benchmarks/shared/evidence.mjs',
    'benchmarks/shared/wechat-cli-control.mjs', 'benchmarks/shared/wechat-component-engine.mjs',
    'benchmarks/shared/wechat-tsx-native.mjs',
    'examples/tsx-app/solid-mini.config.mjs', 'examples/tsx-app/project.config.json',
    'benchmarks/wechat/project.config.json',
    ...(await readdir(path.join(source, 'src'))).map(file => `examples/tsx-app/src/${file}`)];
  evidence.inputs = await hashFiles(root, inputs);
  if (retained) {
    evidence.retainedSource = values.retained;
    Object.assign(evidence.inputs, await hashFiles(root, [values.retained]));
    const mutable = ['benchmarks/verify-wechat-tsx-app.mjs', 'benchmarks/shared/wechat-cli-control.mjs'];
    evidence.inheritedInputs = { ...retained.inputs, ...retained.runtimeInputs };
    const currentInherited = await hashFiles(root, Object.keys(retained.inputs));
    evidence.toolingDrift = Object.keys(retained.inputs).filter(file => retained.inputs[file] !== currentInherited[file]);
    assert(evidence.toolingDrift.every(file => mutable.includes(file)));
    Object.assign(evidence.inputs, currentInherited);
    await verifyHashes(root, Object.fromEntries(Object.entries(evidence.inheritedInputs).filter(([file]) => !mutable.includes(file))));
    await verifyHashes(retained.project, retained.artifacts);
    await verifyHashes(path.join(path.dirname(values.retained), 'artifacts'), retained.artifacts);
  }
  if (!retained) {
  await mkdir(run.generated, { recursive: true });
  const entry = path.join(run.generated, 'app.ts');
  await writeFile(entry, `App({events:[],__benchmarkBuild:${JSON.stringify(evidence.buildId)}});\n`);
  const request = values['glass-easel'] ? { ...config,
    app: { ...config.app, componentFramework: 'glass-easel', lazyCodeLoading: 'requiredComponents' },
    pages: Object.fromEntries(Object.entries(config.pages).map(([route, page]) => [route,
      { ...page, config: { ...page.config, glassEaselWebview: true } }])) } : config;
  const built = await buildApp({ ...request, root: source, outdir: path.join(evidence.project, 'miniprogram'), appEntry: entry });
  evidence.runtimeInputs = await hashFiles(root, built.runtimeInputs);
  const projectConfig = JSON.parse(await readFile(path.join(root, 'benchmarks/wechat/project.config.json')));
  await writeFile(path.join(evidence.project, 'project.config.json'), JSON.stringify({
    ...JSON.parse(await readFile(path.join(source, 'project.config.json'))), appid: projectConfig.appid,
    projectname: evidence.buildId,
  }, null, 2));
  } else evidence.runtimeInputs = retained.runtimeInputs;
  const files = (await readdir(evidence.project, { recursive: true, withFileTypes: true })).filter(item => item.isFile())
    .map(item => path.relative(evidence.project, path.join(item.parentPath, item.name)));
  evidence.artifacts = await hashFiles(evidence.project, files);
  await cp(evidence.project, path.join(run.results, 'artifacts'), { recursive: true, errorOnExist: true }); await save();
  for (const file of Object.keys({ ...evidence.inputs, ...evidence.runtimeInputs })) {
    const target = path.join(run.results, 'sources', file);
    await mkdir(path.dirname(target), { recursive: true }); await cp(path.join(root, file), target, { errorOnExist: true, force: false });
  }
  if (!values.fresh) {
    mini = await openWeChatProject({ project: previous, port, buildId: values['previous-build'], open: false });
    evidence.before = await bounded(mini.evaluate(() => getApp().__benchmarkBuild), 'Previous identity');
    mini.disconnect(); mini = undefined;
    evidence.events.push({ action: 'close previous once', output: requireWeChatCliSuccess(
      await runWeChatCli(['close', '--project', previous], 'Close previous')) });
  }
  if (!retained) evidence.events.push({ action: 'open sealed app once', output: requireWeChatCliSuccess(await runWeChatCli(['auto', '--project', evidence.project,
    '--auto-port', String(port), '--trust-project'], 'Open TSX app')) });
  await save();
  mini = await openWeChatProject({ project: evidence.project, port, buildId: evidence.buildId, open: false });
  mini.on('exception', error => evidence.exceptions.push(error));
  let activeEngine;
  async function engine(label) {
    if (!values['glass-easel']) return;
    const captured = await readWeChatComponentEngine(mini, evidence.project, evidence.buildId);
    const pids = {};
    for (const key of ['app', 'ui', 'view']) {
      pids[key] = await bounded(mini.evaluate((id) => top.__global__.__messager__.invoke(
        'RENDERER_PROJECT', '13', 'IWebviewManagerServiceMain', 'getProcessId', id), captured[key].id), 'Read TSX target PID');
      assert(Number.isInteger(pids[key]) && pids[key] > 0);
    }
    evidence.engines.push({ label, engine: captured, pids }); await save();
    assert.equal(captured.logical.framework, 'glass-easel');
    assert.equal(captured.nativeView.framework, 'glass-easel');
    activeEngine = captured;
  }
  let originalPrimary, remountedPrimary, secondary, homePageId;
  async function native(label, primary, other) {
    if (!values['glass-easel']) return;
    const hosts = other ? [{ id: 'other', value: other.value, local: other.local, step: 5 }]
      : [...(primary ? [{ id: 'primary', ...primary }] : []), { id: 'secondary', value: 100, local: 1, step: 10 }];
    const captured = await waitForTsxNativeSnapshot(mini, activeEngine, run.id, {
      buildId: evidence.buildId, route: other ? 'pages/about/index' : 'pages/home/index', hosts, slots: !!primary },
    { onPending: async attempt => { evidence.nativePending.push({ label, ...attempt }); await save(); } });
    evidence.nativeSnapshots.push({ label, captured }); await save();
    const home = captured.logical.pages.find(p => p.route === 'pages/home/index'); assert(home);
    const p = home.hosts.find(h => h.id === 'primary'), s = home.hosts.find(h => h.id === 'secondary');
    if (secondary === undefined) { secondary = s.instance; originalPrimary = p.instance; homePageId = home.pageId; }
    assert.equal(home.pageId, homePageId); assert.equal(s.instance, secondary, 'Secondary survives all operations');
    if (label === 'detached') assert(!home.hosts.some(h => h.instance === originalPrimary), 'Old primary is absent from the active map');
    else if (label === 'remounted') { assert.notEqual(p.instance, originalPrimary); remountedPrimary = p.instance; }
    else assert.equal(p.instance, remountedPrimary ?? originalPrimary, 'Home instance continuity');
    if (other) {
      assert.equal(p.value, 4); assert.equal(p.step, 2); assert.equal(s.value, 100); assert.equal(s.step, 10);
    }
  }

  async function snapshot() {
    return JSON.parse(await bounded(mini.evaluate(() => new Promise(resolve => {
      const page = getCurrentPages().slice(-1)[0];
      const selectors = ['#parent-value', '#named-slot', '#default-slot', '#parent-increment', '#toggle-native', '#step-up', '#next-page', '#back-page', '#removed'];
      const query = wx.createSelectorQuery();
      query.selectAll(selectors.join(',')).fields({ id: true, dataset: true, rect: true });
      query.exec(async result => {
        const components = {}, properties = {};
        for (const id of ['primary', 'secondary', 'other']) {
          const component = page.selectComponent('#' + id); if (!component) continue;
          properties[id] = { value: component.properties.value, settings: component.properties.settings };
          components[id] = await new Promise(done => {
            const child = wx.createSelectorQuery().in(component);
            child.selectAll('#native-value, #native-local, #native-increment, .native-card')
              .fields({ id: true, dataset: true, rect: true, computedStyle: ['backgroundColor'] });
            child.exec(rows => done(rows[0]));
          });
        }
        resolve({ route: page.route, nodes: result[0], components, properties, lifecycle: getApp().events });
      });
    }).then(state => JSON.stringify(state))), 'Native component/slot query'));
  }
  async function witness(label, check) {
    for (let i = 0; i < 60; i++) {
      const state = await snapshot(); evidence.pending = { label, state };
      if (check(state)) {
        for (const node of [...state.nodes, ...Object.values(state.components).flat()]) {
          assert(node.right > node.left && node.bottom > node.top, `Invisible native node ${node.id}`);
        }
        evidence.checks.push({ label, state }); delete evidence.pending; await save(); return state;
      }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw new Error(`Native state mismatch: ${label}`);
  }
  const node = (state, id, component) => (component ? state.components[component] ?? [] : state.nodes).find(item => item.id === id);
  const number = (state, id, component) => Number(node(state, id, component)?.dataset.value);
  async function tap(state, id, component, navigate = false) {
    const dataset = node(state, id, component)?.dataset; assert(dataset?.smTap, `Missing handler ${id}`);
    const start = Date.now();
    await bounded(mini.evaluate(async (dataset, component, navigate) => {
      const page = getCurrentPages().slice(-1)[0];
      const host = component ? page.selectComponent('#' + component) : page;
      // A visible route can precede navigateTo's completion. Await the actual
      // handler result so the next navigation cannot overtake that transition.
      return JSON.stringify({ value: await host.__sm_event({ type: 'tap', currentTarget: { dataset }, detail: {} }) });
    }, dataset, component ?? null, navigate), `Dispatch ${id}`);
    if (navigate) { evidence.navigation.push({ action: id, queuedAt: start, rpcReturnedAt: Date.now() }); await save(); }
  }
  async function waitRoute(route) {
    for (let i = 0; i < 60; i++) {
      const start = Date.now();
      const actual = await bounded(mini.evaluate(() => getCurrentPages().slice(-1)[0]?.route), 'Read navigation route');
      evidence.navigation.push({ expected: route, actual, requestedAt: start, returnedAt: Date.now() });
      await save();
      if (actual === route) return;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw new Error(`Navigation did not reach ${route}`);
  }
  let state = await witness('native props, two instances, default and named slots', state =>
    number(state, 'native-value', 'primary') === 0 && number(state, 'native-local', 'primary') === 1
    && number(state, 'native-value', 'secondary') === 100 && node(state, 'named-slot') && node(state, 'default-slot'));
  await engine('home initial');
  if (!values['glass-easel']) assert.equal(state.components.primary.find(item => !item.id)?.backgroundColor,
    'rgb(255, 255, 255)', 'Page CSS crossed isolated component boundary');
  await native('initial', { value: 0, local: 1, step: 1 });
  await bounded(mini.screenshot({ path: path.join(run.results, 'preview.png') }), 'Capture native app');
  evidence.screenshots = await hashFiles(run.results, ['preview.png']);
  await tap(state, 'parent-increment');
  state = await witness('parent updates native property', state => number(state, 'native-value', 'primary') === 1);
  await native('parent property', { value: 1, local: 1, step: 1 });
  await tap(state, 'native-increment', 'primary');
  state = await witness('native triggerEvent reaches parent JSX handler', state => number(state, 'parent-value') === 2
    && number(state, 'native-value', 'primary') === 2 && number(state, 'native-local', 'primary') === 2
    && number(state, 'native-local', 'secondary') === 1);
  await native('child event', { value: 2, local: 2, step: 1 });
  await tap(state, 'step-up');
  state = await witness('new object prop reaches child', state => state.properties.primary?.settings?.step === 2);
  await native('nested property', { value: 2, local: 2, step: 2 });
  await tap(state, 'native-increment', 'primary');
  state = await witness('child handler reads latest nested prop', state => number(state, 'parent-value') === 4);
  await native('latest event property', { value: 4, local: 3, step: 2 });
  await tap(state, 'toggle-native');
  state = await witness('Show detaches native component and disposes its root', state => !state.components.primary
    && node(state, 'removed') && state.lifecycle.filter(value => value === 'detached').length === 1
    && state.lifecycle.filter(value => value === 'cleanup').length === 1);
  await native('detached');
  await tap(state, 'toggle-native');
  state = await witness('fresh native instance restores parent props and resets local state', state =>
    number(state, 'native-value', 'primary') === 4 && number(state, 'native-local', 'primary') === 1);
  assert.equal(state.lifecycle.filter(value => value === 'attached').length, 3);
  await native('remounted', { value: 4, local: 1, step: 2 });
  await tap(state, 'next-page', undefined, true);
  await waitRoute('pages/about/index');
  state = await witness('second page shares runtime and mounts its own native instance', state =>
    state.route === 'pages/about/index' && number(state, 'native-value', 'other') === 20);
  await engine('about');
  await native('about initial', undefined, { value: 20, local: 1 });
  await tap(state, 'native-increment', 'other');
  state = await witness('second page event updates only its own state', state => number(state, 'native-value', 'other') === 25);
  await native('about event', undefined, { value: 25, local: 2 });
  await tap(state, 'back-page', undefined, true);
  await waitRoute('pages/home/index');
  state = await witness('back preserves first-page state and native instance', state => state.route === 'pages/home/index'
    && number(state, 'native-value', 'primary') === 4 && number(state, 'native-local', 'primary') === 1);
  await engine('home return');
  await native('home return', { value: 4, local: 1, step: 2 });
  if (values['glass-easel']) {
    evidence.nativeWitnessDisposal = await disposeTsxNativeWitness(mini, activeEngine, run.id, evidence.buildId);
    assert.equal(evidence.nativeWitnessDisposal.removed, true); await save();
  }
  assert.deepEqual(evidence.exceptions, []);
  await verifyHashes(root, { ...evidence.inputs, ...evidence.runtimeInputs });
  await verifyHashes(evidence.project, evidence.artifacts);
  await verifyHashes(path.join(run.results, 'artifacts'), evidence.artifacts);
  await verifyHashes(run.results, evidence.screenshots);
  await verifyHashes(path.join(run.results, 'sources'), { ...evidence.inputs, ...evidence.runtimeInputs });
  if (!values.fresh) {
    mini.disconnect(); mini = undefined;
    evidence.events.push({ action: 'close verified app', output: requireWeChatCliSuccess(await runWeChatCli(['close', '--project', evidence.project], 'Close verified app')) });
    evidence.events.push({ action: 'restore previous once', output: requireWeChatCliSuccess(await runWeChatCli(['auto', '--project', previous,
      '--auto-port', String(port), '--trust-project'], 'Restore previous')) });
    mini = await openWeChatProject({ project: previous, port, buildId: values['previous-build'], open: false });
    evidence.after = await bounded(mini.evaluate(() => getApp().__benchmarkBuild), 'Restored identity');
  }
  evidence.state = 'passed'; await save(); completeRun(run, { checks: evidence.checks.length });
  console.log(`Passed ${evidence.checks.length} native checks; ${values.fresh ? 'fresh app retained' : `restored ${evidence.after}`}. ${run.results}`);
} catch (error) {
  if (error.nativeCapture) evidence.failedNativeCapture = error.nativeCapture;
  evidence.state = 'failed'; evidence.error = error.stack ?? String(error); await save(); failRun(run, error);
  console.error(`Failure retained for diagnosis without retry: ${run.results}`); throw error;
} finally { mini?.disconnect(); }
