// Controlled diagnostic on the sealed upstream build; never rewrites baseline samples.
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { bounded } from './wechat-appservice.mjs';
import { callLongRunning } from './wechat-long-call.mjs';
import { runWeChatCli, openWeChatProject } from './shared/wechat-launch.mjs';
import { arms, cases, oracle } from './upstream-standard/protocol.mjs';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd();
const source = 'benchmarks/results/upstream-standard-runs/2026-10-14T14-31-27-428Z-e470fa7b/results.json';
const baseline = JSON.parse(await readFile(source));
const previous = baseline.previous, previousBuild = baseline.before.build;
const run = runPaths(root, 'upstream-page-group'); await reserveRun(run);
const result = { state: 'running', source, samples: [], checks: [], transitions: [], exceptions: [], recoveries: [],
  intervention: 'Wrap only page native calls in groupSetData; synchronous child initialization may join. Same compiled build, original histories and templates. No flush, retry, sample exclusion or artifact change.' };
const save = () => writeFile(path.join(run.results, 'probe.json'), JSON.stringify(result, null, 2) + '\n');
let mini;
try {
  result.inputs = await hashFiles(root, [source, 'benchmarks/probe-upstream-page-group.mjs',
    'benchmarks/upstream-standard/protocol.mjs', 'benchmarks/wechat-long-call.mjs']);
  await verifyHashes(baseline.projectEvidence.project, baseline.projectEvidence.projectHashes);
  mini = await bounded(automator.connect({ wsEndpoint: 'ws://127.0.0.1:9515' }), 'Connect owned original build');
  assert.equal(await mini.evaluate(() => getApp().__benchmarkBuild), previousBuild);
  mini.disconnect(); mini = undefined;
  result.transitions.push(await runWeChatCli(['close', '--project', previous], 'Close previous owned project once'));
  result.transitions.push(await runWeChatCli(['auto', '--project', baseline.projectEvidence.project, '--auto-port', '9515', '--trust-project'], 'Open sealed upstream diagnostic once'));
  mini = await openWeChatProject({ project: baseline.projectEvidence.project, port: 9515,
    buildId: baseline.projectEvidence.buildId, open: false });
  mini.on('exception', error => result.exceptions.push(String(error)));
  mini.on('benchmark:rpc-recovery', event => result.recoveries.push(event));
  await mkdir(path.join(run.results, 'checks'));
  for (let round = 0; round < 3; round++) for (const scenario of cases.filter(c => c.id.startsWith('large'))) {
    for (let i = 0; i < arms.length; i++) for (const grouped of (round % 2 ? [true, false] : [false, true])) {
      const arm = arms[(i + round) % arms.length];
      await bounded(mini.callWxMethod('reLaunch', { url: `/pages/${arm}/index` }), 'Navigate new history');
      for (let attempt = 0; ; attempt++) {
        const ready = await bounded(mini.evaluate(() => getCurrentPages().slice(-1)[0]?.__renderReady), 'Read page readiness');
        if (ready) break;
        assert(attempt < 150); await new Promise(resolve => setTimeout(resolve, 100));
      }
      await mini.evaluate(grouped => {
        const page = getCurrentPages().slice(-1)[0], native = page.setData;
        page.__groupDiagnostic = { calls: 0, returns: [], grouped };
        if (!grouped) return;
        if (typeof page.groupSetData !== 'function') throw Error('Native grouping unavailable');
        Object.defineProperty(page, 'setData', { configurable: true, writable: true, value: function(...args) {
          const start = Date.now(); let returned;
          this.groupSetData(() => { this.__groupDiagnostic.calls++; returned = native.apply(this, args); });
          this.__groupDiagnostic.returns.push(Date.now() - start);
          return returned;
        } });
      }, grouped);
      const model = oracle();
      for (const step of scenario.steps) {
        result.pending = { round, arm, case: scenario.id, grouped, step: step.label }; await save();
        const timing = await callLongRunning(mini, '__standardMeasure', 300000, step.method, false);
        const expected = JSON.parse(JSON.stringify(model.apply(step.method)));
        const snapshot = await bounded(mini.evaluate(() => getCurrentPages().slice(-1)[0].__standardSnapshot()), 'Native coupon witness', 60000);
        const file = `checks/${round}-${arm}-${scenario.id}-${grouped}-${step.label}.json`;
        await writeFile(path.join(run.results, file), JSON.stringify(snapshot) + '\n');
        result.samples.push({ ...result.pending, ...timing }); await save();
        for (const key of ['listData', 'listData2', 'show2']) assert.deepEqual(snapshot.model[key], expected[key]);
        assert.equal(snapshot.pending, 0); assert.equal(snapshot.nodes.length, expected.listData.length);
        assert(snapshot.nodes.every(n => n.width > 0 && n.height > 0));
        assert.equal(snapshot.components.length, expected.listData.length);
        assert.deepEqual(snapshot.components.map(c => c.info).sort((a, b) => a.id - b.id), expected.listData);
        assert.equal(snapshot.selected.length, 0); assert.equal(snapshot.invalid.length, 0);
        result.checks.push({ ...result.pending, file, hashes: await hashFiles(run.results, [file]) });
        console.log(JSON.stringify({ ...result.pending, ms: timing.totalTime,
          pageStart: timing.trace.find(c => c.target)?.start, calls: timing.calls }));
        delete result.pending; await save();
      }
    }
  }
  await verifyHashes(root, result.inputs);
  await verifyHashes(baseline.projectEvidence.project, baseline.projectEvidence.projectHashes);
  assert.deepEqual(result.exceptions, []);
  mini.disconnect(); mini = undefined;
  result.transitions.push(await runWeChatCli(['close', '--project', baseline.projectEvidence.project], 'Close diagnostic once'));
  result.transitions.push(await runWeChatCli(['auto', '--project', previous, '--auto-port', '9515', '--trust-project'], 'Restore owned project once'));
  mini = await openWeChatProject({ project: previous, port: 9515, buildId: previousBuild, open: false });
  result.state = 'complete'; await save(); completeRun(run); console.log(run.results);
} catch (error) { result.state = 'failed'; result.error = error.stack; await save(); failRun(run, error); throw error; }
finally { mini?.disconnect(); }
