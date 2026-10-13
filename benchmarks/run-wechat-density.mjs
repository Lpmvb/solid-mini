import assert from 'node:assert/strict';
import { readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDensityProject } from './build-wechat-density.mjs';
import { bounded, call, navigate } from './wechat-appservice.mjs';
import { launchOrConnectWeChat } from './shared/wechat-launch.mjs';
import { densityArms, densityCases, densityFixture, applyDensityPatch } from './shared/density-cases.mjs';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';
import { prepareWeChatProject, verifyWeChatBuild } from './shared/wechat-evidence.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const run = runPaths(root, 'wechat-density');
await reserveRun(run);
const projectEvidence = await prepareWeChatProject(root, run, buildDensityProject);
console.log(`WeChat project: ${projectEvidence.project}\nRun: ${path.relative(root, run.results)}`);
const result = { runId: run.id, generatedAt: new Date().toISOString(), state: 'running',
  layer: 'WeChat DevTools simulator, actual WXML and setData callbacks; no physical device',
  methodology: { view: 'Identical flat seven-field WXML on every arm, no child components or windowing',
    samples: 'One warmup and three measured rounds, arm order rotates; no outlier removal',
    fieldSizes: 'city has 0 or 128 additional CJK characters (384 UTF-8 bytes per row)',
    completion: 'Mutation to last page native callback; two quiet timer/nextTick turns reported separately',
    validation: 'Every model and WXML row checked before and after update; each actual JSON patch independently replayed',
    installation: 'Fixture reset, callback, and WXML mount on an already loaded page; not full application cold start',
    strategy: 'Forced sparse/whole. No global density threshold calibrated from these samples',
    launcher: 'SDK launch, falling back to CLI automation plus websocket when the installed SDK cannot compare the DevTools version' },
  projectEvidence, hashes: projectEvidence.buildInputs, bundleHashes: projectEvidence.bundleHashes,
  measurements: [], correctness: [], screenshots: [], exceptions: [] };
let mini;
const save = async final => writeFile(path.join(run.results, final ? 'results.json' : 'progress.json'),
  JSON.stringify(result, null, 2) + '\n', final ? { flag: 'wx' } : {});
function check(snapshot, expected) {
  assert.deepEqual(snapshot.model, expected);
  assert.equal(snapshot.pending, 0);
  assert.equal(snapshot.summary?.dataset.count, expected.length);
  assert.equal(snapshot.rows.length, expected.length);
  for (let i = 0; i < expected.length; i++) {
    assert(snapshot.rows[i].width > 0 && snapshot.rows[i].height > 0, `Row ${i} layout`);
    for (const field of Object.keys(expected[i])) assert.deepEqual(snapshot.rows[i].dataset[field], expected[i][field], `Row ${i}/${field}`);
  }
}
try {
  const launched = await launchOrConnectWeChat({ project: projectEvidence.project,
    port: Number(process.env.WECHAT_DENSITY_PORT ?? 9443), dependencies: { buildId: projectEvidence.buildId } });
  mini = launched.mini;
  result.launch = { method: launched.method, port: launched.port, sdkLaunchError: launched.sdkLaunchError ?? null };
  await verifyWeChatBuild(mini, projectEvidence.buildId, bounded);
  mini.on('exception', event => result.exceptions.push(event));
  result.environment = await bounded(mini.evaluate(() => wx.getSystemInfoSync()), 'System info');
  for (let round = -1; round < 3; round++) {
    const offset = (round + 1) % densityArms.length;
    for (const arm of [...densityArms.slice(offset), ...densityArms.slice(0, offset)]) {
      await navigate(mini, `/pages/${arm.name}/index`);
      for (const scenario of densityCases) {
        console.log(`Density ${round}/${arm.name}/${scenario.id}`);
        const initial = densityFixture(scenario);
        const setup = await call(mini, 'densityReset', initial);
        check(await call(mini, 'densitySnapshot'), initial);
        const measurement = await call(mini, 'densityStep', scenario.count);
        const expected = structuredClone(initial);
        for (let i = 0; i < scenario.count; i++) expected[i].amount++;
        check(await call(mini, 'densitySnapshot'), expected);
        let replay = structuredClone(initial);
        for (const json of measurement.patches) replay = applyDensityPatch(replay, JSON.parse(json));
        assert.deepEqual(replay, expected, 'Independent patch replay');
        assert.equal(measurement.calls, 1);
        assert.equal(measurement.pending, 0);
        assert.equal(measurement.peak, 1);
        assert.equal(measurement.bytes, measurement.patches.reduce((sum, json) => sum + Buffer.byteLength(json), 0));
        const keys = Object.keys(JSON.parse(measurement.patches[0]));
        if (arm.name.endsWith('whole')) assert.deepEqual(keys, ['listData']);
        else assert.deepEqual(keys, Array.from({ length: scenario.count }, (_, i) => `listData[${i}].amount`));
        result.correctness.push({ round, arm: arm.name, id: scenario.id, rows: scenario.n,
          model: true, wxml: true, callback: true, replay: true });
        if (round >= 0) result.measurements.push({ round, arm: arm.name, ...scenario, setup, ...measurement });
        if (round === 0 && scenario.n === 100 && scenario.count === 100) {
          const name = `${arm.name}-pad${scenario.padding}.png`;
          await bounded(mini.screenshot({ path: path.join(run.results, name) }), 'Density screenshot');
          result.screenshots.push({ file: name, ...await hashFiles(run.results, [name]) });
        }
        await save(false);
      }
    }
  }
  assert.equal(result.measurements.length, densityArms.length * densityCases.length * 3);
  assert.equal(result.exceptions.length, 0);
  const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
  result.summary = densityCases.map(scenario => ({ ...scenario,
    arms: Object.fromEntries(densityArms.map(arm => {
      const samples = result.measurements.filter(m => m.arm === arm.name && m.id === scenario.id);
      assert.equal(new Set(samples.map(m => m.bytes)).size, 1);
      return [arm.name, { medianMs: median(samples.map(m => m.callbackMs)),
        minMs: Math.min(...samples.map(m => m.callbackMs)), maxMs: Math.max(...samples.map(m => m.callbackMs)),
        bytes: samples[0].bytes, installationMs: median(samples.map(m => m.setup.installationMs)),
        installationAndCallbackMs: median(samples.map(m => m.setup.installationAndCallbackMs)) }];
    })) }));
  await verifyHashes(root, projectEvidence.buildInputs);
  await verifyHashes(root, projectEvidence.bundleHashes);
  await verifyHashes(projectEvidence.project, projectEvidence.projectHashes);
  const cell = value => `${value.medianMs.toFixed(1)} (${value.minMs.toFixed(1)}-${value.maxMs.toFixed(1)}) / ${value.bytes}`;
  const table = result.summary.map(row => `| ${row.n}/${row.count}/${row.padding} | ${densityArms.map(a => cell(row.arms[a.name])).join(' | ')} |`);
  const find = (n, count, padding) => result.summary.find(row => row.n === n && row.count === count && row.padding === padding);
  const dense = [0, 128].map(padding => ({ padding, row: find(1000, 1000, padding) }));
  const denseText = dense.map(({ padding, row }) =>
    `city 追加 ${padding} 个汉字时，1000 行改全部：公开逐行 ${cell(row.arms['public-loop'])}、公开整表 ${cell(row.arms['public-whole'])}、原型 sparse ${cell(row.arms['batch-sparse'])}、原型 whole ${cell(row.arms['batch-whole'])}`).join('；');
  const sparseAlways = result.summary.every(row =>
    row.arms['batch-sparse'].medianMs <= row.arms['batch-whole'].medianMs);
  const single = find(1000, 1, 0);
  const launchNote = result.launch.method === 'cli-auto-connect'
    ? `SDK launch 报 ${JSON.stringify(result.launch.sdkLaunchError)}，本次改用 CLI auto + automator.connect；启动方式与方法错误都记录在 launch 字段。`
    : '本次由 SDK launch 直接打开。';
  const report = `# 微信密度与字段大小验证

运行 ${run.id}。仅微信开发者工具模拟器。相同七字段平铺 WXML，无子组件或窗口化，不直接继承旧 coupon 组件结果。每格 3 样本、预热 1 次，轮转组顺序，无剔除。${result.correctness.length} 次初始/最终模型、全部 WXML 行和原生 callback 验证，每次实际 JSON 补丁独立重放；源码与封签产物前后哈希相同。八张截图位于本目录。

city 额外追加 0/128 个汉字，即每行增加 0/384 UTF-8 B。以下为 mutation 到原生 callback 中位数（min-max）ms / 补丁 B；reset、查询与截图不在更新时间内。原型策略强制固定，没有拟合自动阈值。

| 表长/变化行/追加字符 | 公开逐行 | 公开整表 | 原型 sparse | 原型 whole |
| --- | ---: | ---: | ---: | ---: |
${table.join('\n')}

结论直接从下面的 summary 现算：${denseText}。${sparseAlways
  ? '本次全部 16 个场景中，原型 sparse 的中位数都不高于原型 whole。'
  : '本次有场景出现原型 whole 中位数低于 sparse，不能按固定策略处理。'}1000 行改单项时，公开逐行 ${cell(single.arms['public-loop'])}，公开整表 ${cell(single.arms['public-whole'])}；字节差距随字段大小放大。

首次安装的同步入口和安装至 callback 时间单独保存在 results.json 的 setup/summary。这是已打开页面上的夹具安装与 WXML 挂载，不是整个应用冷启动。页面导航、reset、查询与截图都在更新计时外。每个样本都只有 1 次页面提交，最多 1 个在途，最终无待回调。${launchNote}

场景与字段大小改变后须重新判断策略；3 个模拟器样本不能支撑普遍阈值或真机结论。原型没有公开行 store/accessor 的完整能力，公开化、列投影与生命周期内存另项验收。复跑：node benchmarks/run-wechat-density.mjs。重连必须同时给 WECHAT_CONNECT=1 WECHAT_SKIP_BUILD=1 WECHAT_PROJECT_PATH=<本次封签工程>，端口默认为 9443。
`;
  await writeFile(path.join(run.results, 'README.md'), report, { flag: 'wx' });
  result.state = 'passed'; await save(true); completeRun(run);
  // The mid-run snapshot only differs from results.json by its state and the
  // missing summary; a finished run keeps one report so archives stay single.
  await rm(path.join(run.results, 'progress.json'), { force: true });
  console.log(`Saved ${path.relative(root, run.results)}`);
} catch (error) {
  result.state = 'failed'; result.error = error.stack ?? String(error);
  await save(true); failRun(run, error); console.error(result.error); process.exitCode = 1;
} finally { mini?.disconnect(); }
// A failed SDK handshake can leave an inaccessible websocket open.
process.exit(process.exitCode ?? 0);
