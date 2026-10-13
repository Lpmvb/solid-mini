import assert from 'node:assert/strict';
import { rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { buildWindowProject } from './build-wechat-window.mjs';
import { bounded, call, navigate } from './wechat-appservice.mjs';
import { closeWeChatProject, launchOrConnectWeChat } from './shared/wechat-launch.mjs';
import { wechatWindowArms, windowFixture, windowSteps, applyWindowOperation,
  checkWindowSnapshot, checkWindowTrace } from './shared/wechat-window.mjs';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';
import { prepareWeChatProject, verifyWeChatBuild } from './shared/wechat-evidence.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const run = runPaths(root, 'wechat-window');
await reserveRun(run);
const sizes = [100, 1000, 5000], rounds = 3;
const launchAttempts = Number(process.env.WECHAT_WINDOW_ATTEMPTS ?? 3);
const result = { runId: run.id, generatedAt: new Date().toISOString(), state: 'running',
  layer: 'WeChat DevTools simulator; actual WXML, native page scroll events and setData callbacks; no device input',
  methodology: {
    samples: 'One warmup and three measured rounds, arm order rotates, no outlier removal',
    sizes, windowSize: 30, rowHeightPx: 32,
    semantics: 'Full-list arms bind/render every row; window binds/renders 30 rows with leading/trailing spacers. Hidden controls retain full view while the window detaches. Every arm retains the full business model.',
    completion: 'Action to final native callback plus separate two-quiet-turn timer/nextTick barrier. No submission means callbackMs=null.',
    scroll: 'Range/rapid steps directly request the model; two native cases call wx.pageScrollTo(duration=0) and require real onPageScroll events. These are programmatic simulator scrolls, not physical mouse/touch input.',
    installation: 'Fixture normalization before timing; create subscriptions, bind data and callback on an already loaded page, not full app cold start.',
    retainedView: 'Full native page.data JSON, including DevTools __webviewId__; report median/min/max because native page metadata varies across instances.',
    startup: 'AppService readiness is a tooling cost on its own port per attempt; every failed attempt stays in attempts and is never counted as a sample.',
    validation: 'Every step checks independent business fixture, full page JSON/range, each rendered WXML dataset/fixed height and HIGH/LOW branches, spacers, subscriptions, callback fence and independent replay of actual patches.',
    boundaries: 'Fixed-height rows and explicit viewport policy; no public API changes, device memory, physical clicks, calibrated thresholds or TSX.',
  },
  measurements: [], correctness: [], screenshots: [], exceptions: [], attempts: [] };
let mini;
const save = async final => writeFile(path.join(run.results, final ? 'results.json' : 'progress.json'),
  JSON.stringify(result, null, 2) + '\n', final ? { flag: 'wx' } : {});

try {
  const evidence = await prepareWeChatProject(root, run, buildWindowProject);
  Object.assign(result, { projectEvidence: evidence, hashes: evidence.buildInputs, bundleHashes: evidence.bundleHashes });
  console.log(`Window project: ${evidence.project}\nRun: ${run.id}`);
  assert(Number.isInteger(launchAttempts) && launchAttempts > 0, 'WECHAT_WINDOW_ATTEMPTS must be a positive integer');
  const reconnect = process.env.WECHAT_CONNECT === '1';
  const firstPort = Number(process.env.WECHAT_WINDOW_PORT ?? 9496);
  const budget = reconnect ? 1 : launchAttempts;
  assert(Number.isInteger(firstPort) && firstPort > 0 && firstPort + budget - 1 <= 65535,
    'Window attempt ports must fit in 1..65535');
  let launched;
  for (let attempt = 1; attempt <= budget; attempt++) {
    const port = firstPort + attempt - 1;
    const record = { attempt, port, state: 'running' };
    result.attempts.push(record);
    await save(false);
    const started = Date.now();
    try {
      const connected = await launchOrConnectWeChat({ project: evidence.project, port, reconnect,
        timeout: 120000, probeTimeout: 15000 }, { buildId: evidence.buildId });
      mini = connected.mini;
      await verifyWeChatBuild(mini, evidence.buildId, bounded);
      Object.assign(record, { state: 'passed', ms: Date.now() - started, method: connected.method });
      launched = { ...connected, attempt };
      break;
    } catch (error) {
      mini?.disconnect(); mini = undefined;
      Object.assign(record, { state: 'failed', ms: Date.now() - started, error: error.stack ?? String(error) });
      // Close only this new run's project. Reconnect never owns the window.
      if (!reconnect) record.close = await closeWeChatProject(evidence.project);
      await save(false);
      if (attempt === budget) throw new Error(`No AppService answered for ${budget} attempts: ` +
        result.attempts.map(item => `${item.attempt}@${item.port}: ${item.error.split('\n')[0]}`).join(' | '));
    }
  }
  result.launch = { method: launched.method, port: launched.port, attempt: launched.attempt,
    sdkLaunchError: launched.sdkLaunchError ?? null };
  mini.on('exception', event => result.exceptions.push(event));
  result.environment = await bounded(mini.evaluate(() => wx.getSystemInfoSync()), 'Window system info');
  for (let round = -1; round < rounds; round++) {
    const offset = (round + 1) % wechatWindowArms.length;
    for (const arm of [...wechatWindowArms.slice(offset), ...wechatWindowArms.slice(0, offset)]) {
      await navigate(mini, `/pages/${arm}/index`);
      for (const n of sizes) {
        const state = { rows: windowFixture(n), start: 0, visible: true }, replay = {};
        async function accept(id, measurement) {
          const view = checkWindowSnapshot(await call(mini, 'windowSnapshot'), arm, state);
          checkWindowTrace(measurement, arm, state, replay, id);
          result.correctness.push({ round, arm, n, id, ...view,
            model: true, range: true, wxml: true, layout: true, branches: true,
            callback: true, replay: true, boundRowsVerified: true });
          if (round >= 0) result.measurements.push({ round, arm, n, id, ...measurement, ...view });
          if (round === 0 && n === 100 && ['install', 'hide', 'show', 'native-end'].includes(id)) {
            const name = `${arm}-${id}.png`;
            await bounded(mini.screenshot({ path: path.join(run.results, name) }), 'Window screenshot');
            result.screenshots.push({ file: name, ...await hashFiles(run.results, [name]) });
          }
          await save(false);
        }
        console.log(`Window ${round}/${arm}/${n}`);
        await accept('install', await call(mini, 'windowMeasure', state.rows, true));
        const steps = windowSteps(n);
        for (const step of steps.filter(s => s.id !== 'clear')) {
          applyWindowOperation(state, step.operation);
          await accept(step.id, await call(mini, 'windowMeasure', step.operation));
        }
        for (const [id, start] of [['native-adjacent', 1], ['native-end', state.rows.length - 30]]) {
          const measurement = await call(mini, 'windowNativeScroll', start * 32);
          assert(measurement.scrollEvents.length > 0, 'Real native scroll event');
          const last = measurement.scrollEvents.at(-1);
          assert(Math.abs(last.scrollTop - start * 32) < 1, 'Native scroll reached the requested position');
          assert.equal(last.start, start, 'Native event derives the requested window');
          state.start = start;
          await accept(id, measurement);
        }
        const clear = steps.find(s => s.id === 'clear');
        applyWindowOperation(state, clear.operation);
        await accept(clear.id, await call(mini, 'windowMeasure', clear.operation));
      }
    }
  }
  assert.equal(result.measurements.length, wechatWindowArms.length * sizes.length * 17 * rounds);
  assert.equal(result.correctness.length, wechatWindowArms.length * sizes.length * 17 * (rounds + 1));
  assert.equal(result.exceptions.length, 0);
  const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
  const ids = result.measurements.filter(m => m.arm === wechatWindowArms[0] && m.n === 100 && m.round === 0).map(m => m.id);
  result.summary = sizes.flatMap(n => ids.map(id => ({ n, id,
    arms: Object.fromEntries(wechatWindowArms.map(arm => {
      const samples = result.measurements.filter(m => m.n === n && m.id === id && m.arm === arm);
      assert.equal(samples.length, rounds);
      const callbacks = samples.filter(m => m.callbackMs !== null);
      assert([0, rounds].includes(callbacks.length));
      return [arm, { samples: rounds, barrierMs: median(samples.map(m => m.barrierMs)),
        callbackMs: callbacks.length ? median(callbacks.map(m => m.callbackMs)) : null,
        callbackMinMs: callbacks.length ? Math.min(...callbacks.map(m => m.callbackMs)) : null,
        callbackMaxMs: callbacks.length ? Math.max(...callbacks.map(m => m.callbackMs)) : null,
        retainedViewBytes: median(samples.map(m => m.retainedViewBytes)),
        retainedViewMinBytes: Math.min(...samples.map(m => m.retainedViewBytes)),
        retainedViewMaxBytes: Math.max(...samples.map(m => m.retainedViewBytes)),
        ...Object.fromEntries(['bytes', 'calls', 'peak', 'projectedRows', 'wxmlRows', 'boundRows']
          .map(key => { assert.equal(new Set(samples.map(m => m[key])).size, 1, `${n}/${id}/${arm}/${key}`);
            return [key, samples[0][key]]; })) }];
    })),
  })));
  await verifyHashes(root, evidence.buildInputs);
  await verifyHashes(root, evidence.bundleHashes);
  await verifyHashes(evidence.project, evidence.projectHashes);
  const cell = v => `${v.callbackMs === null ? 'null' : `${v.callbackMs.toFixed(1)} (${v.callbackMinMs.toFixed(1)}-${v.callbackMaxMs.toFixed(1)})`} / ${v.barrierMs.toFixed(1)} / ${v.bytes} / ${v.calls}`;
  const table = result.summary.map(s => `| ${s.n}/${s.id} | ${wechatWindowArms.map(a => cell(s.arms[a])).join(' | ')} |`);
  const install = result.summary.filter(s => s.id === 'install').map(s => `| ${s.n} | ${wechatWindowArms.map(a => {
    const v = s.arms[a]; return `${v.wxmlRows} / ${v.boundRows} / ${v.retainedViewBytes} (${v.retainedViewMinBytes}-${v.retainedViewMaxBytes})`;
  }).join(' | ')} |`);
  await writeFile(path.join(run.results, 'README.md'), `# 微信模拟器窗口化验证

运行 ${run.id}，仅微信开发者工具模拟器。四组 × 100/1000/5000 行 × 17 步 × 3 正式样本，加一轮预热共 ${result.correctness.length} 次逐步模型、范围、真实 WXML dataset/固定 32px 行高与 HIGH/LOW 分支、占位区高度、绑定行数、callback 栅栏及实际补丁独立重放验证。输入、在线工程与归档产物前后哈希相同，SDK exception 为 ${result.exceptions.length}；本目录保留 ${result.screenshots.length} 张截图与封签产物。

全绑定控制组渲染每一行；窗口组渲染 30 行，并用前后占位区保留滚动距离。隐藏时均撤下 WXML 行，全绑定组仍保存全部视图数据与订阅，窗口组 detach 并清空行数据；全部组均保存完整业务模型。恢复显示和重建订阅在计时内。夹具归一化、模型/节点查询与截图在操作计时外，安装发生在已加载页面，不能当成应用冷启动。

每格 callback 中位数（min-max）ms / 排空栅栏中位数 ms / UTF-8 B / 提交数；无提交时 callback 为 null，保留实际栅栏时间。无剔除。

| 行数/步骤 | createList | bindList | 列 sparse | 30 行窗口 |
| --- | ---: | ---: | ---: | ---: |
${table.join('\n')}

首次安装的真实 WXML 行数 / 绑定行数 / 宿主常驻 JSON B 中位数（min-max）。常驻 JSON 取整个原生 page.data，包含开发者工具的 __webviewId__，所以页面实例不同会使字节数略有变化；各样本原始值保留，模型、补丁字节、节点和绑定数量仍逐项严格核对：

| 总行数 | createList | bindList | 列 sparse | 30 行窗口 |
| --- | ---: | ---: | ---: | ---: |
${install.join('\n')}

\`scroll-adjacent\`、\`jump-end\` 与十次同步 \`rapid-scroll\` 是显式模型切窗；\`native-adjacent\` 与 \`native-end\` 用原生 wx.pageScrollTo(duration=0)，必须捕获真正 onPageScroll 事件、达到请求位置并据事件更新窗口，计时含原生滚动到 callback。后者仍是程序驱动模拟器滚动，不是物理触控。重排后的 \`event-key-update\` 是显式 key 写入，不是点击。固定行高与窗口大小是本实验的业务策略；动态高度、实际用户滚动、设备内存、真机及完整应用冷启动仍须单独验收。窗口组绑定/渲染行数受窗口限制，但完整业务模型随总行数增长；不宣称全部内存只与窗口有关，也不据模拟器数据推出真机或自动阈值。

复跑：npm run benchmark:window:render；WECHAT_WINDOW_PORT 指定空闲端口（默认 9496）。工程封签后不得更改输入重连；旧运行保持原样。
`, { flag: 'wx' });
  result.state = 'passed'; await save(true); completeRun(run);
  await rm(path.join(run.results, 'progress.json'), { force: true });
  console.log(`Saved ${path.relative(root, run.results)}`);
} catch (error) {
  result.state = 'failed'; result.error = error.stack ?? String(error);
  await save(true); failRun(run, error); console.error(result.error); process.exitCode = 1;
} finally { mini?.disconnect(); }
// SDK launch may reject before exposing its socket. The failed run is already
// durable; do not keep the CLI alive waiting for that inaccessible connection.
if (process.exitCode) process.exit(process.exitCode);
