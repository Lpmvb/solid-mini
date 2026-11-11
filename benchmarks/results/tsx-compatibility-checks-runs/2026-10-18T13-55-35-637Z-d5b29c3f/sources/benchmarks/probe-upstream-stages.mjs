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
const baseline = JSON.parse(await readFile(source)), previous = baseline.previous, previousBuild = baseline.before.build;
const run = runPaths(root, 'upstream-stages'); await reserveRun(run);
const result = { state: 'running', source, samples: [], checks: [], transitions: [], exceptions: [], recoveries: [],
  scope: 'Diagnostic instrumentation on original sealed build: synchronous page native return, 10ms AppService heartbeat and official update performance listener. Not uninstrumented performance results.' };
const save = () => writeFile(path.join(run.results, 'probe.json'), JSON.stringify(result, null, 2) + '\n');
let mini;
try {
  result.inputs = await hashFiles(root, [source, 'benchmarks/probe-upstream-stages.mjs',
    'benchmarks/upstream-standard/protocol.mjs', 'benchmarks/wechat-long-call.mjs']);
  await verifyHashes(baseline.projectEvidence.project, baseline.projectEvidence.projectHashes);
  mini = await bounded(automator.connect({ wsEndpoint: 'ws://127.0.0.1:9515' }), 'Connect owned original build');
  assert.equal(await mini.evaluate(() => getApp().__benchmarkBuild), previousBuild);
  mini.disconnect(); mini = undefined;
  result.transitions.push(await runWeChatCli(['close', '--project', previous], 'Close previous owned project once'));
  result.transitions.push(await runWeChatCli(['auto', '--project', baseline.projectEvidence.project, '--auto-port', '9515', '--trust-project'], 'Open sealed stage diagnostic once'));
  mini = await openWeChatProject({ project: baseline.projectEvidence.project, port: 9515,
    buildId: baseline.projectEvidence.buildId, open: false });
  mini.on('exception', error => result.exceptions.push(String(error)));
  mini.on('benchmark:rpc-recovery', event => result.recoveries.push(event));
  await mkdir(path.join(run.results, 'checks'));
  for (let round = 0; round < 3; round++) for (const scenario of cases.filter(c => c.id.startsWith('large'))) {
    for (let i = 0; i < arms.length; i++) {
      const arm = arms[(i + round) % arms.length];
      await bounded(mini.callWxMethod('reLaunch', { url: `/pages/${arm}/index` }), 'Navigate stage history');
      for (let attempt = 0; ; attempt++) {
        if (await bounded(mini.evaluate(() => getCurrentPages().slice(-1)[0]?.__renderReady), 'Read page readiness')) break;
        assert(attempt < 150); await new Promise(resolve => setTimeout(resolve, 100));
      }
      await mini.evaluate(() => {
        const page = getCurrentPages().slice(-1)[0], native = page.setData;
        let active;
        const performanceSupported = typeof page.setUpdatePerformanceListener === 'function';
        if (performanceSupported) page.setUpdatePerformanceListener({ withDataPaths: true }, record => {
          if (active) active.performance.push({ at: Date.now() - active.start, ...record });
        });
        Object.defineProperty(page, 'setData', { configurable: true, writable: true, value: function(...args) {
          const record = active && { start: Date.now() - active.start };
          if (record) active.native.push(record);
          try { return native.apply(this, args); }
          finally { if (record) record.return = Date.now() - active.start; }
        } });
        page.__stageMeasure = async method => {
          const record = active = { start: Date.now(), native: [], heartbeat: [], performance: [], performanceSupported };
          const timer = setInterval(() => record.heartbeat.push(Date.now() - record.start), 10);
          try { const timing = await page.__standardMeasure(method); return { timing, ...record }; }
          finally { clearInterval(timer); active = null; }
        };
      });
      const model = oracle();
      for (const step of scenario.steps) {
        result.pending = { round, arm, case: scenario.id, step: step.label }; await save();
        const trace = await callLongRunning(mini, '__stageMeasure', 300000, step.method);
        const expected = JSON.parse(JSON.stringify(model.apply(step.method)));
        const snapshot = await bounded(mini.evaluate(() => getCurrentPages().slice(-1)[0].__standardSnapshot()), 'Native stage witness', 60000);
        const file = `checks/${round}-${arm}-${scenario.id}-${step.label}.json`;
        await writeFile(path.join(run.results, file), JSON.stringify(snapshot) + '\n');
        result.samples.push({ ...result.pending, ...trace }); await save();
        for (const key of ['listData', 'listData2', 'show2']) assert.deepEqual(snapshot.model[key], expected[key]);
        assert.equal(snapshot.pending, 0); assert.equal(snapshot.nodes.length, expected.listData.length);
        assert(snapshot.nodes.every(n => n.width > 0 && n.height > 0));
        assert.equal(snapshot.components.length, expected.listData.length);
        assert.deepEqual(snapshot.components.map(c => c.info).sort((a, b) => a.id - b.id), expected.listData);
        result.checks.push({ ...result.pending, file, hashes: await hashFiles(run.results, [file]) });
        console.log(JSON.stringify({ ...result.pending, ms: trace.timing.totalTime, native: trace.native,
          performance: trace.performance, heartbeatCount: trace.heartbeat.length }));
        delete result.pending; await save();
      }
    }
  }
  await verifyHashes(root, result.inputs);
  await verifyHashes(baseline.projectEvidence.project, baseline.projectEvidence.projectHashes);
  assert.deepEqual(result.exceptions, []);
  mini.disconnect(); mini = undefined;
  result.transitions.push(await runWeChatCli(['close', '--project', baseline.projectEvidence.project], 'Close stage diagnostic once'));
  result.transitions.push(await runWeChatCli(['auto', '--project', previous, '--auto-port', '9515', '--trust-project'], 'Restore owned project once'));
  mini = await openWeChatProject({ project: previous, port: 9515, buildId: previousBuild, open: false });
  result.state = 'complete'; await save(); completeRun(run); console.log(run.results);
} catch (error) { result.state = 'failed'; result.error = error.stack; await save(); failRun(run, error); throw error; }
finally { mini?.disconnect(); }
