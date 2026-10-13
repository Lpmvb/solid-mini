import assert from 'node:assert/strict';
import { rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { buildColumnLayoutProject } from './build-wechat-column-layout.mjs';
import { bounded, call, navigate } from './wechat-appservice.mjs';
import { launchOrConnectWeChat } from './shared/wechat-launch.mjs';
import { columnLayoutArms, layoutFixture, layoutSteps, layoutStructureSteps,
  checkLayoutSample, checkLayoutControls } from './shared/wechat-column-layout.mjs';
import { applyWindowOperation } from './shared/wechat-window.mjs';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';
import { prepareWeChatProject, verifyWeChatBuild } from './shared/wechat-evidence.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const run = runPaths(root, 'wechat-column-layout');
await reserveRun(run);
const sizes = [100, 1000, 5000], rounds = 3;
const result = { runId: run.id, generatedAt: new Date().toISOString(), state: 'running',
  methodology: {
    layer: 'WeChat DevTools simulator; actual WXML and native setData callbacks; no physical input',
    sizes, rounds, warmups: 1, arms: columnLayoutArms,
    controls: 'All arms call native setData through the same timing/JSON witness wrapper. Each data-shape group submits byte-identical JSON patches. flat-index changes only hot-field expressions; template arms pass meta and scalar amount into a named WXML template. Object-column pair changes which array is iterated, retaining keyed rows and the same page data.',
    validation: 'Full independent model, page view, range metadata, every WXML row dataset/height, HIGH/LOW branches, exact patch keys, independent JSON replay, callback fence and timing segments. Only native __webviewId__ is excluded from managed-view replay/bytes; full host JSON bytes are recorded separately, with no cross-sample equality requirement. Structural cases run once per arm at 100 rows, outside performance summaries.',
    timing: 'Explicit Date.now clock, millisecond resolution, no clamping: observed SDK performance clock regressed in adjacent calls. Action-to-callback, two-quiet-turn barrier, action-to-setData delay, synchronous setData return, setData-to-callback; shared JSON witness included. RPC normalization, selectors, screenshots and launch outside timing.',
    boundaries: 'Three simulator samples per cell; no outlier removal or device conclusion. Named templates are not custom components. WXML internals are not instrumented.',
  }, measurements: [], correctness: [], screenshots: [], exceptions: [] };
const save = final => writeFile(path.join(run.results, final ? 'results.json' : 'progress.json'),
  JSON.stringify(result, null, 2) + '\n', final ? { flag: 'wx' } : {});
let mini;
try {
  const evidence = await prepareWeChatProject(root, run, buildColumnLayoutProject);
  Object.assign(result, { projectEvidence: evidence, hashes: evidence.buildInputs, bundleHashes: evidence.bundleHashes });
  console.log(`Column layout run ${run.id}\nProject ${evidence.project}`);
  const launched = await launchOrConnectWeChat({
    project: evidence.project, port: Number(process.env.WECHAT_COLUMN_LAYOUT_PORT ?? 9510),
    timeout: 120000, probeTimeout: 15000,
  }, { buildId: evidence.buildId });
  mini = launched.mini;
  result.launch = { method: launched.method, port: launched.port, sdkLaunchError: launched.sdkLaunchError ?? null };
  await verifyWeChatBuild(mini, evidence.buildId, bounded);
  mini.on('exception', event => result.exceptions.push(event));
  result.environment = await bounded(mini.evaluate(() => wx.getSystemInfoSync()), 'Layout system info');
  for (let round = -1; round < rounds; round++) {
    const offset = (round + 1) % columnLayoutArms.length;
    for (const arm of [...columnLayoutArms.slice(offset), ...columnLayoutArms.slice(0, offset)]) {
      await navigate(mini, `/pages/${arm.name}/index`);
      for (const n of sizes) {
        console.log(`Column layout ${round}/${arm.name}/${n}`);
        const state = { rows: layoutFixture(n), start: 0, visible: true }, replay = {};
        const accept = async (id, trace, structural = false) => {
          result.pendingSample = { round, arm: arm.name, n, id, structural, trace };
          const snapshot = await call(mini, 'windowSnapshot');
          result.pendingSample.snapshot = snapshot;
          assert.equal(trace.clock, 'Date.now', 'All layouts use the explicit millisecond clock');
          const view = checkLayoutSample(snapshot, trace, arm, state, replay, id);
          result.correctness.push({ round, arm: arm.name, n, id, structural, wxmlRows: view.wxmlRows,
            model: true, view: true, wxml: true, branches: true, callback: true, replay: true, patchKeys: true });
          if (round >= 0 && !structural) result.measurements.push({ round, arm: arm.name, n, id, ...trace, ...view });
          if (round === 0 && n === 100 && id === 'visible-one') {
            const file = `${arm.name}.png`;
            await bounded(mini.screenshot({ path: path.join(run.results, file) }), 'Layout screenshot');
            result.screenshots.push({ file, ...await hashFiles(run.results, [file]) });
          }
          delete result.pendingSample;
        };
        await accept('install', await call(mini, 'windowMeasure', state.rows, true));
        for (const step of layoutSteps(n)) {
          applyWindowOperation(state, step.operation);
          await accept(step.id, await call(mini, 'windowMeasure', step.operation));
        }
        if (round === -1 && n === 100) for (const step of layoutStructureSteps(n)) {
          applyWindowOperation(state, step.operation);
          await accept(step.id, await call(mini, 'windowMeasure', step.operation), true);
        }
        await save(false);
      }
    }
  }
  const ids = ['install', ...layoutSteps(100).map(step => step.id)];
  assert.equal(result.measurements.length, rounds * sizes.length * columnLayoutArms.length * ids.length);
  assert.equal(result.correctness.length, (rounds + 1) * sizes.length * columnLayoutArms.length * ids.length
    + columnLayoutArms.length * layoutStructureSteps(100).length);
  assert.equal(result.exceptions.length, 0);
  for (const n of sizes) for (let round = 0; round < rounds; round++) for (const id of ids) {
    checkLayoutControls(result.measurements.filter(m => m.round === round && m.n === n && m.id === id));
  }
  const time = values => ({ median: [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)],
    min: Math.min(...values), max: Math.max(...values) });
  result.summary = sizes.flatMap(n => ids.map(id => ({ n, id,
    arms: Object.fromEntries(columnLayoutArms.map(arm => {
      const samples = result.measurements.filter(m => m.arm === arm.name && m.n === n && m.id === id);
      assert.equal(samples.length, rounds);
      for (const key of ['bytes', 'calls', 'wxmlRows', 'retainedViewBytes']) {
        assert.equal(new Set(samples.map(m => m[key])).size, 1, `${key} stable across samples`);
      }
      return [arm.name, { samples: rounds, callbackMs: time(samples.map(m => m.callbackMs)),
        barrierMs: time(samples.map(m => m.barrierMs)),
        submitDelayMs: time(samples.map(m => m.submissions[0].submitDelayMs)),
        returnMs: time(samples.map(m => m.submissions[0].returnMs)),
        nativeMs: time(samples.map(m => m.submissions[0].nativeMs)),
        bytes: samples[0].bytes, wxmlRows: samples[0].wxmlRows, retainedViewBytes: samples[0].retainedViewBytes,
        hostViewBytes: time(samples.map(m => m.hostViewBytes)) }];
    })) })));
  await verifyHashes(root, evidence.buildInputs);
  await verifyHashes(root, evidence.bundleHashes);
  await verifyHashes(evidence.project, evidence.projectHashes);
  for (const shot of result.screenshots) await verifyHashes(run.results, { [shot.file]: shot[shot.file] });
  const table = result.summary.map(s => `| ${s.n}/${s.id} | ${columnLayoutArms.map(arm => {
    const c = s.arms[arm.name];
    return `${c.callbackMs.median} (${c.callbackMs.min}-${c.callbackMs.max}) / ` +
      `${c.submitDelayMs.median} / ${c.returnMs.median} / ${c.nativeMs.median} / ${c.bytes}`;
  }).join(' | ')} |`);
  await writeFile(path.join(run.results, 'README.md'), `# 列模板表达式与数据边界对照

运行 ${run.id}；微信开发者工具模拟器。七组 × 100/1000/5000 行 × 九步 × 三个正式样本 = ${result.measurements.length} 个正式步骤；加一轮预热与每组 100 行的五个结构步骤，共 ${result.correctness.length} 次行为核对。SDK exception ${result.exceptions.length}。输入、在线与归档产物前后哈希匹配，七张截图带哈希。无物理输入或设备测量。

所有组都通过同一见证与计时 wrapper 直接调用原生 setData。flat-local 是行内 item.amount；flat-index 仅将热字段表达式换为 listData[rowIndex].amount；flat-template 将 meta 与 amount 传入命名模板。split-index 是原标量列动态下标；split-template 使用相同数据与补丁，但把标量 amount 传入命名模板。split-object-index 使用 {id,amount} 热字段对象列；split-object-local 改为遍历该对象列，行内读取 item.amount、元数据由 listData[rowIndex] 读取。两种对象列模板保持 wx:key=id。三个数据形状组内所有 JSON 补丁逐字节一致；范围/隐藏补丁全组逐字节一致。命名模板不等于自定义组件，未验证组件隔离成本。

每步独立核对完整业务模型、page.data、范围、所有真实 WXML 行的七字段 dataset 与 32px 高度、HIGH/LOW 数量/dataset/尺寸、补丁精确 key 与独立 JSON 重放、单请求 callback 与计时分段。原生注入的 __webviewId__ 不属于业务补丁，仅排除该键后要求重放与视图逐值相同；retainedViewBytes 统计业务视图，hostViewBytes 另保留完整宿主 JSON 的中位数与范围。结构步骤（move / update-moved / remove / append / clear）只作正确性核对，不混入性能汇总。

每格：action-to-callback 中位数（min-max）ms / 提交前延迟 / setData 同步返回 / setData-to-callback / UTF-8 B。全部使用显式 Date.now（毫秒分辨率），不钳制负值；此前 SDK performance 时钟在相邻调用中发生回退，本轮避开该时钟。安装是已加载页面中的重置，不是冷启动；归一化、节点查询、截图、启动在计时外。原生分段包含共享 JSON 见证。

| 行数/步骤 | ${columnLayoutArms.map(a => a.name).join(' | ')} |
| --- | ${columnLayoutArms.map(() => '---:').join(' | ')} |
${table.join('\n')}

仅描述本轮三个模拟器样本，不推导设备、自动阈值或公开 API。没有独立插桩微信表达式求值、依赖分析、diff 或传输，性能差异不能单独证明内部算法。

复跑：WECHAT_COLUMN_LAYOUT_PORT=<空闲端口> npm run benchmark:columns:layout；另建封签工程与运行目录，失败保留。
`, { flag: 'wx' });
  result.state = 'passed'; await save(true); completeRun(run);
  await rm(path.join(run.results, 'progress.json'), { force: true });
  console.log(`Saved ${path.relative(root, run.results)}`);
} catch (error) {
  result.state = 'failed'; result.error = error.stack ?? String(error);
  await save(true); failRun(run, error); console.error(result.error); process.exitCode = 1;
} finally { mini?.disconnect(); }
if (process.exitCode) process.exit(process.exitCode);
