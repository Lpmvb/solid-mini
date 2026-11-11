import assert from 'node:assert/strict';
import { createInterface } from 'node:readline';
import { rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildColumnProject } from './build-wechat-columns.mjs';
import { bounded, call, navigate } from './wechat-appservice.mjs';
import { launchOrConnectWeChat } from './shared/wechat-launch.mjs';
import { columnArms, columnOperation, applyColumnOperation, checkPatchShape } from './shared/column-cases.mjs';
import { applyColumnPatch, canonicalColumnView } from './shared/column-view.mjs';
import { uiFixture, columnUiCases, columnClickCases, initialColumnUiView,
  checkColumnUi, checkColumnClick } from './shared/column-ui.mjs';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';
import { prepareWeChatProject, verifyWeChatBuild } from './shared/wechat-evidence.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
assert(process.argv.slice(2).every(arg => arg === '--conditions-only'), 'Unknown column UI option');
const conditionsOnly = process.argv.includes('--conditions-only');
const run = runPaths(root, 'wechat-column-ui');
await reserveRun(run);
const result = { runId: run.id, generatedAt: new Date().toISOString(), state: 'running',
  scope: conditionsOnly ? 'conditions-only' : 'conditions-and-real-clicks',
  outstanding: conditionsOnly ? ['Actual simulator mouse clicks after move/remove/append'] : [],
  layer: conditionsOnly ? 'WeChat DevTools actual WXML conditions; no mouse input or physical device'
    : 'WeChat DevTools actual WXML conditions and simulator mouse taps; no physical device',
  methodology: { conditions: '100/1000 rows x hot/metadata (single row and whole column), append, remove, move, clear',
    thresholds: 'amount >= 20 renders .columns-high, otherwise .columns-low; fixture alternates 19/20',
    clicks: 'Six-row fixture, actual simulator mouse clicks after move/remove/append, key from currentTarget.dataset.id',
    scope: 'Integration correctness only; no new performance ranking' },
  correctness: [], clicks: [], screenshots: [], exceptions: [] };
let mini, terminal;
const save = async final => writeFile(path.join(run.results, final ? 'results.json' : 'progress.json'),
  JSON.stringify(result, null, 2) + '\n', final ? { flag: 'wx' } : {});
const counts = rows => ({ high: rows.filter(row => row.amount >= 20).length, low: rows.filter(row => row.amount < 20).length });

try {
  assert(conditionsOnly || process.stdin.isTTY, 'Run in an interactive terminal for actual mouse click acknowledgements');
  const evidence = await prepareWeChatProject(root, run, project => buildColumnProject(project, { ui: true }));
  Object.assign(result, { projectEvidence: evidence, hashes: evidence.buildInputs, bundleHashes: evidence.bundleHashes });
  console.log(`Project: ${evidence.project}\nRun: ${run.id}`);
  const launched = await launchOrConnectWeChat({ project: evidence.project,
    port: Number(process.env.WECHAT_COLUMN_UI_PORT ?? 9495), dependencies: { buildId: evidence.buildId } });
  mini = launched.mini;
  result.launch = { method: launched.method, port: launched.port, sdkLaunchError: launched.sdkLaunchError ?? null };
  await verifyWeChatBuild(mini, evidence.buildId, bounded);
  mini.on('exception', event => result.exceptions.push(event));
  result.environment = await bounded(mini.evaluate(() => wx.getSystemInfoSync()), 'System info');
  if (!conditionsOnly) terminal = createInterface({ input: process.stdin, output: process.stdout });
  for (const arm of columnArms) {
    await navigate(mini, `/pages/${arm.name}/index`);
    for (const n of [100, 1000]) for (const scenario of columnUiCases(n)) {
      const initial = uiFixture(n);
      const id = `n${n}-${scenario.type}-${scenario.count ?? ''}`;
      const operation = columnOperation({ ...scenario, n });
      if (scenario.type === 'append') {
        operation.rows = uiFixture(10).map(row => ({ ...row, id: row.id + n }));
      }
      await call(mini, 'columnReset', initial);
      checkColumnUi(await call(mini, 'columnUiSnapshot'), initial);
      const trace = await call(mini, 'columnStep', operation);
      const expected = applyColumnOperation(structuredClone(initial), operation);
      const after = await call(mini, 'columnUiSnapshot');
      checkColumnUi(after, expected);
      assert.equal(after.events.length, 0, 'No tap during the programmatic matrix');
      checkPatchShape(arm, { ...scenario, id }, trace.patches);
      assert.equal(trace.pending, 0);
      assert.equal(trace.peak, 1);
      assert.equal(trace.bytes, trace.patches.reduce((sum, json) => sum + Buffer.byteLength(json), 0));
      const replay = initialColumnUiView(initial, arm.split);
      for (const json of trace.patches) applyColumnPatch(replay, JSON.parse(json));
      assert.deepEqual(canonicalColumnView(replay, arm.split), expected, 'Independent patch replay');
      result.correctness.push({ arm: arm.name, id, rows: n, type: scenario.type, count: scenario.count ?? null,
        model: true, wxml: true, layout: true, branches: counts(expected), callback: true, replay: true,
        patchShape: true, trace });
      if (conditionsOnly && n === 100 && scenario.type === 'hot' && scenario.count === 1) {
        const file = `${arm.name}-conditions.png`;
        await bounded(mini.screenshot({ path: path.join(run.results, file) }), 'Condition screenshot');
        result.screenshots.push({ file, ...await hashFiles(run.results, [file]) });
      }
      console.log(`Conditions passed ${arm.name}/${id}`);
      await save(false);
    }
    for (const type of conditionsOnly ? [] : columnClickCases) {
      const initial = uiFixture(4);
      const operation = columnOperation({ n: 4, type });
      if (type === 'append') operation.rows = uiFixture(2).map(row => ({ ...row, id: row.id + 4 }));
      await call(mini, 'columnReset', initial);
      await call(mini, 'columnStep', operation);
      const expected = applyColumnOperation(structuredClone(initial), operation);
      await call(mini, 'columnUiArm');
      const before = await call(mini, 'columnUiSnapshot');
      checkColumnUi(before, expected);
      const index = type === 'append' ? 4 : 0;
      const key = expected[index].id;
      const file = `${arm.name}-${type}-before.png`;
      await bounded(mini.screenshot({ path: path.join(run.results, file) }), 'Pre-click screenshot');
      result.screenshots.push({ file, ...await hashFiles(run.results, [file]) });
      result.pendingClick = { arm: arm.name, type, key, index, rect: before.rects[index], file,
        rows: expected.length, amounts: expected.map(row => row.amount) };
      await save(false);
      console.log(`REAL_CLICK ${JSON.stringify(result.pendingClick)}`);
      const answer = await bounded(
        new Promise(resolve => terminal.question('Actually click that row on the simulator, then type its key: ', resolve)),
        'Actual mouse click acknowledgement', 900000);
      assert.equal(answer.trim(), String(key), 'Acknowledge the displayed target key');
      const after = await call(mini, 'columnUiSnapshot');
      const verified = checkColumnClick(arm, before, after, key);
      const afterFile = `${arm.name}-${type}-after.png`;
      await bounded(mini.screenshot({ path: path.join(run.results, afterFile) }), 'Post-click screenshot');
      result.screenshots.push({ file: afterFile, ...await hashFiles(run.results, [afterFile]) });
      result.clicks.push({ arm: arm.name, type, ...verified, index,
        input: 'Actual simulator mouse click through cua_repl',
        event: after.events[0], trace: after.trace, patchShape: Object.keys(JSON.parse(after.trace.patches[0])),
        before, after });
      delete result.pendingClick;
      console.log(`CLICK_VERIFIED ${arm.name}/${type} key=${key} ${verified.amountBefore} -> ${verified.amountAfter}`);
      await save(false);
    }
  }
  assert.equal(result.correctness.length, columnArms.length * 2 * columnUiCases(100).length);
  assert.equal(result.clicks.length, conditionsOnly ? 0 : columnArms.length * columnClickCases.length);
  assert.equal(result.exceptions.length, 0);
  await verifyHashes(root, result.hashes);
  await verifyHashes(root, result.bundleHashes);
  await verifyHashes(result.projectEvidence.project, result.projectEvidence.projectHashes);
  for (const entry of result.screenshots) await verifyHashes(run.results, { [entry.file]: entry[entry.file] });
  const rows = type => result.correctness.filter(item => item.type === type);
  const crossing = result.clicks.map(click =>
    `${click.arm} ${click.type} key ${click.key}（${click.amountBefore}→${click.amountAfter}）`).join('、');
  const clickReport = conditionsOnly
    ? '本次 --conditions-only 没有进行真实鼠标输入，clicks 为 0。移动、删除、追加后的真实点击仍未验收；VM 事件夹具通过不能代替该门槛。本次完成状态仅覆盖条件矩阵。'
    : `真实点击：每组在移动、删除、追加后各进行一次实际模拟器鼠标点击（共 ${result.clicks.length} 次），页面只读取 \`event.currentTarget.dataset.id\` 作为 key。断言事件恰好一次、取自点击行的 dataset 与点击前该行数据一致、只有该 key 的行改变、条件分支随之切换、callback 完成、补丁使用该 key 的当前位置并能独立重放。结果：${crossing}。`;
  await writeFile(path.join(run.results, 'README.md'), `# 列模板${conditionsOnly ? '条件矩阵验收' : '条件与真实点击验收'}

运行 ${run.id}。仅微信开发者工具模拟器。范围：${result.scope}。这是集成正确性验收，不是新的性能排名，也不能推导真机结论。

四组（公开逐行、列 sparse、列 columns、列 whole）各在 100 / 1000 行上覆盖金额单行与整列更新、元数据单行与整列更新、追加、删除、移动、清空，共 ${result.correctness.length} 次核对：每次检查业务模型、每一行的真实 WXML dataset 与布局、\`amount >= 20\` 的 HIGH/LOW 条件节点（数量、dataset 与尺寸）、callback 次数与在途峰值、补丁 key 形状，并把实际 JSON 补丁独立重放到独立初始视图。阈值夹具交替 19/20，金额更新后 LOW 必须转 HIGH；元数据更新不得改变分支数量；清空后两种节点都为空。

| 类型 | 场景数 | 覆盖 |
| --- | ---: | --- |
| 金额单行 | ${rows('hot').filter(item => item.count === 1).length} | 分支翻转与稀疏路径 |
| 金额整列 | ${rows('hot').filter(item => item.count !== 1).length} | 整列补丁下的分支翻转 |
| 元数据单行 | ${rows('metadata').filter(item => item.count === 1).length} | 元数据不触发分支变化 |
| 元数据整列 | ${rows('metadata').filter(item => item.count !== 1).length} | 元数据整列与分支共存 |
| 追加 / 删除 / 移动 / 清空 | ${['append', 'remove', 'move', 'clear'].map(type => rows(type).length).join(' / ')} | 结构变化整表回退后的分支与顺序 |

${clickReport}

原始补丁、条件断言摘要、点击 before/after 模型与事件（仅实际点击模式）及截图哈希见 results.json；共 ${result.screenshots.length} 张截图在本目录。SDK exception ${result.exceptions.length}，输入与封签产物在收尾时重新核对哈希。

边界：设备触控、真机渲染、设备内存、5000 行与完整设备冷启动都不在本次范围内；实际点击模式的键盘确认只表示观察者认为点击目标正确，断言仍以事件与补丁为准。模板、驱动与结果留在 benchmarks，未新增公开 API。复跑：\`WECHAT_COLUMN_UI_PORT=<空闲端口> node benchmarks/run-wechat-column-ui.mjs${conditionsOnly ? ' --conditions-only' : ''}\`。完整点击模式需交互终端，在 REAL_CLICK 提示后实际点击目标行；RTK 重定向丢失 TTY 时用 \`rtk proxy node benchmarks/run-wechat-column-ui.mjs\`。
`, { flag: 'wx' });
  result.state = 'passed'; await save(true); completeRun(run);
  await rm(path.join(run.results, 'progress.json'), { force: true });
  console.log(`Saved ${run.results}`);
} catch (error) {
  result.state = 'failed'; result.error = error.stack ?? String(error);
  await save(true); failRun(run, error); console.error(result.error); process.exitCode = 1;
} finally { terminal?.close(); mini?.disconnect(); }
