import assert from 'node:assert/strict';
import { cp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { runPaths, reserveRun, hashFiles, verifyHashes, completeRun, failRun } from './shared/evidence.mjs';

const root = process.cwd();
const [tsxSource, transportSource, checksSource] = process.argv.slice(2);
assert(tsxSource && transportSource && checksSource, 'Pass TSX, transport and regression JSON files');
const run = runPaths(root, 'tsx-native-compatibility-audit');
await reserveRun(run);
const report = { state: 'running', sources: { tsxSource, transportSource, checksSource },
  scope: 'Offline independent replay of archived application semantics, identity continuity, engine provenance, real SDK handle contrast and regression seals. No live target access. No performance, default-engine, TSX list or physical-device conclusion.' };
const json = async file => JSON.parse(await readFile(file, 'utf8'));
const save = () => writeFile(path.join(run.results, 'audit.json'), JSON.stringify(report, null, 2) + '\n');
const terminal = async source => assert.equal((await json(path.join(path.dirname(source), 'run.json'))).state, 'complete');
try {
  report.inputs = await hashFiles(root, [tsxSource, transportSource, checksSource,
    'benchmarks/audit-tsx-native-compatibility.mjs', 'benchmarks/shared/evidence.mjs']);
  await cp('benchmarks/audit-tsx-native-compatibility.mjs', path.join(run.results, 'auditor.mjs'), { errorOnExist: true });
  await terminal(tsxSource); await terminal(transportSource); await terminal(checksSource);
  const tsx = await json(tsxSource), transport = await json(transportSource), checks = await json(checksSource);
  assert.equal(tsx.state, 'passed'); assert.equal(transport.state, 'complete'); assert.equal(checks.state, 'complete');
  const tsxDirectory = path.dirname(tsxSource);
  const sourceSeals = { ...tsx.inputs, ...tsx.runtimeInputs };
  await verifyHashes(path.join(tsxDirectory, 'sources'), sourceSeals);
  await verifyHashes(root, sourceSeals);
  await verifyHashes(tsx.project, tsx.artifacts);
  await verifyHashes(path.join(tsxDirectory, 'artifacts'), tsx.artifacts);
  await verifyHashes(tsxDirectory, tsx.screenshots);
  assert.equal(Object.keys(tsx.screenshots).length, 1);
  const artifact = file => path.join(tsxDirectory, 'artifacts', 'miniprogram', file);
  const appConfig = await json(artifact('app.json'));
  assert.equal(appConfig.componentFramework, 'glass-easel');
  assert.equal(appConfig.lazyCodeLoading, 'requiredComponents');
  assert.deepEqual(appConfig.pages, ['pages/home/index', 'pages/about/index']);
  for (const route of appConfig.pages) assert.equal((await json(artifact(route + '.json'))).glassEaselWebview, true);
  const vendor = 'miniprogram/vendor/solid-mini.js';
  assert.deepEqual(Object.keys(tsx.artifacts).filter(file => file.includes('/vendor/')), [vendor]);
  for (const file of ['pages/home/index.js', 'pages/about/index.js', 'components/counter/index.js']) {
    const code = await readFile(artifact(file), 'utf8');
    assert.match(code, /require\(["']\.\.\/\.\.\/vendor\/solid-mini\.js["']\)/);
  }
  assert.equal(tsx.engines.length, 3); assert.equal(tsx.checks.length, 10);
  assert.equal(tsx.nativeSnapshots.length, 10); assert.deepEqual(tsx.exceptions, []);
  assert.deepEqual(tsx.nativeWitnessDisposal, { removed: true });
  // This audit's witness has no pending reads. Do not silently broaden its contract.
  assert.deepEqual(tsx.nativePending, []);
  const home = 'pages/home/index', about = 'pages/about/index';
  const routes = [home, about, home];
  for (const [index, capture] of tsx.engines.entries()) {
    const { engine, pids } = capture;
    assert.equal(engine.current.build, tsx.buildId); assert.equal(engine.current.route, routes[index]);
    assert.equal(engine.logical.route, routes[index]);
    assert.equal(engine.logical.framework, 'glass-easel'); assert.equal(engine.nativeView.framework, 'glass-easel');
    assert.equal(engine.contextSubscriptionDisposed, true);
    assert.equal(new URL(engine.ui.url).searchParams.get('projectpath'), tsx.project);
    for (const key of ['app', 'ui', 'view']) assert(Number.isInteger(pids[key]) && pids[key] > 0);
    for (const key of ['app', 'ui']) {
      assert.deepEqual(engine[key], tsx.engines[0].engine[key]); assert.equal(pids[key], tsx.engines[0].pids[key]);
    }
  }
  assert.deepEqual(tsx.engines[2].engine.view, tsx.engines[0].engine.view);
  assert.equal(tsx.engines[2].pids.view, tsx.engines[0].pids.view);
  const secondary = ['secondary', 100, 1, 10];
  const cases = [
    ['initial', home, [['primary', 0, 1, 1], secondary]],
    ['parent property', home, [['primary', 1, 1, 1], secondary]],
    ['child event', home, [['primary', 2, 2, 1], secondary]],
    ['nested property', home, [['primary', 2, 2, 2], secondary]],
    ['latest event property', home, [['primary', 4, 3, 2], secondary]],
    ['detached', home, [secondary]],
    ['remounted', home, [['primary', 4, 1, 2], secondary]],
    ['about initial', about, [['other', 20, 1, 5]]],
    ['about event', about, [['other', 25, 2, 5]]],
    ['home return', home, [['primary', 4, 1, 2], secondary]],
  ];
  let homeId, primaryInstance, secondaryInstance, remountedInstance;
  const sdkValue = (state, component, id) => state.components[component].find(node => node.id === id)?.dataset.value;
  for (const [index, [label, route, hosts]] of cases.entries()) {
    const snapshot = tsx.nativeSnapshots[index]; assert.equal(snapshot.label, label);
    const { logical, view } = snapshot.captured, sdk = tsx.checks[index].state;
    assert.equal(logical.build, tsx.buildId); assert.equal(logical.route, route); assert.equal(sdk.route, route);
    assert.equal(view.framework, 'glass-easel');
    assert.deepEqual(logical.pages.map(page => page.route), route === home ? [home] : [home, about]);
    const page = logical.pages.find(item => item.route === route);
    assert.deepEqual(page.hosts.map(host => host.id).sort(), hosts.map(host => host[0]).sort());
    assert.deepEqual(view.hosts.map(host => host.id).sort(), hosts.map(host => host[0]).sort());
    const all = logical.pages.flatMap(item => item.hosts);
    assert(all.length > 0); assert.equal(new Set(all.map(host => host.instance)).size, all.length);
    for (const list of [page.hosts, view.hosts]) {
      assert.equal(new Set(list.map(host => host.nativeId)).size, list.length);
      assert(list.every(host => host.reverseMatches && Number.isInteger(host.nativeId) && host.nativeId > 0));
    }
    for (const [id, value, local, step] of hosts) {
      const l = page.hosts.find(host => host.id === id), v = view.hosts.find(host => host.id === id);
      assert(l.attached && Number.isInteger(l.instance) && l.instance > 0);
      assert.equal(l.nativeId, l.backendId); assert.equal(l.nativeId, v.nativeId);
      assert.deepEqual([l.value, l.step, v.value, v.local, v.valueText], [value, step, value, local, String(value)]);
      assert.equal(Number(v.localText.trim().split(/\s+/).at(-1)), local);
      assert(v.buttonText.endsWith('+' + step));
      assert.equal(v.backgroundColor, 'rgb(255, 255, 255)'); assert(v.width > 0 && v.height > 0);
      assert.deepEqual(sdk.properties[id], { value, settings: { step } });
      assert.equal(sdkValue(sdk, id, 'native-value'), value); assert.equal(sdkValue(sdk, id, 'native-local'), local);
      if (id === 'primary') {
        assert(v.namedSlot.text && v.defaultSlot.text && v.namedBeforeValue && v.defaultAfterButton);
      } else assert(!v.namedSlot && !v.defaultSlot);
    }
    const homePage = logical.pages.find(item => item.route === home);
    const primary = homePage.hosts.find(host => host.id === 'primary');
    const second = homePage.hosts.find(host => host.id === 'secondary');
    if (index === 0) {
      homeId = homePage.pageId; primaryInstance = primary.instance; secondaryInstance = second.instance;
    }
    assert.equal(homePage.pageId, homeId); assert.equal(second.instance, secondaryInstance);
    assert.deepEqual([second.value, second.step], [100, 10]);
    if (index < 5) assert.equal(primary.instance, primaryInstance);
    if (index === 5) { assert(!primary); assert(all.every(host => host.instance !== primaryInstance)); }
    if (index === 6) { remountedInstance = primary.instance; assert.notEqual(remountedInstance, primaryInstance); }
    if (index >= 6) {
      assert.equal(primary.instance, remountedInstance); assert.deepEqual([primary.value, primary.step], [4, 2]);
    }
    if (route === home) assert.equal(sdk.nodes.find(node => node.id === 'parent-value').dataset.value,
      index === 0 ? 0 : index === 1 ? 1 : index < 4 ? 2 : 4);
  }
  assert.deepEqual(tsx.checks[5].state.lifecycle, ['attached', 'attached', 'detached', 'cleanup']);
  assert.deepEqual(tsx.checks[6].state.lifecycle, ['attached', 'attached', 'detached', 'cleanup', 'attached']);
  assert.deepEqual(tsx.checks[9].state.lifecycle,
    ['attached', 'attached', 'detached', 'cleanup', 'attached', 'attached', 'detached', 'cleanup']);
  assert.equal(tsx.nativeSnapshots[7].captured.logical.pages[1].hosts[0].instance,
    tsx.nativeSnapshots[8].captured.logical.pages[1].hosts[0].instance);
  report.tsx = { checks: 10, nativeSnapshots: 10, engines: 3, sourceSeals: Object.keys(sourceSeals).length,
    artifacts: Object.keys(tsx.artifacts).length, primaryInstance, remountedInstance, secondaryInstance,
    reusedNativeId: tsx.nativeSnapshots[0].captured.logical.pages[0].hosts[0].nativeId ===
      tsx.nativeSnapshots[6].captured.logical.pages[0].hosts[0].nativeId };

  await verifyHashes(root, transport.inputs);
  await verifyHashes(path.dirname(transportSource), transport.artifacts);
  assert.equal(transport.baseline.size, transport.baseline.ids.length);
  assert.equal(new Set(transport.baseline.ids).size, transport.baseline.size);
  assert.equal(transport.captures.length, 6);
  let registry = transport.baseline;
  for (const [index, capture] of transport.captures.entries()) {
    assert.equal(capture.arm, index < 3 ? 'old' : 'repaired'); assert.equal(capture.index, index % 3);
    assert.equal(capture.registry.ids.length, capture.registry.size);
    assert.equal(new Set(capture.registry.ids).size, capture.registry.size);
    assert.equal(capture.engine.contextSubscriptionDisposed, true);
    assert.deepEqual(capture.engine.current, transport.captures[0].engine.current);
    assert.equal(capture.engine.logical.framework, 'glass-easel');
    assert.equal(capture.engine.nativeView.framework, 'glass-easel');
    if (index < 3) {
      assert(registry.ids.every(id => capture.registry.ids.includes(id)));
      assert.equal(capture.registry.size - registry.size, 10);
    } else assert.deepEqual(capture.registry, registry);
    registry = capture.registry;
  }
  assert.deepEqual(transport.businessAfter, transport.businessBefore);
  assert.deepEqual(transport.pidsAfter, transport.pidsBefore);
  assert(Object.values(transport.pidsBefore).every(pid => Number.isInteger(pid) && pid > 0));
  assert.deepEqual(transport.retainedAfter, transport.retainedBefore);
  assert(transport.retainedBefore.every(item => item.pid === null), 'Old failed targets were already absent');
  const anchorEntry = Object.keys(transport.inputs).find(file => file.includes('/wechat-column-component-runs/'));
  const anchor = await json(anchorEntry); assert.equal(anchor.state, 'passed');
  assert.equal(transport.artifacts['before.mjs'], anchor.hashes['benchmarks/shared/wechat-component-engine.mjs']);
  assert.equal(transport.artifacts['after.mjs'], tsx.inputs['benchmarks/shared/wechat-component-engine.mjs']);
  report.transport = { baseline: transport.baseline.size,
    old: transport.captures.slice(0, 3).map(item => item.registry.size),
    repaired: transport.captures.slice(3).map(item => item.registry.size),
    unchangedBusinessAndPids: true, historicalTargetsAlreadyAbsent: true };
  await verifyHashes(root, checks.inputs); await verifyHashes(path.dirname(checksSource), checks.logs);
  assert.deepEqual(checks.commands.map(command => command.label), ['development', 'default']);
  report.regression = [];
  for (const command of checks.commands) {
    assert.equal(command.status, 0); assert.equal(command.signal, null);
    assert(command.argv.includes('--test-concurrency=1'));
    assert.equal(command.argv.includes('--conditions=development'), command.label === 'development');
    const log = await readFile(path.join(path.dirname(checksSource), command.label + '.log'), 'utf8');
    assert.match(log, /\btests 236\b/); assert.match(log, /\bpass 236\b/); assert.match(log, /\bfail 0\b/);
    report.regression.push({ label: command.label, tests: 236, passed: 236, failed: 0 });
  }
  await verifyHashes(root, report.inputs);
  report.artifacts = await hashFiles(run.results, ['auditor.mjs']);
  report.state = 'complete'; await save(); completeRun(run);
} catch (error) {
  report.state = 'failed'; report.error = error.stack; await save(); failRun(run, error); process.exitCode = 1;
}
console.log(JSON.stringify({ directory: run.results, state: report.state, tsx: report.tsx,
  transport: report.transport, error: report.error }));
