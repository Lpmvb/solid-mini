import assert from 'node:assert/strict';
import test from 'node:test';
import { closeWeChatProject, launchOrConnectWeChat, openWeChatProject } from '../shared/wechat-launch.mjs';

test('SDK version failure falls back for the same project and port; other failures do not', async () => {
  const calls = [];
  const mini = {};
  const options = { project: '/fixture/project with spaces', port: 9443, reconnect: false };
  const versionFailure = new TypeError("Cannot read properties of undefined (reading 'split')");
  const result = await launchOrConnectWeChat(options, {
    automator: { launch: async request => { calls.push(request); throw versionFailure; } },
    openProject: async request => { calls.push(request); return mini; },
  });
  assert.equal(result.mini, mini);
  assert.equal(result.method, 'cli-auto-connect');
  assert.equal(result.port, options.port);
  assert.equal(result.sdkLaunchError, versionFailure.message);
  assert.equal(calls[0].projectPath, options.project);
  assert.equal(calls[0].port, options.port);
  assert.deepEqual(calls[1], { project: options.project, port: options.port, timeout: 45000,
    probeTimeout: undefined, buildId: undefined });
  await assert.rejects(launchOrConnectWeChat(options, {
    automator: { launch: async () => { throw new Error('connection refused'); } },
    openProject: async () => { assert.fail('Unrelated failure must not open another window'); },
  }), /connection refused/);
});

test('reconnect never invokes CLI or SDK launch; an invalid port is refused before connection', async () => {
  const mini = {};
  const sdk = { connect: async options => {
    assert.equal(options.wsEndpoint, 'ws://127.0.0.1:9443'); return mini;
  }, launch: async () => assert.fail('Reconnect must not launch') };
  assert.deepEqual(await launchOrConnectWeChat({ port: 9443, reconnect: true }, {
    automator: sdk, openProject: async () => assert.fail('Reconnect must not open'),
  }), { mini, method: 'connect', port: 9443 });
  await assert.rejects(launchOrConnectWeChat({ port: NaN }, { automator: sdk }), /Invalid automation port/);
});

test('CLI connection requires a responsive AppService and disconnects a failed probe', async () => {
  const calls = []; let disconnected = false;
  let attempts = 0;
  const mini = { evaluate: async fn => {
    assert.match(String(fn), /__benchmarkBuild/); return 'build-2';
  } };
  const result = await openWeChatProject({ project: '/fixture/project with spaces', port: 9443, buildId: 'build-2' }, {
    runCli: async args => { calls.push(args); },
    connect: async () => ++attempts === 1
      ? { evaluate: async () => { throw new Error('AppService not ready'); },
        disconnect() { disconnected = true; } }
      : mini,
  });
  assert.equal(result, mini);
  assert.equal(disconnected, true);
  assert.deepEqual(calls, [['auto', '--project', '/fixture/project with spaces',
    '--auto-port', '9443', '--trust-project']]);
});

test('an already-open automation window is reused without opening a second one', async () => {
  let cliCalls = 0;
  const mini = { evaluate: async () => 'build-one' };
  const result = await openWeChatProject({ project: '/fixture/project', port: 9450, buildId: 'build-one' }, {
    runCli: async () => { cliCalls++; },
    connect: async () => mini,
  });
  assert.equal(result, mini);
  assert.equal(cliCalls, 0, 'Reuse must happen before any CLI launch');
});

test('a port running another project is never adopted as this run', async () => {
  const calls = [];
  const stale = { evaluate: async () => 'other-build', disconnect() { calls.push('disconnect'); } };
  const fresh = { evaluate: async () => 'wanted-build' };
  let connections = 0;
  const result = await openWeChatProject({ project: '/fixture/project', port: 9450, buildId: 'wanted-build' }, {
    runCli: async args => { calls.push(args.join(' ')); },
    connect: async () => (++connections === 1 ? stale : fresh),
  });
  assert.equal(result, fresh);
  assert.equal(calls[0], 'disconnect');
  assert(calls.some(call => call.includes('--auto-port 9450')), 'A stale port must trigger the CLI launch');
});

test('closing names only the measured project, and a failed close is reported instead of thrown', async () => {
  const calls = [];
  assert.deepEqual(await closeWeChatProject('/fixture/project one', { runCli: async args => calls.push(args) }),
    { closed: true });
  assert.deepEqual(calls, [['close', '--project', '/fixture/project one']]);
  const failure = await closeWeChatProject('/fixture/gone',
    { runCli: async () => { throw new Error('no such project window'); } });
  assert.equal(failure.closed, false);
  assert.match(failure.error, /no such project window/);
});

test('a longer ready budget is forwarded to the CLI fallback for a first compile', async () => {
  const calls = [];
  await launchOrConnectWeChat({ project: '/fixture/slow', port: 9456, timeout: 180000, probeTimeout: 30000 },
    { automator: { launch: async () => { throw new TypeError("Cannot read properties of undefined (reading 'split')"); } },
      openProject: async request => { calls.push(request); return {}; } });
  assert.deepEqual(calls, [{ project: '/fixture/slow', port: 9456, timeout: 180000, probeTimeout: 30000, buildId: undefined }]);
});
