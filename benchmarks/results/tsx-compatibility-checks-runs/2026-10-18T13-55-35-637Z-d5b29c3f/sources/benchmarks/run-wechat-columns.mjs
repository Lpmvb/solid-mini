import assert from 'node:assert/strict';
import { rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildColumnProject } from './build-wechat-columns.mjs';
import { bounded, call, navigate } from './wechat-appservice.mjs';
import { launchOrConnectWeChat } from './shared/wechat-launch.mjs';
import { columnArms, columnCases, columnFixture, columnOperation, applyColumnOperation, checkPatchShape } from './shared/column-cases.mjs';
import { applyColumnPatch, canonicalColumnView } from './shared/column-view.mjs';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';
import { prepareWeChatProject, verifyWeChatBuild } from './shared/wechat-evidence.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const run = runPaths(root, 'wechat-columns');
await reserveRun(run);
const projectEvidence = await prepareWeChatProject(root, run, buildColumnProject);
console.log(`WeChat project: ${projectEvidence.project}\nRun: ${path.relative(root, run.results)}`);
const result = { runId: run.id, generatedAt: new Date().toISOString(), state: 'running',
  layer: 'WeChat DevTools simulator, actual WXML and setData callbacks; no physical device',
  methodology: { view: 'Public arm keeps seven fields in one row object; split arms render the same six metadata fields plus the amount column by row index. No child components or windowing.',
    samples: 'One warmup and three measured rounds, arm order rotates; no outlier removal',
    sizes: '100 and 1000 rows; 5000 rendered rows are outside this simulator budget',
    completion: 'Mutation to last page native callback; two quiet timer/nextTick turns reported separately',
    validation: 'Every model and WXML row checked before and after each operation, including width and height; each actual JSON patch independently replayed onto an independent initial view',
    installation: 'Fixture reset, callback and WXML mount on an already loaded page; not full application cold start',
    strategy: 'Forced sparse/columns/whole per arm; structures always resend the whole view. No calibrated threshold.',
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
    for (const field of Object.keys(expected[i])) {
      assert.deepEqual(snapshot.rows[i].dataset[field], expected[i][field], `Row ${i}/${field}`);
    }
  }
}

// Split arms need an independent initial view that never came from the model.
const initialView = (rows, split) => split
  ? { listData: rows.map(({ amount, ...meta }) => structuredClone(meta)), listDataAmount: rows.map(row => row.amount) }
  : { listData: structuredClone(rows) };

try {
  const launched = await launchOrConnectWeChat({ project: projectEvidence.project,
    port: Number(process.env.WECHAT_COLUMNS_PORT ?? 9444), dependencies: { buildId: projectEvidence.buildId } });
  mini = launched.mini;
  result.launch = { method: launched.method, port: launched.port, sdkLaunchError: launched.sdkLaunchError ?? null };
  await verifyWeChatBuild(mini, projectEvidence.buildId, bounded);
  mini.on('exception', event => result.exceptions.push(event));
  result.environment = await bounded(mini.evaluate(() => wx.getSystemInfoSync()), 'System info');
  for (let round = -1; round < 3; round++) {
    const offset = (round + 1) % columnArms.length;
    for (const arm of [...columnArms.slice(offset), ...columnArms.slice(0, offset)]) {
      await navigate(mini, `/pages/${arm.name}/index`);
      for (const scenario of columnCases) {
        console.log(`Columns ${round}/${arm.name}/${scenario.id}`);
        const initial = columnFixture(scenario.n);
        const setup = await call(mini, 'columnReset', initial);
        check(await call(mini, 'columnSnapshot'), initial);
        const operation = columnOperation(scenario);
        const measurement = await call(mini, 'columnStep', operation);
        const expected = applyColumnOperation(structuredClone(initial), operation);
        check(await call(mini, 'columnSnapshot'), expected);
        const replay = initialView(initial, arm.split);
        for (const json of measurement.patches) applyColumnPatch(replay, JSON.parse(json));
        assert.deepEqual(canonicalColumnView(replay, arm.split), expected, 'Independent patch replay');
        assert.equal(measurement.calls, 1);
        assert.equal(measurement.pending, 0);
        assert.equal(measurement.peak, 1);
        assert.equal(measurement.bytes, measurement.patches.reduce((sum, json) => sum + Buffer.byteLength(json), 0));
        checkPatchShape(arm, scenario, measurement.patches);
        result.correctness.push({ round, arm: arm.name, id: scenario.id, rows: scenario.n,
          model: true, wxml: true, layout: true, callback: true, replay: true, patchShape: true });
        if (round >= 0) result.measurements.push({ round, arm: arm.name, ...scenario, setup, ...measurement });
        if (round === 0 && scenario.n === 100 && scenario.type === 'hot' && scenario.count === 100) {
          const name = `${arm.name}.png`;
          await bounded(mini.screenshot({ path: path.join(run.results, name) }), 'Columns screenshot');
          result.screenshots.push({ file: name, ...await hashFiles(run.results, [name]) });
        }
        await save(false);
      }
    }
  }
  assert.equal(result.measurements.length, columnArms.length * columnCases.length * 3);
  assert.equal(result.exceptions.length, 0);
  const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
  result.summary = columnCases.map(scenario => ({ ...scenario,
    arms: Object.fromEntries(columnArms.map(arm => {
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
  const table = result.summary.map(row => `| ${row.id} | ${columnArms.map(a => cell(row.arms[a.name])).join(' | ')} |`);
  const find = id => result.summary.find(row => row.id === id);
  const dense = ['n1000-hot-1', 'n1000-hot-1000'].map(find);
  const installation = [100, 1000].map(n => {
    const row = find(`n${n}-hot-${n}`);
    return `${n} 行已加载页面内重置安装到 callback 中位数：${columnArms.map(a => `${a.name} ${row.arms[a.name].installationAndCallbackMs.toFixed(1)} ms`).join('、')}`;
  }).join('；');
  const report = `# 微信模拟器上的列投影验证

运行 ${run.id}。仅微信开发者工具模拟器。公开组保持七字段行对象，列组把六个元数据字段留在行对象里、金额列按行索引读取（\`listDataAmount[rowIndex]\`）；同一 class 与摘要 id、无子组件与窗口化。每格 3 样本、预热 1 次，轮转组顺序，无剔除。${result.correctness.length} 次初始/最终业务模型、全部真实 WXML 行与布局、原生 callback 和补丁 key 形状校验，每次实际 JSON 补丁独立重放到独立初始视图；源码与封签产物前后哈希相同。四张截图位于本目录。

以下为 mutation 到页面级原生 callback 的中位数（min-max）ms / 补丁 B；reset、查询与截图不在更新时间内。策略按组强制固定，没有拟合自动阈值。

| 场景 | 公开逐行（行对象） | 列 sparse | 列 columns | 列 whole |
| --- | ---: | ---: | ---: | ---: |
${table.join('\n')}

结论直接从下方 summary 现算：1000 行改单项，公开逐行 ${cell(dense[0].arms['public-loop'])}，列 sparse ${cell(dense[0].arms['column-sparse'])}。1000 行改全部金额，公开逐行 ${cell(dense[1].arms['public-loop'])}，列 columns ${cell(dense[1].arms['column-columns'])}。结构变化（追加/删除/移动/清空）在列组一律重发完整视图，没有整列的更新优势，且列组要同时发元数据行与金额列。${installation}。

列组改变视图数据契约：WXML 必须按行索引读取独立金额数组，模板不再是纯行对象绑定；本次已验证该模板在真实渲染中的节点、布局与 callback，模板未包含条件分支或点击绑定，两者仍须专项验收。相同的 \`listDataAmount[rowIndex]\` 写法是公开 API 采用前必须固定的约定。这里只有模拟器样本，不代表真机、设备内存或完整应用冷启动；1000 行渲染预算之外的表长未测。复跑：node benchmarks/run-wechat-columns.mjs。重连必须同时给 WECHAT_CONNECT=1 WECHAT_SKIP_BUILD=1 WECHAT_PROJECT_PATH=<本次封签工程>，端口默认为 9444。
`;
  await writeFile(path.join(run.results, 'README.md'), report, { flag: 'wx' });
  result.state = 'passed'; await save(true); completeRun(run);
  await rm(path.join(run.results, 'progress.json'), { force: true });
  console.log(`Saved ${path.relative(root, run.results)}`);
} catch (error) {
  result.state = 'failed'; result.error = error.stack ?? String(error);
  await save(true); failRun(run, error); console.error(result.error); process.exitCode = 1;
} finally { mini?.disconnect(); }
