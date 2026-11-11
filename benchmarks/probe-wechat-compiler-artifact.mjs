import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createReadStream, openSync, readSync, closeSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { completeRun, failRun, hashFiles, reserveRun, runPaths } from './shared/evidence.mjs';

// Read only selected packed members. Never extract over or patch the installed IDE.
function members(artifact, names) {
  const fd = openSync(artifact, 'r');
  try {
    const prefix = Buffer.alloc(16);
    assert.equal(readSync(fd, prefix, 0, 16, 0), 16);
    const size = prefix.readUInt32LE(12);
    assert(size > 0 && size < 32 * 1024 * 1024, 'Unsupported ASAR header');
    const header = Buffer.alloc(size);
    assert.equal(readSync(fd, header, 0, size, 16), size);
    const tree = JSON.parse(header.toString());
    return Object.fromEntries(names.map(name => {
      const entry = name.split('/').reduce((node, key) => node?.files?.[key], tree);
      assert(entry && !entry.unpacked && !entry.link && Number.isSafeInteger(entry.size), `Missing packed member: ${name}`);
      const offset = 8 + prefix.readUInt32LE(4) + Number(entry.offset);
      assert(Number.isSafeInteger(offset) && offset >= 16 + size);
      const bytes = Buffer.alloc(entry.size);
      assert.equal(readSync(fd, bytes, 0, bytes.length, offset), bytes.length);
      return [name, bytes];
    }));
  } finally { closeSync(fd); }
}

async function digest(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

const root = fileURLToPath(new URL('../', import.meta.url));
const artifact = path.resolve(process.argv[2] ?? '/Applications/wechatwebdevtools.app/Contents/Resources/app.asar');
const run = runPaths(root, 'wechat-compiler-artifact');
await reserveRun(run);
try {
  const before = await digest(artifact);
  const filterName = 'js/f274376d41497e4536b214a6d818053b.js';
  const contextName = 'js/385d80de24dbc7be1ef71bee39582cff.js';
  const managerName = 'js/a43c05b3db5acc94e3d6024ad81b8f00.js';
  const facadeName = 'js/81c46357d80e2950788d08817f0c4ec5.js';
  const startupName = 'js/66becc491cf286e0c5107af4dc2d537e.js';
  const mainManagerName = 'js/c68470001b1a7a5a9050596872bd6802.js';
  const configName = 'js/8b3f2cd0cb993bab1975e5b6e9772c51.js';
  const utilitiesName = 'js/ea5fd44bb5d939b6bf47dfbf43aeb2c4.js';
  const inputs = members(artifact, ['package.json', filterName, 'js/c90052149a3f0e520af4a0dcf9f35c04.js',
    'js/9e98186e0eb2612f7d4d95a22d380472.js', contextName, managerName, facadeName, startupName,
    mainManagerName, configName, utilitiesName, 'js/a1f1fc37e6c1ced348590f5d0897c321.js']);
  const source = inputs[filterName].toString();
  // Execute the shipped filter alone with inert service stubs. No IDE startup,
  // project file access, partial compiler, or application dependencies execute.
  const exports = {};
  const require = name => {
    if (name === 'path') return path;
    if (name === 'licia/lazyImport') return read => read;
    if (name.endsWith('9eee66f818065fa6881814a83bcfe0cf.js')) {
      return { default: () => ({ getPartialCompileInfo: () => ({ enabled: false }) }) };
    }
    if (name.endsWith('ea5fd44bb5d939b6bf47dfbf43aeb2c4.js')) return { isCodeFile: () => true };
    if (name.endsWith('cafcdfc85df6830dbb9348694ea8586f.js')) return { formatUseCompilerPlugins: () => ({}) };
    assert(/(?:23fd8789d352ebc579138d31a6eb4770|36bdd018ddae3596c5b9230a8f320bb2)\.js$/.test(name), `Unexpected dependency: ${name}`);
    return {};
  };
  vm.runInNewContext(source, { require, exports, console: { warn() {} } }, { filename: filterName, timeout: 1000 });
  const raw = {};
  const filter = await exports.filterFactory(raw, 'dev');
  const invoke = () => filter('miniProgram', 'miniprogram/pages/index/index.js');
  const observed = [];
  for (const label of ['missing raw root', 'separate normalized object']) {
    const normalized = { ...raw, miniprogramRoot: 'miniprogram/' };
    assert.equal(normalized.miniprogramRoot, 'miniprogram/');
    let error;
    try { invoke(); } catch (caught) { error = caught; }
    assert.equal(error?.code, 'ERR_INVALID_ARG_TYPE');
    assert.match(error.message, /undefined/);
    observed.push({ label, error: { name: error.name, code: error.code, message: error.message } });
  }
  raw.miniprogramRoot = 'miniprogram/';
  assert.equal(invoke(), 0);
  observed.push({ label: 'same captured object gains root', result: 0 });
  raw.miniprogramRoot = '';
  assert.equal(invoke(), 0);
  observed.push({ label: 'explicit empty root', result: 0 });
  const contextExports = {};
  let rawContextProject = {};
  const contextRequire = name => {
    if (name === 'licia/lazyImport') return read => read;
    if (name.endsWith('9eee66f818065fa6881814a83bcfe0cf.js')) {
      return { default: () => ({ getRawProject: async () => rawContextProject }) };
    }
    if (name.endsWith('a2148cdcaa93911932f2d4bd6d904a75.js')) return { wechat: 'wechat' };
    if (name.endsWith('1eeae7c78d763565f3e642f8f25d0053.js')) return { IProjectManagerService: {} };
    if (name.endsWith('d9456d78bca59f40a85f1293c91e163d.js')) return { defaultProjectSetting: {} };
    if (name.endsWith('537fc8b03fb23a7f5c45f3882ef5501f.js')) return { slimCommonSetting: value => value };
    assert(name.endsWith('94ebb9529f2a89f14f81dc82eea66f3e.js'), `Unexpected context dependency: ${name}`);
    return { getVendorVersionForSimulatorType: () => 'inert-probe' };
  };
  vm.runInNewContext(inputs[contextName].toString(), { require: contextRequire, exports: contextExports },
    { filename: contextName, timeout: 1000 });
  const contextObserved = [];
  for (const [label, rawRoot, contextRoot, expected] of [
    ['both roots absent', undefined, undefined, ''],
    ['raw root only', 'raw/', undefined, 'raw/'],
    ['context root takes precedence', 'raw/', 'context/', 'context/'],
  ]) {
    rawContextProject = rawRoot === undefined ? {} : { miniprogramRoot: rawRoot };
    const context = contextRoot === undefined ? {} : { miniprogramRoot: contextRoot };
    const formatted = await contextExports.formatBackedProject(context);
    assert.equal(formatted.miniprogramRoot, expected);
    const contextFilter = await exports.filterFactory(formatted, 'dev');
    assert.equal(contextFilter('miniProgram', 'pages/index/index.js'), 0);
    contextObserved.push({ label, miniprogramRoot: formatted.miniprogramRoot, filterResult: 0 });
  }
  const managerExports = {};
  const managerRequire = name => {
    if (name === 'licia/lazyImport') return read => read;
    if (name === 'tslib') return { __decorate: (_, target) => target, __param: () => () => {} };
    if (name.endsWith('a1f1fc37e6c1ced348590f5d0897c321.js')) return { BaseProjectManagerService: class {} };
    assert(/^\.\/[a-f0-9]{32}\.js$/.test(name), `Unexpected manager dependency: ${name}`);
    return {};
  };
  vm.runInNewContext(inputs[managerName].toString(), { require: managerRequire, exports: managerExports },
    { filename: managerName, timeout: 1000 });
  const facadeExports = {};
  let captured;
  const facadeRequire = name => {
    if (name === 'licia/lazyImport') return read => read;
    if (name === 'path') return path;
    if (name === 'tslib') return { __exportStar() {} };
    if (name.endsWith('c90052149a3f0e520af4a0dcf9f35c04.js')) return {
      BuilderTransaction: class {}, builderFactory: { builderMap: {} },
      getBuilder: async project => {
        captured = project;
        return { getCompiler: async () => {
          const filter = await exports.filterFactory(project, 'dev');
          return filter('miniProgram', 'miniprogram/pages/index/index.js');
        } };
      },
    };
    assert(name === '../js/common/miniprogram-builder/index.js' || /^\.\/[a-f0-9]{32}\.js$/.test(name),
      `Unexpected facade dependency: ${name}`);
    return {};
  };
  vm.runInNewContext(inputs[facadeName].toString(), { require: facadeRequire, exports: facadeExports, console },
    { filename: facadeName, timeout: 1000 });
  const rawRouteObserved = [];
  for (const [label, fromMain, rootValue] of [
    ['cached raw root absent', false, undefined], ['main-loaded raw root absent', true, undefined],
    ['cached explicit empty root', false, ''], ['main-loaded explicit root', true, 'miniprogram/'],
  ]) {
    const raw = { projectpath: '/inert-project', attr: {},
      ...(rootValue === undefined ? {} : { miniprogramRoot: rootValue }) };
    const manager = Object.create(managerExports.ProjectManagerService.prototype);
    Object.assign(manager, { _projectCacheVersion: 0, _id: '/inert-project',
      _project: fromMain ? undefined : raw, getMainProjectServiceProject: async () => raw,
      syncRequestServiceConfig() {} });
    const project = await manager.getRawProject();
    assert.equal(project.miniprogramRoot, rootValue);
    assert.equal(project.backendProjectContext.isFromGetRawProject, true);
    let error, value;
    try { value = await facadeExports.getCompiler(project); } catch (caught) { error = caught; }
    assert.equal(captured, project, 'Facade passes the exact raw object to the builder');
    if (rootValue === undefined) assert.equal(error?.code, 'ERR_INVALID_ARG_TYPE');
    else { assert.equal(error, undefined); assert.equal(value, 0); }
    rawRouteObserved.push({ label, rootPresent: rootValue !== undefined,
      ...(rootValue === undefined ? { error: { code: error.code, message: error.message } } : { root: rootValue, filterResult: value }),
      exactRawPassedToBuilder: true });
  }
  const cacheObserved = [];
  const deferred = () => {
    let resolve;
    const promise = new Promise(done => { resolve = done; });
    return { promise, resolve };
  };
  const makeManager = extra => Object.assign(Object.create(managerExports.ProjectManagerService.prototype), {
    _projectCacheVersion: 0, _id: '/inert-project', syncRequestServiceConfig() {}, ...extra,
  });
  for (const populated of [false, true]) {
    const delayed = deferred(); let loads = 0;
    const fresh = { miniprogramRoot: 'fresh/', attr: {} };
    const manager = makeManager({ getMainProjectServiceProject: () => ++loads === 1 ? delayed.promise : Promise.resolve(fresh) });
    const pending = manager.getRawProject();
    await manager.clearProjectCache();
    if (populated) manager._project = fresh;
    delayed.resolve({ miniprogramRoot: 'stale/', attr: {} });
    const project = await pending;
    assert.equal(project.miniprogramRoot, 'fresh/');
    assert.equal(manager._project, fresh);
    assert.equal(loads, populated ? 1 : 2);
    cacheObserved.push({ label: `invalidate during main request, new cache ${populated ? 'present' : 'absent'}`,
      returnedRoot: project.miniprogramRoot, loads, staleResultDiscarded: true });
  }
  {
    const attrs = deferred(), entered = deferred(); let loads = 0;
    const fresh = { miniprogramRoot: 'fresh/', attr: {} };
    const manager = makeManager({
      getMainProjectServiceProject: async () => ++loads === 1 ? { miniprogramRoot: 'stale/' } : fresh,
      getAppIdAndAttr: () => { entered.resolve(); return attrs.promise; },
    });
    const pending = manager.getRawProject(); await entered.promise;
    await manager.clearProjectCache(); attrs.resolve({ attr: {} });
    const project = await pending;
    assert.equal(project.miniprogramRoot, 'fresh/'); assert.equal(loads, 2);
    cacheObserved.push({ label: 'invalidate during attribute request', returnedRoot: project.miniprogramRoot,
      loads, staleResultDiscarded: true });
  }
  {
    const cached = { attr: {} }, manager = makeManager({ _project: cached });
    const captured = await manager.getRawProject();
    cached.miniprogramRoot = 'later/';
    const next = await manager.getRawProject();
    assert.notEqual(captured, cached); assert.notEqual(next, captured);
    assert.equal(captured.miniprogramRoot, undefined); assert.equal(next.miniprogramRoot, 'later/');
    const filter = await exports.filterFactory(captured, 'dev');
    assert.throws(() => filter('miniProgram', 'pages/index/index.js'), { code: 'ERR_INVALID_ARG_TYPE' });
    cacheObserved.push({ label: 'later cached root does not repair previously returned shallow copy',
      capturedRootPresent: false, subsequentRoot: next.miniprogramRoot });
  }
  // Static route only: backend startup itself would execute IDE services.
  const startupSource = inputs[startupName].toString();
  const rawMatch = startupSource.match(/const (\w+)=await[^;]{0,200}\.getRawProject\(\);/);
  assert(rawMatch && startupSource.includes(`getCompiler)(${rawMatch[1]})`), 'Startup directly prebuilds the raw project');
  const utilities = {};
  const utilitiesRequire = name => {
    if (name === 'licia/lazyImport') return read => read;
    if (name === 'path') return path;
    if (name.endsWith('c150b7b75cf598dbb13fe4cca379e978.js')) return { partialRight: () => () => {} };
    assert(name === 'minimatch' || name === 'querystring' || /^\.\/[a-f0-9]{32}\.js$/.test(name),
      `Unexpected utilities dependency: ${name}`);
    return {};
  };
  vm.runInNewContext(inputs[utilitiesName].toString(), { require: utilitiesRequire, exports: utilities },
    { filename: utilitiesName, timeout: 1000 });
  const configExports = {};
  const configRequire = name => {
    if (name === 'licia/lazyImport') return read => read;
    if (name === 'tslib') return { __decorate: (_, target) => target };
    if (name.endsWith('ea5fd44bb5d939b6bf47dfbf43aeb2c4.js')) return utilities;
    if (name.endsWith('659e736630a0f6f2c6888c09786072db.js')) return { default: class {} };
    if (name.endsWith('78f914c66d30c9c049225e21f0ce1e7f.js')) {
      return { default: { config: { PROJECT_CONFIGURATION_FILE: { format: () => 'inert' } } } };
    }
    if (name.endsWith('7dd9527d5d359ebe4569e4ade6f3966b.js')) return { createDecorator: () => () => {} };
    if (name.endsWith('537fc8b03fb23a7f5c45f3882ef5501f.js')) return {
      formatUseCompilerPlugins: () => [], slimCommonSetting: value => value,
      formatMPConditionList: value => value, formatMPPluginConditionList: value => value,
      formatGameConditionList: value => value, formatGamePluginConditionList: value => value,
      formatRuleOptions: value => value,
    };
    if (name.endsWith('94ebb9529f2a89f14f81dc82eea66f3e.js')) return { getDefaultProjectSetting: () => ({}) };
    assert(name === 'tslib' || /^\.\/[a-f0-9]{32}\.js$/.test(name), `Unexpected config dependency: ${name}`);
    return { default: {} };
  };
  vm.runInNewContext(inputs[configName].toString(), { require: configRequire, exports: configExports },
    { filename: configName, timeout: 1000 });
  const mainExports = {};
  const mainRequire = name => {
    if (name === 'licia/lazyImport') return read => read;
    if (name === 'tslib') return { __decorate: (_, target) => target, __param: () => () => {} };
    if (name.endsWith('659e736630a0f6f2c6888c09786072db.js')) return { default: class {} };
    if (name.endsWith('1099b88d2be769bde97027b6e03a2e17.js')) return { makeSingleton: () => () => {} };
    if (name.endsWith('cf4acb7ba7895d8105f791c02a662bff.js')) return { default: { projectList: {} } };
    assert(name === 'path' || /^\.\/[a-f0-9]{32}\.js$/.test(name), `Unexpected main dependency: ${name}`);
    return {};
  };
  vm.runInNewContext(inputs[mainManagerName].toString(), { require: mainRequire, exports: mainExports },
    { filename: mainManagerName, timeout: 1000 });
  const mainMergeObserved = [];
  for (const [label, response, expectedRoot] of [
    ['main config root absent', { config: {} }, ''],
    ['main config read failure', { error: { type: 'readerror' } }, ''],
    ['main explicit empty root', { config: { miniprogramRoot: '' } }, ''],
    ['main explicit string root', { config: { miniprogramRoot: 'miniprogram/' } }, 'miniprogram/'],
    ['main invalid truthy root type', { config: { miniprogramRoot: true } }, undefined],
  ]) {
    const config = Object.create(configExports.ProjectConfigServiceBase.prototype);
    Object.assign(config, { getProjectConfig: async () => response, isSkylineApp: async () => false,
      vendorService: { translateVersion: async value => value } });
    const main = Object.create(mainExports.ProjectManagerService.prototype);
    Object.assign(main, { projectConfigService: config, _runtimeProjectPatchMap: new Map() });
    const project = await main.getProject('/inert-project');
    assert.equal(project.miniprogramRoot, expectedRoot);
    const filter = await exports.filterFactory(project, 'dev');
    let error, value;
    try { value = filter('miniProgram', 'pages/index/index.js'); } catch (caught) { error = caught; }
    if (expectedRoot === undefined) assert.equal(error?.code, 'ERR_INVALID_ARG_TYPE');
    else { assert.equal(error, undefined); assert.equal(value, 0); }
    mainMergeObserved.push({ label, rootPresent: expectedRoot !== undefined,
      ...(error ? { error: { code: error.code, message: error.message } } : { root: expectedRoot, filterResult: value }) });
  }
  assert.equal(await digest(artifact), before, 'Installed artifact changed during probe');
  const result = { runId: run.id, kind: 'offline-shipped-filter', state: 'passed',
    artifact: { path: artifact, sha256: before, version: JSON.parse(inputs['package.json']).version,
      members: Object.fromEntries(Object.entries(inputs).map(([name, bytes]) =>
        [name, createHash('sha256').update(bytes).digest('hex')])) },
    inputs: await hashFiles(root, ['benchmarks/probe-wechat-compiler-artifact.mjs', 'benchmarks/shared/evidence.mjs']),
    observed, contextObserved, rawRouteObserved, mainMergeObserved, cacheObserved,
    startupRoute: { source: startupName, staticOnly: true, rawProjectDirectlyPassedToCompiler: true },
    limits: ['Service dependencies are stubbed with partial compilation disabled.',
      'This reproduces the invalid captured input; it does not observe which startup path supplied it.',
      'The shipped context formatter defaults absent roots before filtering; this excludes undefined only for that tested formatter path.',
      'Actual backend raw-project methods and compiler facade run with inert service/builder stubs; the builder adapter forwards to the actual filter.',
      'Startup source directly prebuilds raw projects. This route is static evidence, not a replay of the original failing startup or its main-process configuration.',
      'Actual main getProject/config merge and filterData execute with config-read/service stubs. Missing config or roots alone default to an empty string in this version.',
      'A truthy non-string root can reproduce undefined in that merge; no evidence ties that injected input to the original failed startup.',
      'Current shipped cache generation checks discard stale main/attribute responses in three controlled interleavings; this does not establish behavior of the older NW tool at fault time.',
      'Normalizing another object cannot repair the captured object. Mutating it here is a diagnostic control, not a deployed fix.',
      'The installed IDE and original failed runs remain unchanged.',
      'ASAR member hashes identify observed bytes; companion native-file signing/integrity is not validated.'] };
  await writeFile(path.join(run.results, 'probe.json'), JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
  completeRun(run, { scope: result.kind, rootCauseResolved: false,
    cases: observed.length + contextObserved.length + rawRouteObserved.length + mainMergeObserved.length + cacheObserved.length });
  console.log(`Compiler artifact probe: ${run.results}`);
} catch (error) { failRun(run, error); throw error; }
