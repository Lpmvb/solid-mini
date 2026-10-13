import { spawn } from 'node:child_process';
import automator from 'miniprogram-automator';
import { bounded } from '../wechat-appservice.mjs';

export const wechatCliPath = '/Applications/wechatwebdevtools.app/Contents/MacOS/cli';

export function runWeChatCli(args, label) {
  return new Promise((resolve, reject) => {
    const child = spawn(wechatCliPath, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`${label} timed out after 45000 ms`));
    }, 45000);
    let output = '';
    child.stdout.on('data', chunk => { output += chunk; });
    child.stderr.on('data', chunk => { output += chunk; });
    child.once('error', error => { clearTimeout(timer); reject(error); });
    child.once('close', code => {
      clearTimeout(timer);
      if (code === 0) resolve(output);
      else reject(new Error(`${label} failed (${code}): ${output.trim().slice(-500)}`));
    });
  });
}

function sleep(milliseconds) {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}

// The installed SDK's launch path dies in licia's version comparison against
// this DevTools build ("Cannot read properties of undefined (reading 'split')").
// The CLI can still open the project and enable automation; connecting over the
// resulting websocket is equivalent, and the build marker still proves identity.
export async function openWeChatProject({ project, port, timeout = 30000, probeTimeout = 10000, buildId }, dependencies = {}) {
  const cli = dependencies.runCli ?? runWeChatCli;
  const connect = dependencies.connect ?? (options => automator.connect(options));
  const ready = async () => {
    let mini;
    try {
      mini = await bounded(connect({ wsEndpoint: `ws://127.0.0.1:${port}` }), 'Connect via CLI', probeTimeout);
      const live = await bounded(mini.evaluate(() => getApp().__benchmarkBuild), 'Probe via CLI', probeTimeout);
      // Ports are reused across sessions. Without this check a stale window
      // would be measured and reported as this project's run.
      if (buildId && live !== buildId) throw new Error(`Port ${port} runs build ${live}, expected ${buildId}`);
      return mini;
    } catch (error) {
      mini?.disconnect();
      throw error;
    }
  };
  // Reuse an already-open automation window on this port; opening a second one
  // fails with "Port is in use" and would discard the operator's window.
  try { return await ready(); }
  catch { /* The port is either closed or not serving automation yet. */ }
  await cli(['auto', '--project', project, '--auto-port', String(port), '--trust-project'], 'WeChat CLI auto');
  const started = Date.now();
  let lastError;
  while (Date.now() - started < timeout) {
    try {
      return await ready();
    } catch (error) {
      lastError = error;
      await sleep(1000);
    }
  }
  throw lastError ?? new Error(`CLI opened ${project} but no AppService answered on ${port}`);
}

export async function launchOrConnectWeChat({ project, port, timeout = 45000,
  probeTimeout, reconnect = process.env.WECHAT_CONNECT === '1' }, { buildId, ...dependencies } = {}) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new TypeError('Invalid automation port');
  const sdk = dependencies.automator ?? automator;
  if (reconnect) {
    const mini = await bounded(sdk.connect({ wsEndpoint: `ws://127.0.0.1:${port}` }), 'Connect density');
    return { mini, method: 'connect', port };
  }
  try {
    const mini = await bounded(sdk.launch({ cliPath: wechatCliPath, projectPath: project,
      trustProject: true, port, timeout }), 'Launch density', timeout + 10000);
    return { mini, method: 'sdk-launch', port };
  } catch (error) {
    // Unrelated failures keep their original evidence and never launch another
    // window. This fallback addresses the observed version-comparison failure.
    if (!(error instanceof TypeError) || !/undefined.*['"]split['"]/.test(error.message)) throw error;
    const mini = await (dependencies.openProject ?? openWeChatProject)({ project, port, timeout, probeTimeout, buildId });
    return { mini, method: 'cli-auto-connect', port, sdkLaunchError: error.message };
  }
}

// A cold-start measurement must not reuse the previous window. Closing is best
// effort: the caller decides whether a failed close invalidates the sample.
export async function closeWeChatProject(project, dependencies = {}) {
  const cli = dependencies.runCli ?? runWeChatCli;
  try {
    await cli(['close', '--project', project], 'WeChat CLI close');
    return { closed: true };
  } catch (error) {
    return { closed: false, error: error.message };
  }
}
