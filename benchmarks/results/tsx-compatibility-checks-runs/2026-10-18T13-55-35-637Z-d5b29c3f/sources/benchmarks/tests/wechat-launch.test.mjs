import assert from 'node:assert/strict';
import test from 'node:test';
import { closeWeChatProject, launchOrConnectWeChat, openWeChatProject } from '../shared/wechat-launch.mjs';

test('SDK success and reconnect await App registration, and reject a stale identity without relaunch', async () => {
  for (const reconnect of [false, true]) {
    let reads = 0, connects = 0, launches = 0;
    const mini = { evaluate: async () => ++reads === 1 ? null : 'wanted' };
    const result = await launchOrConnectWeChat({ project: '/fixture/starting', port: 9450, reconnect }, {
      buildId: 'wanted', wait: async () => {}, automator: {
        launch: async () => { launches++; return mini; },
        connect: async () => { connects++; return mini; },
      }, openProject: async () => assert.fail('Readiness must not create another connection or window'),
    });
    assert.equal(result.mini, mini);
    assert.equal(reads, 2);
    assert.equal(launches, reconnect ? 0 : 1);
    assert.equal(connects, reconnect ? 1 : 0);
  }
  let disconnected = 0;
  await assert.rejects(launchOrConnectWeChat({ port: 9450, reconnect: true }, {
    buildId: 'wanted', automator: { connect: async () => ({ evaluate: async () => 'other',
      disconnect() { disconnected++; } }), launch: async () => assert.fail('Must not relaunch') },
  }), error => error.code === 'WECHAT_BUILD_MISMATCH');
  assert.equal(disconnected, 1);
});

test('SDK version failure waits on the same project and port without another launch', async () => {
  const calls = [];
  const mini = {};
  const options = { project: '/fixture/project with spaces', port: 9443, reconnect: false };
  const versionFailure = new TypeError("Cannot read properties of undefined (reading 'split')");
  const result = await launchOrConnectWeChat(options, {
    automator: { launch: async request => { calls.push(request); throw versionFailure; } },
    openProject: async request => { calls.push(request); return mini; },
  });
  assert.equal(result.mini, mini);
  assert.equal(result.method, 'sdk-launch-connect-wait');
  assert.equal(result.port, options.port);
  assert.equal(result.sdkLaunchError, versionFailure.message);
  assert.equal(calls[0].projectPath, options.project);
  assert.equal(calls[0].port, options.port);
  assert.deepEqual(calls[1], { project: options.project, port: options.port, timeout: 45000,
    probeTimeout: undefined, buildId: undefined, open: false });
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

test('a connected but unready AppService is awaited without recreating its window', async () => {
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
    wait: async () => {},
  });
  assert.equal(result, mini);
  assert.equal(disconnected, true);
  assert.deepEqual(calls, []);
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
  await assert.rejects(openWeChatProject({ project: '/fixture/project', port: 9450, buildId: 'wanted-build' }, {
    runCli: async args => { calls.push(args.join(' ')); },
    connect: async () => stale,
  }), /runs build other-build, expected wanted-build/);
  assert.deepEqual(calls, ['disconnect']);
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
  assert.deepEqual(calls, [{ project: '/fixture/slow', port: 9456, timeout: 180000,
    probeTimeout: 30000, buildId: undefined, open: false }]);
});

test('an absent port opens at most once; connect-only failure preserves the existing window', async () => {
  let connections = 0;
  const calls = [];
  const mini = { evaluate: async () => 'build' };
  assert.equal(await openWeChatProject({ project: '/fixture/new', port: 9450, buildId: 'build' }, {
    runCli: async args => calls.push(args),
    connect: async () => { if (++connections === 1) throw new Error('closed port'); return mini; },
  }), mini);
  assert.deepEqual(calls, [['auto', '--project', '/fixture/new', '--auto-port', '9450', '--trust-project']]);
  await assert.rejects(openWeChatProject({ project: '/fixture/new', port: 9450, open: false, timeout: 5 }, {
    runCli: async () => assert.fail('An SDK-opened window must never be relaunched'),
    connect: async () => { throw new Error('configuration not ready'); },
    wait: async () => new Promise(resolve => setTimeout(resolve, 1)),
  }), /configuration not ready/);
});
