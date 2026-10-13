// Dedicated renderer validation for the public declared-list API. Separate from
// run-wechat-render.mjs: new output directory, own project, archived nine-framework
// evidence untouched. Real WXML nodes, real native setData, no Node mocks.
import automator from 'miniprogram-automator';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { buildListProject, listFrameworks } from './build-wechat-list.mjs';
import { bounded, navigate, call } from './wechat-appservice.mjs';
import { initialState, mutate } from './shared/workloads.mjs';
import { completeRun, failRun, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';
import { prepareWeChatProject, verifyWeChatBuild } from './shared/wechat-evidence.mjs';
const bench = fileURLToPath(new URL('./', import.meta.url));
const root = path.dirname(bench.slice(0, -1));
const run = runPaths(root, 'wechat-list');
await reserveRun(run);
const output = run.results;
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const sourceFiles = ['src/runtime.ts', 'src/index.ts', 'src/list.ts', 'src/bridge.ts', 'src/json.ts', 'package.json', 'package-lock.json',
  'benchmarks/shared/evidence.mjs', 'benchmarks/shared/wechat-evidence.mjs',
  'benchmarks/wechat-appservice.mjs', 'benchmarks/wechat-render-driver.mjs', 'benchmarks/build-wechat-list.mjs',
  'benchmarks/run-wechat-list.mjs', 'benchmarks/shared/workloads.mjs', 'benchmarks/adapters/solid-list-render.mjs',
  'benchmarks/adapters/solid.mjs', 'benchmarks/adapters/native.mjs',
  ...['page', 'coupon'].flatMap(name => ['wxml', 'wxss'].map(suffix => `benchmarks/templates/${name}.${suffix}`))];
const hashFiles = async files => Object.fromEntries(await Promise.all(files.map(async name =>
  [name, hash(await readFile(path.join(root, name)))])));
const hashes = await hashFiles(sourceFiles);
const projectEvidence = await prepareWeChatProject(root, run, buildListProject);
const { project, bundleHashes } = projectEvidence;
console.log(`WeChat project: ${project}\nRun: ${path.relative(root, output)}`);
const result = { runId: run.id, projectEvidence, generatedAt: new Date().toISOString(), state: 'running',
  layer: 'WeChat DevTools real WXML renderer; simulator, not physical device',
  scope: 'Public declared-list API (createList + lists binding); native full-list control; not a framework ranking',
  methodology: { channel: 'SDK MiniProgram.evaluate / App.callFunction, no Page.* RPC',
    patchWitness: 'page.setData wrapped inside AppService; every page-level patch key list is recorded verbatim. The shared driver tracker counts page plus component submissions, so the two counters are reported separately',
    renderer: 'Native selector queries inside actual components: seven fields, amount node, selected state, count, branch, positive layout',
    timing: 'Start before business mutation to last tracked native callback; two quiet timer/nextTick turns recorded separately',
    reset: 'Fixture installation and rendered-state checks outside timed updates',
    sampling: 'One warmup plus three samples per scenario/framework, framework order rotated; no outlier removal' },
  hashes, bundleHashes, patchEvidence: [], correctness: [], measurements: [], screenshots: [], exceptions: [] };
let mini;
function check(snapshot, expected, selected = false) {
  assert.deepEqual(snapshot.model, expected, 'AppService final model');
  const rows = expected.show2 ? expected.listData2 : expected.listData;
  assert.equal(snapshot.summary?.dataset.count, rows.length, 'Rendered count');
  assert.equal(snapshot.summary.dataset.branch, expected.show2 ? 'background' : 'foreground', 'Rendered conditional branch');
  assert.equal(snapshot.cards.length, rows.length, 'Rendered component count');
  for (let i = 0; i < rows.length; i++) {
    const { card, number } = snapshot.cards[i];
    assert(card?.width > 0 && card?.height > 0, `Row ${i} layout`);
    assert(number?.width > 0 && number?.height > 0, `Row ${i} amount layout`);
    for (const field of ['id', 'type', 'city', 'limit', 'valid', 'date']) assert.deepEqual(card.dataset[field], rows[i][field], `Rendered row ${i}/${field}`);
    assert.equal(number.dataset.amount, rows[i].amount, `Rendered row ${i}/amount`);
    assert.equal(card.dataset.selected, selected && i === 0, `Rendered row ${i}/selected`);
  }
  assert.equal(snapshot.stats.pending, 0, 'All native callbacks completed');
}
async function verify(framework, step, expected, selected = false) {
  const snapshot = await call(mini, 'renderSnapshot'); check(snapshot, expected, selected);
  result.correctness.push({ framework, step, rows: snapshot.cards.length, branch: snapshot.summary.dataset.branch,
    modelVerified: true, renderedFieldsVerified: true, layoutVerified: true, callbacksCompleted: true });
  return snapshot;
}
const armTrace = () => bounded(mini.evaluate(() => {
  const page = getCurrentPages().slice(-1)[0];
  page.__listPatchKeys = [];
  if (page.__listPatchArmed) return;
  page.__listPatchArmed = true;
  const original = page.setData;
  page.setData = function (patch, callback) {
    // Page-level submissions only. Component instances submit through their own
    // setData and are counted by the shared tracker, not by this witness.
    page.__listPatchKeys.push(Object.keys(patch));
    return original.call(this, patch, callback);
  };
}), 'Arm patch witness');
const clearTrace = () => bounded(mini.evaluate(() => { getCurrentPages().slice(-1)[0].__listPatchKeys = []; }), 'Clear patch witness');
const readTrace = () => bounded(mini.evaluate(() => getCurrentPages().slice(-1)[0].__listPatchKeys), 'Read patch witness');
function measuredPatch(trace) {
  if (trace.length !== 1) throw new Error(`Expected exactly one page-level setData submission, recorded ${trace.length}: ${JSON.stringify(trace)}`);
  return trace[0];
}
async function screenshot(framework, step) {
  await bounded(mini.pageScrollTo(0), 'scroll to first coupon');
  const name = `${framework}-${step}.png`;
  await bounded(mini.screenshot({ path: path.join(output, name) }), 'simulator screenshot');
  result.screenshots.push({ framework, step, file: name, sha256: hash(await readFile(path.join(output, name))) });
}
async function save() {
  await writeFile(path.join(output, result.state === 'running' ? 'progress.json' : 'results.json'),
    JSON.stringify(result, null, 2) + '\n', result.state === 'running' ? {} : { flag: 'wx' });
}
async function environment() {
  try { return await bounded(mini.systemInfo(), 'WeChat system info'); }
  catch (error) {
    // The SDK RPC is flaky on this tool build; the AppService call is equivalent.
    const info = await bounded(mini.evaluate(() => wx.getSystemInfoSync()), 'AppService system info');
    return { ...info, systemInfoRpc: `failed: ${error?.message ?? error}` };
  }
}
function patchShape(patchKeys) {
  return { pagePatchKeyCount: patchKeys.length, pagePatchRowPaths: patchKeys.every(key => /^listData\[\d+\]\.amount$/.test(key)),
    pagePatchTopLevel: patchKeys.every(key => !key.includes('[')),
    pagePatchSample: patchKeys.slice(0, patchKeys.length > 3 ? 3 : patchKeys.length) };
}
async function step(framework, operation, expected, selected = false) {
  await clearTrace();
  const measurement = await call(mini, 'renderStep', operation);
  const submissions = await readTrace();
  const patchKeys = measuredPatch(submissions);
  mutate(expected, operation);
  await verify(framework, operation.type, expected, selected);
  result.patchEvidence.push({ framework, operation: operation.type, ...(operation.count ? { count: operation.count } : {}),
    calls: measurement.calls, bytes: measurement.bytes, pageSubmissions: submissions.length, patchKeys });
  return { measurement, patchKeys };
}
try {
  mini = process.env.WECHAT_CONNECT === '1'
    ? await bounded(automator.connect({ wsEndpoint: `ws://127.0.0.1:${Number(process.env.WECHAT_LIST_PORT ?? 9442)}` }), 'Connect to DevTools')
    : await bounded(automator.launch({ cliPath: '/Applications/wechatwebdevtools.app/Contents/MacOS/cli', projectPath: project,
        trustProject: true, port: Number(process.env.WECHAT_LIST_PORT ?? 9442), timeout: 45000 }), 'Launch DevTools', 55000);
  if (!mini) throw new Error('DevTools launch returned no connection');
  await verifyWeChatBuild(mini, projectEvidence.buildId, bounded);
  mini.on('exception', event => result.exceptions.push(event));
  result.environment = await environment();
  for (const framework of listFrameworks) {
    console.log(`List renderer validation: ${framework}`);
    await navigate(mini, `/pages/${framework}/index`);
    await armTrace();
    const expected = initialState(12, 7);
    await call(mini, 'renderReset', expected);
    await verify(framework, 'initial', expected); await screenshot(framework, 'initial');
    await step(framework, { type: 'one' }, expected);
    assert.equal((await call(mini, 'renderToggle')).selected, true);
    await verify(framework, 'component-selected', expected, true); await screenshot(framework, 'selected');
    // Selection is component-local state and survives list updates; it is only
    // cleared when the branch swap destroys and remounts the coupon instances.
    const denseRows = expected.listData.length;
    const { measurement: allRun, patchKeys: allKeys } = await step(framework, { type: 'all' }, expected, true);
    await step(framework, { type: 'tab' }, expected);
    assert.equal((await call(mini, 'renderToggle')).selected, false, 'Invalid coupon cannot select');
    await verify(framework, 'invalid-click', expected); await screenshot(framework, 'background');
    await step(framework, { type: 'tab' }, expected);
    await step(framework, { type: 'append', count: 3 }, expected);
    await step(framework, { type: 'delete' }, expected);
    await step(framework, { type: 'clear' }, expected);
    await screenshot(framework, 'empty');
    // Sparse-patch contract: declared lists must submit row paths, native must not.
    const one = result.patchEvidence.find(entry => entry.framework === framework && entry.operation === 'one');
    const all = result.patchEvidence.find(entry => entry.framework === framework && entry.operation === 'all');
    if (framework === 'solid-list') {
      assert.deepEqual(one.patchKeys, ['listData[0].amount'], 'Declared list sends one row field path');
      assert.equal(one.pageSubmissions, 1, 'Declared list sends a single native request');
      assert(one.bytes < 200, `Declared list patch stays small: ${one.bytes} B`);
      assert.equal(all.pageSubmissions, 1, 'Dense update is still one native request');
      assert.equal(allKeys.length, denseRows, 'Dense update covers every row');
      assert(allKeys.every(key => /^listData\[\d+\]\.amount$/.test(key)), 'Dense update uses row field paths');
      assert.equal(allRun.calls, 1, 'Dense update submits exactly once across page and components');
    } else {
      assert.deepEqual(one.patchKeys, ['listData'], 'Native control sends the whole list');
      assert(one.patchKeys.every(key => !key.includes('[')), 'Native control never sends row paths');
      // The correctness fixture is 12 rows, so a full-list submission is about
      // a kilobyte here. The three-orders-of-magnitude payload gap is asserted
      // on the 1000-row measurement below.
      assert(one.bytes > 800, `Native control payload covers the whole 12-row fixture: ${one.bytes} B`);
    }
    await save();
  }
  const scenarios = [{ id: 'one100', n: 100, type: 'one' }, { id: 'one1000', n: 1000, type: 'one' }, { id: 'all1000', n: 1000, type: 'all' }];
  for (let round = -1; round < 3; round++) {
    const shift = round + 1;
    const order = [...listFrameworks.slice(shift), ...listFrameworks.slice(0, shift)];
    for (const framework of order) {
      await navigate(mini, `/pages/${framework}/index`);
      await armTrace();
      for (const scenario of scenarios) {
        console.log(`List render timing: ${framework}, round ${round}, ${scenario.id}`);
        const expected = initialState(scenario.n);
        await call(mini, 'renderReset', expected);
        await verify(framework, `setup/${round}/${scenario.id}`, expected);
        await clearTrace();
        const measurement = await call(mini, 'renderStep', { type: scenario.type });
        const submissions = await readTrace();
        const patchKeys = measuredPatch(submissions);
        mutate(expected, { type: scenario.type });
        await verify(framework, `final/${round}/${scenario.id}`, expected);
        if (round >= 0) result.measurements.push({ round, id: scenario.id, rows: scenario.n,
          ...measurement, pageSubmissions: submissions.length, ...patchShape(patchKeys) });
        await save();
      }
    }
  }
  assert.equal(result.measurements.length, 18, 'Two frameworks, three scenarios, three rounds');
  for (const entry of result.measurements.filter(item => item.round >= 0 && item.id === 'one1000')) {
    assert.equal(entry.pageSubmissions, 1, `${entry.framework} 1000-row single edit is one native request`);
    if (entry.framework === 'native') {
      assert(entry.bytes > 100000, `Native 1000-row single edit resubmits the list: ${entry.bytes} B`);
      assert.deepEqual(entry.pagePatchSample, ['listData'], 'Native 1000-row single edit resubmits the top-level list');
      assert.equal(entry.pagePatchRowPaths, false, 'Native never uses row paths');
    } else {
      assert(entry.bytes < 200, `Declared list 1000-row single edit stays a row field: ${entry.bytes} B`);
      assert.deepEqual(entry.pagePatchSample, ['listData[0].amount'], 'Declared list single edit is one row field');
      assert.equal(entry.pagePatchRowPaths, true, 'Declared list single edit uses a row path');
    }
  }
  for (const entry of result.measurements.filter(item => item.round >= 0 && item.framework === 'solid-list' && item.id === 'all1000')) {
    assert.equal(entry.pageSubmissions, 1, 'Dense 1000-row update is one native request');
    assert.equal(entry.pagePatchKeyCount, 1000, 'Dense 1000-row update covers every row');
    assert.equal(entry.pagePatchRowPaths, true, 'Dense 1000-row update uses row paths only');
  }
  assert.equal(result.exceptions.length, 0, 'No AppService exception');
  assert.deepEqual(await hashFiles(sourceFiles), hashes, 'Sources unchanged since before compilation');
  await verifyHashes(root, bundleHashes);
  await verifyHashes(root, projectEvidence.buildInputs);
  await verifyHashes(project, projectEvidence.projectHashes);
  result.state = 'passed'; result.completedAt = new Date().toISOString();
  await save();
  completeRun(run);
  console.log(`Declared-list WeChat renderer validation passed; saved ${path.relative(root,output)}/results.json`);
} catch (error) {
  result.state = 'failed'; result.error = error.stack ?? String(error); await save(); failRun(run,error); throw error;
} finally { mini?.disconnect(); }
