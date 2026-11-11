import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import test from 'node:test';
import { captureSimulatorScreenshot } from '../shared/simulator-screenshot.mjs';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a5r0AAAAASUVORK5CYII=', 'base64');
async function fixture(t) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'simulator-screenshot-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const state = { route: 'pages/native-static/index', build: 'owned-build', data: png.toString('base64') };
  const target = { id: 42, url: 'http://127.0.0.1:51234/__pageframe__/' + state.route };
  const calls = [];
  const targets = [{ id: 1, url: 'devtools://frontend' }, target];
  const mini = { async evaluate(fn, ...args) {
    const value = await vm.runInNewContext('(' + fn.toString() + ')(...args)', {
      args, URL, getApp: () => ({ __benchmarkBuild: state.build }),
      getCurrentPages: () => [{ route: state.route }],
      top: { __global__: { __messager__: { async invoke(...call) {
        calls.push(call);
        const [, , service, method, id, command, options] = call;
        if (service === 'IProxyService' && method === 'getWebContentsSnapshot') return targets;
        assert.equal(service, 'IWebviewManagerServiceMain'); assert.equal(id, 42);
        if (method === 'getProcessId') return 23456;
        assert.equal(method, 'sendDebuggerCommand'); assert.equal(command, 'Page.captureScreenshot');
        assert.deepEqual(JSON.parse(JSON.stringify(options)), { format: 'png', fromSurface: true });
        if (state.afterCapture) state.afterCapture();
        return { data: state.data };
      } } } },
    });
    return typeof value === 'string' ? value : JSON.parse(JSON.stringify(value));
  } };
  return { mini, state, target, targets, calls,
    options: { route: state.route, buildId: state.build, file: path.join(dir, 'capture.png') } };
}

test('direct simulator screenshot selects the current native renderer without sandbox writes', async t => {
  const f = await fixture(t);
  const evidence = await captureSimulatorScreenshot(f.mini, f.options);
  assert.deepEqual(await readFile(f.options.file), png);
  assert.equal(evidence.target.id, 42); assert.equal(evidence.pid, 23456);
  assert.equal(evidence.width, 1); assert.equal(evidence.height, 1);
  assert.deepEqual(f.calls.map(call => call[3]), ['getWebContentsSnapshot', 'getProcessId', 'sendDebuggerCommand']);
});

test('screenshot refuses stale build, ambiguous targets, page changes and invalid PNG data', async t => {
  for (const kind of ['build', 'ambiguous', 'navigation', 'png']) await t.test(kind, async t => {
    const f = await fixture(t);
    if (kind === 'build') f.state.build = 'unrelated-build';
    if (kind === 'ambiguous') f.targets.push({ ...f.target, id: 43 });
    if (kind === 'navigation') f.state.afterCapture = () => { f.state.route = 'pages/other/index'; };
    if (kind === 'png') f.state.data = Buffer.from('Not a screenshot').toString('base64');
    await assert.rejects(captureSimulatorScreenshot(f.mini, f.options));
    await assert.rejects(stat(f.options.file), { code: 'ENOENT' });
    if (kind === 'build') assert.equal(f.calls.length, 0);
    if (kind === 'ambiguous') assert.equal(f.calls.length, 1);
  });
});
