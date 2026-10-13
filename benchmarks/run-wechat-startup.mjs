import assert from 'node:assert/strict';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import { buildStartupProject, startupArms } from './build-wechat-startup.mjs';
import { coupons } from './shared/workloads.mjs';
import { applyDensityPatch } from './shared/density-cases.mjs';
import { bounded, call, navigate } from './wechat-appservice.mjs';
import { closeWeChatProject, launchOrConnectWeChat } from './shared/wechat-launch.mjs';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';
import { prepareWeChatProject, verifyWeChatBuild } from './shared/wechat-evidence.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const warmRows = [100, 1000, 5000];
const attemptBudget = 3;
const run = runPaths(root, 'wechat-startup');
await reserveRun(run);
const result = { runId: run.id, generatedAt: new Date().toISOString(), state: 'running',
  layer: 'WeChat DevTools simulator; no physical device',
  methodology: {
    cold: 'New app session after closing and reopening the sealed project; first page has 1000 rows',
    appTiming: 'app.js clock initialization to onReady and verified WXML; excludes native process startup and code loading before app.js',
    warm: 'Fresh page reLaunch in the same app session, 100/1000/5000 rows; not a cold application start',
    firstScreen: 'onLoad to onReady; selector verification after ready and all callbacks reported separately',
    installation: 'Fixture generation plus synchronous onLoad, reactive scheduling and first native callback reported separately',
    controller: 'SDK/CLI open through retrieval of verified WXML includes tooling and RPC latency; not application performance',
    validation: 'All seven fields of every real WXML node, model, callbacks, JSON patch replay and new session identity',
    samples: 'Three new app sessions per arm by default; all samples retained, no outlier removal',
    retries: `Only a failed open, build check or WXML verification is retried (up to ${attemptBudget} times per sample); a slow but valid sample is never repeated`,
  }, projects: [], hashes: {}, bundleHashes: {}, measurements: [], attempts: [], closes: [],
  screenshots: [], exceptions: [] };
let mini;
const save = async final => writeFile(path.join(run.results, final ? 'startup.json' : 'progress.json'),
  JSON.stringify(result, null, 2) + '\n', final ? { flag: 'wx' } : {});
function check(sample) {
  const expected = coupons(sample.rows);
  assert.deepEqual(sample.model, expected);
  assert.equal(sample.summary?.dataset.count, sample.rows);
  assert.equal(sample.nodes.length, sample.rows);
  for (let i = 0; i < sample.rows; i++) {
    assert(sample.nodes[i].width > 0 && sample.nodes[i].height > 0, `WXML row ${i} layout`);
    for (const field of Object.keys(expected[i]))
      assert.deepEqual(sample.nodes[i].dataset[field], expected[i][field], `WXML row ${i}/${field}`);
  }
  let replay = [];
  for (const json of sample.patches) replay = applyDensityPatch(replay, JSON.parse(json));
  assert.deepEqual(replay, expected, 'Independent initial patch replay');
  assert.equal(sample.calls, 1); assert.equal(sample.peak, 1); assert.equal(sample.pending, 0);
  assert.equal(sample.bytes, sample.patches.reduce((sum, json) => sum + Buffer.byteLength(json), 0));
  for (const metric of ['installationMs', 'installationAndCallbackMs', 'readyMs', 'verifiedWxmlMs',
    'queryMs', 'appJsToReadyMs', 'appJsToVerifiedWxmlMs', 'appLaunchMs'])
    assert(Number.isFinite(sample[metric]) && sample[metric] >= 0, `Startup clock ${metric}`);
  assert(sample.verifiedWxmlMs >= Math.max(sample.readyMs, sample.installationAndCallbackMs));
}
try {
  assert(process.env.WECHAT_CONNECT !== '1' && process.env.WECHAT_SKIP_BUILD !== '1',
    'Cold startup needs new sealed projects and new app sessions; reconnect/skip-build cannot measure it');
  const rounds = Number(process.env.WECHAT_STARTUP_ROUNDS ?? 3);
  const port = Number(process.env.WECHAT_STARTUP_PORT ?? 9500);
  assert(Number.isInteger(rounds) && rounds >= 1 && rounds <= 20, 'Invalid startup rounds');
  const portCount = rounds * startupArms.length * attemptBudget;
  assert(Number.isInteger(port) && port >= 1 && port + portCount - 1 <= 65535,
    'Invalid startup port range');
  result.methodology.rounds = rounds;
  result.methodology.ports = `${port}-${port + portCount - 1}, a separate port per attempt; close acknowledgement does not imply immediate port release`;
  for (const arm of startupArms) {
    const directories = { ...run, generated: path.join(run.generated, arm), results: path.join(run.results, arm) };
    await mkdir(directories.results);
    const evidence = await prepareWeChatProject(root, directories, project => buildStartupProject(project, arm));
    result.projects.push({ arm, ...evidence });
    Object.assign(result.hashes, evidence.buildInputs);
    Object.assign(result.bundleHashes, evidence.bundleHashes);
  }
  const sessions = new Set();
  // A measurement needs a genuinely new AppService. Reusing the previous
  // window would report a warm page as a cold start, so it is a failed attempt.
  async function coldSample(evidence, firstPort, round) {
    const attempts = [];
    for (let attempt = 1; attempt <= attemptBudget; attempt++) {
      const started = performance.now();
      const port = firstPort + attempt - 1;
      const record = { arm: evidence.arm, round, attempt, port, state: 'running' };
      result.attempts.push(record);
      await save(false);
      try {
        // Initial compilation and AppService readiness are tooling costs.
        // Keep a bounded readiness budget and preserve each failed attempt.
        const launched = await launchOrConnectWeChat({ project: evidence.project, port, reconnect: false,
          timeout: 120000, probeTimeout: 15000 }, { buildId: evidence.buildId });
        mini = launched.mini;
        mini.on('exception', event => result.exceptions.push({ arm: evidence.arm, attempt, event }));
        await verifyWeChatBuild(mini, evidence.buildId, bounded);
        result.environment ??= await bounded(mini.evaluate(() => wx.getSystemInfoSync()), 'Startup system info');
        const cold = await call(mini, 'startupSnapshot');
        assert.equal(cold.loadIndex, 1, 'Cold sample must be the first page of its application session');
        assert(!sessions.has(cold.sessionId),
          'The reopened project kept its previous application session; this is not a cold start');
        Object.assign(record, { state: 'passed', ms: performance.now() - started });
        attempts.push(record);
        await save(false);
        return { launched, cold, attempts };
      } catch (error) {
        Object.assign(record, { state: 'failed', ms: performance.now() - started,
          error: error.stack ?? String(error) });
        attempts.push(record);
        mini?.disconnect(); mini = undefined;
        const close = await closeWeChatProject(evidence.project);
        record.close = close;
        await save(false);
        if (attempt === attemptBudget) {
          throw new Error(`Cold start of ${evidence.arm} failed ${attemptBudget} times: ` +
            `${attempts.map(item => `${item.attempt}: ${item.error.split('\n')[0]}`).join(' | ')}`);
        }
      }
    }
  }
  for (let round = 0; round < rounds; round++) {
    const offset = round % startupArms.length;
    for (const arm of [...startupArms.slice(offset), ...startupArms.slice(0, offset)]) {
      const evidence = result.projects.find(project => project.arm === arm);
      console.log(`Startup cold ${round}/${arm}; project ${evidence.project}`);
      const sessionPort = port + (round * startupArms.length + startupArms.indexOf(arm)) * attemptBudget;
      const { launched, cold, attempts } = await coldSample(evidence, sessionPort, round);
      // The controller cost of the attempt that actually produced this sample;
      // earlier failed attempts stay visible in `attempts` but are not added.
      cold.controllerLaunchToVerifiedMs = attempts.at(-1).ms;
      cold.controllerAttemptsMs = attempts.reduce((total, item) => total + item.ms, 0);
      check(cold);
      sessions.add(cold.sessionId);
      result.measurements.push({ round, mode: 'cold', ...cold,
        launch: { method: launched.method, port: launched.port, sdkLaunchError: launched.sdkLaunchError ?? null },
        attempts });
      if (round === 0) {
        const file = `${arm}-cold.png`;
        await bounded(mini.screenshot({ path: path.join(run.results, file) }), 'Startup screenshot');
        result.screenshots.push({ file, hashes: await hashFiles(run.results, [file]) });
      }
      for (const rows of warmRows) {
        console.log(`Startup warm ${round}/${arm}/${rows}`);
        await navigate(mini, `/pages/startup/index?rows=${rows}`);
        const warm = await call(mini, 'startupSnapshot');
        check(warm); assert.equal(warm.sessionId, cold.sessionId);
        assert.equal(warm.loadIndex, 2 + warmRows.indexOf(rows));
        result.measurements.push({ round, mode: 'warm', ...warm });
      }
      await save(false);
      mini.disconnect(); mini = undefined;
      result.closes.push({ arm, round, ...await closeWeChatProject(evidence.project) });
    }
  }
  assert.equal(result.exceptions.length, 0);
  for (const evidence of result.projects) {
    await verifyHashes(root, evidence.buildInputs);
    await verifyHashes(root, evidence.bundleHashes);
    await verifyHashes(evidence.project, evidence.projectHashes);
  }
  const metrics = ['installationMs', 'installationAndCallbackMs', 'readyMs', 'verifiedWxmlMs',
    'appJsToReadyMs', 'appJsToVerifiedWxmlMs', 'controllerLaunchToVerifiedMs'];
  const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
  result.summary = ['cold', 'warm'].flatMap(mode =>
    (mode === 'cold' ? [1000] : warmRows).flatMap(rows =>
      startupArms.map(arm => {
        const samples = result.measurements.filter(s => s.mode === mode && s.rows === rows && s.arm === arm);
        assert.equal(samples.length, rounds);
        return { mode, rows, arm, samples: samples.length, bytes: samples[0].bytes,
          metrics: Object.fromEntries(metrics.filter(key => samples[0][key] !== undefined).map(key => {
            const values = samples.map(s => s[key]);
            return [key, { median: median(values), min: Math.min(...values), max: Math.max(...values) }];
          })) };
      })));
  const cell = metric => `${metric.median.toFixed(1)} (${metric.min.toFixed(1)}-${metric.max.toFixed(1)})`;
  const table = result.summary.map(s => `| ${s.mode}/${s.rows}/${s.arm} | ${cell(s.metrics.installationMs)} | ${cell(s.metrics.installationAndCallbackMs)} | ${cell(s.metrics.readyMs)} | ${cell(s.metrics.verifiedWxmlMs)} | ${s.bytes} |`);
  const coldTable = result.summary.filter(s => s.mode === 'cold').map(s =>
    `| ${s.arm} | ${cell(s.metrics.appJsToReadyMs)} | ${cell(s.metrics.appJsToVerifiedWxmlMs)} | ${cell(s.metrics.controllerLaunchToVerifiedMs)} |`);
  await writeFile(path.join(run.results, 'README.md'), `# 微信首屏与应用 JS 启动

运行 ${run.id}，每格 ${rounds} 样本，轮转组顺序，不剔除。${sessions.size} 个不同应用实例，${result.measurements.length} 次页面挂载；每次验证所有七字段 WXML 行、布局、模型、原生 callback 与实际 JSON 补丁独立重放。四张冷启动截图与封签工程快照保留，输入和产物前后哈希一致。仅开发者工具模拟器。

cold 为关闭并重开本次封签工程的首个 1000 行页面；warm 为同一个应用内 reLaunch 创建的新页面（不是 reset 已挂载的绑定）。视图均为相同平铺七字段 WXML，无子组件、窗口化或 TSX。安装同步时间包含夹具生成、setup 与同步 onLoad；首次 callback 包括响应式调度和原生提交。ready 是 onLoad 到 onReady，WXML 是 ready 和 callback 均完成后首次节点查询的验证终点，不把查询终点称为精确首帧。

各项中位数（min-max）ms；初始补丁字节保留：

| 模式/表长/API | 同步安装 | 安装到 callback | onReady | WXML 验证 | 补丁 B |
| --- | ---: | ---: | ---: | ---: | ---: |
${table.join('\n')}

应用计时从 app.js 中首次读取时钟到首个页面 onReady / WXML 验证，包含之后的运行时执行、页面 setup 和渲染；**不覆盖 app.js 之前的代码加载、微信原生进程启动、完整设备冷启动或设备内存**。控制器时间从 SDK/CLI 开窗到取回结果，含 SDK 回退、编译、连接和 RPC，不用于框架排名：

| API | app.js 到 onReady | app.js 到 WXML 验证 | 控制器开窗到取回结果 |
| --- | ---: | ---: | ---: |
${coldTable.join('\n')}

这 ${rounds} 个模拟器样本只描述本次运行，不能推出真机或稳定启动排名。queryMs、时钟、应用实例、页序号、原始补丁和各样本在 startup.json；warm 的 app.js 累积时间不用于首屏比较。复跑：WECHAT_STARTUP_PORT=<空闲端口范围起点> npm run benchmark:startup:render（默认 9500，每次尝试使用独立端口，默认保留 36 个端口供 12 个实例各最多三次尝试）。该入口拒绝 reconnect/skip-build，以免把现有实例当冷启动。WECHAT_STARTUP_ROUNDS 可改样本数（1-20，默认 3）；仅关闭本次创建的工程，其他窗口不关闭。关闭与失败重试记录也保留，关闭 CLI 返回不代表端口已立即释放。
`, { flag: 'wx' });
  result.state = 'passed'; await save(true); completeRun(run);
  await rm(path.join(run.results, 'progress.json'), { force: true });
  console.log(`Saved ${path.relative(root, run.results)}`);
} catch (error) {
  result.state = 'failed'; result.error = error.stack ?? String(error);
  await save(true); failRun(run, error); console.error(result.error); process.exitCode = 1;
} finally { mini?.disconnect(); }
process.exit(process.exitCode ?? 0);
