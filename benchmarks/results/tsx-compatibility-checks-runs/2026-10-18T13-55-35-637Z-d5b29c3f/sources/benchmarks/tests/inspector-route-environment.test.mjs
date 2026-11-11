import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { inspectInspectorRouteEnvironment, installScopedInspectorRoute, inspectorRouteSources } from '../experimental/inspector-route-environment.mjs';
import { installInspectorPC13Route } from '../experimental/inspector-pc13-route.mjs';

const json = file => JSON.parse(readFileSync(file));
const archive = 'benchmarks/results/inspector-route-lifecycle-runs/2026-10-17T08-15-19-320Z-cdfe813c/sources';
const route = json('benchmarks/results/inspector-sdk-listener-route-runs/2026-10-16T12-41-54-238Z-89c6352a/analysis.json');
const context = json(path.join(archive, route.source)), preload = json(path.join(archive, context.preloadSource));
const sources = {
  sdk: readFileSync(path.join(archive, route.runtimeSource.file), 'utf8'),
  preload: readFileSync(path.join(archive, preload.runtime.sourceFile), 'utf8'),
  webview: readFileSync(path.join(archive, context.runtimeSources.find(s => s.url.includes('/__dev__/WAWebview.js?')).file), 'utf8'),
};
const environment = inspectInspectorRouteEnvironment({ enabled: true, platform: 'darwin', framework: 'exparser', sources });

function fixture() {
  const original = Array.from({ length: 6 }, () => new Proxy(function () {}, {}));
  const list = original.slice(), service = { _cmdListeners: new Map([['51', list]]) };
  const target = new EventTarget(), abort = new AbortController();
  const options = { enabled: true, environment, listeners: original, publisherSlot: 2, target, signal: abort.signal };
  return { original, list, service, target, abort, options,
    install(overrides = {}) { return installScopedInspectorRoute(service, { ...options, ...overrides }, installInspectorPC13Route); } };
}

test('only explicit opt-in with all three complete runtime sources passes the environment gate', () => {
  assert.deepEqual(environment.hashes, inspectorRouteSources); assert.equal(environment.supported, true);
  for (const enabled of [false, undefined, 1, 'true'])
    assert.equal(inspectInspectorRouteEnvironment({ enabled, sources }).reason, 'disabled');
  for (const key of Object.keys(sources)) {
    assert.equal(inspectInspectorRouteEnvironment({ enabled: true, platform: 'darwin', framework: 'exparser',
      sources: { ...sources, [key]: sources[key] + '\n' } }).reason, 'source-mismatch');
  }
  for (const options of [{ platform: 'linux' }, { framework: 'unknown' }, { sources: {} }]) {
    assert.equal(inspectInspectorRouteEnvironment({ enabled: true, platform: 'darwin', framework: 'glass-easel', sources, ...options }).supported, false);
  }
});

test('disabled and unsupported environments never read or change SDK state', () => {
  const service = new Proxy({}, { get() { throw Error('SDK read'); } });
  for (const options of [undefined, { enabled: false }, { enabled: true },
    { enabled: true, environment: { ...environment, hashes: { ...environment.hashes, preload: 'unknown' } } }]) {
    assert.equal(installScopedInspectorRoute(service, options, () => { throw Error('installed'); }).state().installed, false);
  }
});

test('missing lifecycle, cancelled signal and stale bindings preserve the original listener table', () => {
  for (const overrides of [{ signal: undefined }, { target: undefined }, { publisherSlot: undefined },
    { listeners: Array(6).fill(() => {}) }]) {
    const f = fixture(), h = f.install(overrides);
    assert.equal(h.state().installed, false); assert.deepEqual(f.list, f.original);
  }
  const f = fixture(); f.abort.abort(); assert.equal(f.install().state().reason, 'cancelled'); assert.deepEqual(f.list, f.original);
});

test('pagehide and caller cancellation automatically restore exact references without waiting for another SDK message', () => {
  for (const kind of ['hide', 'abort', 'explicit']) {
    const f = fixture(), h = f.install(), retained = f.list.slice();
    assert.equal(h.state().enabled, true);
    if (kind === 'hide') f.target.dispatchEvent(new Event('pagehide'));
    else if (kind === 'abort') f.abort.abort(); else h.deactivate();
    assert.equal(h.state().enabled, false); assert.equal(h.state().restored, true);
    assert.equal(h.state().attached, false); assert.deepEqual(f.list, f.original);
    const before = h.state().calls;
    for (const fn of retained) fn({ command: 'other', data: {} }, { from: 'project', fromShortName: 'project' });
    assert.equal(h.state().calls, before);
  }
});

test('foreign table ownership is preserved on automatic lifecycle cleanup', () => {
  const f = fixture(), h = f.install(), foreign = new Map(f.service._cmdListeners);
  f.service._cmdListeners = foreign; f.abort.abort();
  assert.equal(f.service._cmdListeners, foreign); assert.equal(h.state().restored, false);
  assert.equal(h.state().enabled, false); assert.equal(h.state().attached, false);
});

test('registration failure cleans both lifecycle subscriptions before propagating the original error', () => {
  const f = fixture(), marker = Error('subscription failed'); let removed = 0;
  const target = { addEventListener() { throw marker; }, removeEventListener() { removed++; } };
  assert.throws(() => f.install({ target }), error => error === marker);
  assert(removed > 0); assert.deepEqual(f.list, f.original);
});
