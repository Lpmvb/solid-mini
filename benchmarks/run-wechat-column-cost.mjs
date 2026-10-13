import assert from 'node:assert/strict';
import { rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { buildColumnCostProject } from './build-wechat-column-cost.mjs';
import { bounded, call, navigate } from './wechat-appservice.mjs';
import { launchOrConnectWeChat } from './shared/wechat-launch.mjs';
import { columnCostArms, costFixture, costSteps, checkCostSample } from './shared/wechat-column-cost.mjs';
import { applyWindowOperation } from './shared/wechat-window.mjs';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';
import { prepareWeChatProject, verifyWeChatBuild } from './shared/wechat-evidence.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const run = runPaths(root, 'wechat-column-cost');
await reserveRun(run);
const sizes = [100, 1000, 5000], rounds = 3;
const result = { runId: run.id, generatedAt: new Date().toISOString(), state: 'running',
  methodology: {
    layer: 'WeChat DevTools simulator; actual WXML and native setData callbacks, no physical input',
    sizes, rounds, warmups: 1, arms: columnCostArms,
    controls: 'Framework/native pairs use byte-identical WXML and identical JSON patches. Plain pairs remove only HIGH/LOW branch nodes. Hidden steps remove all rendered rows but retain all page data.',
    timing: 'Action-to-callback and two-quiet-turn barrier; separate action-to-setData delay, synchronous setData return and setData-to-callback. Native segment includes the shared witness wrapper.',
    validation: 'Every sample independently checks full model, range/page view, all WXML row datasets/heights, branch datasets/layout, callback fence, patch shape and replay. Normalization, selectors, screenshots and launch outside timing.',
    boundaries: 'Three simulator samples per cell, no outlier removal, not a device/cold-start result. Runtime internals of WXML diff and transport are not individually instrumented.',
  }, measurements: [], correctness: [], screenshots: [], exceptions: [] };
const save = final => writeFile(path.join(run.results, final ? 'results.json' : 'progress.json'),
  JSON.stringify(result, null, 2) + '\n', final ? { flag: 'wx' } : {});
let mini;
try {
  const evidence = await prepareWeChatProject(root, run, buildColumnCostProject);
  Object.assign(result, { projectEvidence: evidence, hashes: evidence.buildInputs, bundleHashes: evidence.bundleHashes });
  console.log(`Column cost run ${run.id}\nProject ${evidence.project}`);
  const started = Date.now();
  const launched = await launchOrConnectWeChat({
    project: evidence.project, port: Number(process.env.WECHAT_COLUMN_COST_PORT ?? 9508),
    timeout: 120000, probeTimeout: 15000,
  }, { buildId: evidence.buildId });
  mini = launched.mini;
  result.launch = { method: launched.method, port: launched.port,
    sdkLaunchError: launched.sdkLaunchError ?? null, ms: Date.now() - started };
  await verifyWeChatBuild(mini, evidence.buildId, bounded);
  mini.on('exception', event => result.exceptions.push(event));
  result.environment = await bounded(mini.evaluate(() => wx.getSystemInfoSync()), 'Column cost system info');
  for (let round = -1; round < rounds; round++) {
    const offset = (round + 1) % columnCostArms.length;
    for (const descriptor of [...columnCostArms.slice(offset), ...columnCostArms.slice(0, offset)]) {
      await navigate(mini, `/pages/${descriptor.name}/index`);
      for (const n of sizes) {
        console.log(`Column cost ${round}/${descriptor.name}/${n}`);
        const state = { rows: costFixture(n), start: 0, visible: true }, replay = {};
        const accept = async (id, trace) => {
          const snapshot = await call(mini, 'windowSnapshot');
          const view = checkCostSample(snapshot, trace, descriptor, state, replay, id);
          const expectedKeys = id === 'install' ? ['listData', ...(descriptor.split ? ['listDataAmount'] : []),
            'windowStart', 'windowEnd', 'windowTotal', 'windowSize', 'windowVisible']
            : ['visible-one', 'hidden-one'].includes(id)
              ? [descriptor.split ? 'listDataAmount[0]' : 'listData[0].amount']
              : ['windowStart', 'windowEnd', 'windowTotal', 'windowSize', 'windowVisible'];
          assert.deepEqual(Object.keys(JSON.parse(trace.patches[0])).sort(), expectedKeys.sort());
          result.correctness.push({ round, arm: descriptor.name, n, id, wxmlRows: view.wxmlRows,
            model: true, view: true, wxml: true, branches: true, callback: true, replay: true });
          if (round >= 0) result.measurements.push({ round, arm: descriptor.name, n, id, ...trace, ...view });
          if (round === 0 && n === 100 && id === 'visible-one') {
            const file = `${descriptor.name}.png`;
            await bounded(mini.screenshot({ path: path.join(run.results, file) }), 'Column cost screenshot');
            result.screenshots.push({ file, ...await hashFiles(run.results, [file]) });
          }
          await save(false);
        };
        await accept('install', await call(mini, 'windowMeasure', state.rows, true));
        for (const step of costSteps) {
          applyWindowOperation(state, step.operation);
          await accept(step.id, await call(mini, 'windowMeasure', step.operation));
        }
      }
    }
  }
  assert.equal(result.measurements.length, rounds * sizes.length * columnCostArms.length * 7);
  assert.equal(result.correctness.length, (rounds + 1) * sizes.length * columnCostArms.length * 7);
  assert.equal(result.exceptions.length, 0);
  // Comparable controls must really submit the same patches, not only similar byte counts.
  for (const n of sizes) for (let round = 0; round < rounds; round++) {
    for (const id of ['install', ...costSteps.map(step => step.id)]) {
      const samples = result.measurements.filter(m => m.round === round && m.n === n && m.id === id);
      for (const split of [false, true]) {
        const matching = samples.filter(m => columnCostArms.find(a => a.name === m.arm).split === split);
        for (const sample of matching) assert.deepEqual(JSON.parse(sample.patches[0]),
          JSON.parse(matching[0].patches[0]), 'Native/framework/plain patches identical');
      }
      if (!['install', 'visible-one', 'hidden-one'].includes(id)) {
        for (const sample of samples) assert.deepEqual(JSON.parse(sample.patches[0]),
          JSON.parse(samples[0].patches[0]), 'All range metadata patches identical');
      }
    }
  }
  const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
  result.summary = sizes.flatMap(n => ['install', ...costSteps.map(step => step.id)].map(id => ({
    n, id, arms: Object.fromEntries(columnCostArms.map(arm => {
      const samples = result.measurements.filter(m => m.arm === arm.name && m.n === n && m.id === id);
      const time = values => ({ median: median(values), min: Math.min(...values), max: Math.max(...values) });
      assert.equal(samples.length, rounds);
      for (const key of ['bytes', 'calls', 'wxmlRows']) assert.equal(new Set(samples.map(m => m[key])).size, 1);
      return [arm.name, { samples: rounds, callbackMs: time(samples.map(m => m.callbackMs)),
        barrierMs: time(samples.map(m => m.barrierMs)),
        submitDelayMs: time(samples.map(m => m.submissions[0].submitDelayMs)),
        returnMs: time(samples.map(m => m.submissions[0].returnMs)),
        nativeMs: time(samples.map(m => m.submissions[0].nativeMs)),
        bytes: samples[0].bytes, calls: samples[0].calls, wxmlRows: samples[0].wxmlRows }];
    })),
  })));
  await verifyHashes(root, evidence.buildInputs);
  await verifyHashes(root, evidence.bundleHashes);
  await verifyHashes(evidence.project, evidence.projectHashes);
  const table = result.summary.map(s => `| ${s.n}/${s.id} | ${columnCostArms.map(arm => {
    const cell = s.arms[arm.name];
    return `${cell.callbackMs.median} (${cell.callbackMs.min}-${cell.callbackMs.max}) / ` +
      `${cell.submitDelayMs.median} / ${cell.returnMs.median} / ${cell.nativeMs.median} / ${cell.bytes}`;
  }).join(' | ')} |`);
  await writeFile(path.join(run.results, 'README.md'), `# 列模板成本的原生对照

运行 ${run.id}；微信开发者工具模拟器，100/1000/5000 行，六组 × 七步 × 三个正式样本 = ${result.measurements.length} 个正式步骤，加一轮预热共 ${result.correctness.length} 次行为核对。无剔除，SDK exception ${result.exceptions.length}。输入、在线工程与归档产物前后哈希匹配，六张截图保留。

framework/native 同布局使用完全相同的 WXML 与 JSON 补丁；native 直接调用 setData，不经过 Solid/bridge/列原型。plain 组只去掉 HIGH/LOW 条件节点，其余表达式不变。hide/hidden-one/hidden-range 保留全量视图数组但撤下全部行节点，show 恢复全部节点。逐样本独立核对完整模型、page.data、范围、真实 WXML 每行 dataset/32px 高度与条件节点、单请求 callback 栅栏、精确补丁 key 与实际 JSON 补丁重放。成对补丁逐值相同，全组范围补丁逐值相同。

每格 callback 中位数（min-max）ms / 提交前延迟中位数 ms / setData 同步返回中位数 ms / setData 到 callback 中位数 ms / UTF-8 B。安装指已加载页面中的重置，不是冷启动；归一化、选择器、截图、开窗在计时外。

| 行数/步骤 | ${columnCostArms.map(a => a.name).join(' | ')} |
| --- | ${columnCostArms.map(() => '---:').join(' | ')} |
${table.join('\n')}

这是分层排障证据，不是设备性能排名。原生分段含共享 JSON 见证 wrapper；没有分别插桩微信内部 WXML diff 与跨线程传输，也不推导真机、自动阈值或公开 API。

复跑：WECHAT_COLUMN_COST_PORT=<空闲端口> npm run benchmark:columns:cost；新运行另建封签工程，失败运行保留。
`, { flag: 'wx' });
  result.state = 'passed'; await save(true); completeRun(run);
  await rm(path.join(run.results, 'progress.json'), { force: true });
  console.log(`Saved ${path.relative(root, run.results)}`);
} catch (error) {
  result.state = 'failed'; result.error = error.stack ?? String(error);
  await save(true); failRun(run, error); console.error(result.error); process.exitCode = 1;
} finally { mini?.disconnect(); }
if (process.exitCode) process.exit(process.exitCode);
