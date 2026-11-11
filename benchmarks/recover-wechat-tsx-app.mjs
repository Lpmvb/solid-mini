import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bounded } from './wechat-appservice.mjs';
import { openWeChatProject, runWeChatCli } from './shared/wechat-launch.mjs';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const source = path.resolve(process.argv[2] ?? '');
assert(source.endsWith('verification.json'), 'Provide the failed verification.json');
const original = JSON.parse(await readFile(source, 'utf8'));
assert.equal(original.state, 'failed');
assert.equal(original.checks.length, 9);
const label = 'back preserves first-page state and native instance';
assert.equal(original.checks[8].label, 'second page event updates only its own state');
assert(original.pending?.label === label && /timeout waiting for automator response/.test(original.error)
  || /Error: Navigation did not reach pages\/home\/index\n/.test(original.error), 'Not a final navigation witness timeout');
assert.deepEqual(original.exceptions, []);
const run = runPaths(root, 'wechat-tsx-app-recovery'); await reserveRun(run);
const evidence = { source: path.relative(root, source), sourceHash: await hashFiles(root, [path.relative(root, source),
  'benchmarks/recover-wechat-tsx-app.mjs']),
  inputs: { ...original.inputs, ...original.runtimeInputs }, artifacts: original.artifacts,
  project: original.project, buildId: original.buildId, port: original.port,
  purpose: 'Read-only final witness on retained app; no navigation, rebuild, or retry of failed run',
  inheritedChecks: original.checks.map(check => check.label), checks: [], events: [] };
const save = () => writeFile(path.join(run.results, 'verification.json'), JSON.stringify(evidence, null, 2) + '\n');
let mini;
try {
  await verifyHashes(root, evidence.inputs);
  await verifyHashes(original.project, original.artifacts);
  await verifyHashes(path.join(path.dirname(source), 'artifacts'), original.artifacts);
  await verifyHashes(path.dirname(source), original.screenshots);
  mini = await openWeChatProject({ project: original.project, port: original.port, buildId: original.buildId, open: false });
  const state = await bounded(mini.evaluate(() => new Promise(resolve => {
    const page = getCurrentPages().slice(-1)[0];
    if (page.route !== 'pages/home/index') { resolve({ route: page.route }); return; }
    const query = wx.createSelectorQuery();
    query.select('#parent-value').fields({ id: true, dataset: true, rect: true });
    query.exec(async rows => {
      const components = {};
      for (const id of ['primary', 'secondary']) {
        const component = page.selectComponent('#' + id);
        if (!component) continue;
        components[id] = await new Promise(done => {
          const child = wx.createSelectorQuery().in(component);
          child.selectAll('#native-value, #native-local').fields({ id: true, dataset: true, rect: true });
          child.exec(result => done(result[0]));
        });
      }
      resolve({ route: page.route, node: rows[0], components, lifecycle: getApp().events });
    });
  })), 'Retained first-page native witness');
  evidence.snapshot = state; await save();
  assert.equal(state.route, 'pages/home/index');
  assert.equal(Number(state.node.dataset.value), 4);
  for (const [id, value] of [['primary', 4], ['secondary', 100]]) {
    const rows = state.components[id];
    assert.equal(Number(rows.find(node => node.id === 'native-value').dataset.value), value);
    assert.equal(Number(rows.find(node => node.id === 'native-local').dataset.value), 1);
    for (const node of rows) assert(node.right > node.left && node.bottom > node.top);
  }
  evidence.checks.push(label);
  await verifyHashes(root, { ...evidence.inputs, ...evidence.sourceHash });
  await verifyHashes(original.project, original.artifacts);
  mini.disconnect(); mini = undefined;
  evidence.events.push({ action: 'close verified retained app', output: await runWeChatCli(['close', '--project', original.project], 'Close verified app') });
  evidence.events.push({ action: 'restore previous once', output: await runWeChatCli(['auto', '--project', original.previous,
    '--auto-port', String(original.port), '--trust-project'], 'Restore previous') });
  mini = await openWeChatProject({ project: original.previous, port: original.port, buildId: original.before, open: false });
  evidence.after = await bounded(mini.evaluate(() => getApp().__benchmarkBuild), 'Restored identity');
  evidence.state = 'passed'; await save(); completeRun(run, { recoveredChecks: 1, inheritedChecks: 9 });
  console.log(`Final retained witness passed; original failure unchanged; restored ${evidence.after}. ${run.results}`);
} catch (error) {
  evidence.state = 'failed'; evidence.error = error.stack ?? String(error); await save(); failRun(run, error); throw error;
} finally { mini?.disconnect(); }
