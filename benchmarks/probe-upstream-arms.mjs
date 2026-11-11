// Quick simulator comparison of selected upstream-protocol arms on one sealed project.
// Usage: node benchmarks/probe-upstream-arms.mjs --project <built project> --port 9601
//   [--arms vue,solid-tsx] [--cases small,large,tab] [--rounds 3]
// Diagnostic only: same histories, timer and arithmetic mean as the formal runner, with a
// native row-count check per history, but without its per-step model audit or archives.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { cases, oracle } from './upstream-standard/protocol.mjs';
import { bounded } from './wechat-appservice.mjs';
import { callLongRunning } from './wechat-long-call.mjs';
import { openWeChatProject } from './shared/wechat-launch.mjs';

const { values } = parseArgs({ options: { project: { type: 'string' }, port: { type: 'string', default: '9601' },
  arms: { type: 'string', default: 'vue,solid-tsx' }, cases: { type: 'string', default: 'small,large,tab' },
  rounds: { type: 'string', default: '3' }, out: { type: 'string' } } });
const project = path.resolve(values.project), arms = values.arms.split(','), rounds = Number(values.rounds);
const selected = cases.filter(scenario => values.cases.split(',').includes(scenario.id));
const { buildId } = JSON.parse(await readFile(path.join(project, 'benchmark-build.json'), 'utf8'));
const mini = await openWeChatProject({ project, port: Number(values.port), buildId, timeout: 90000 });
const exceptions = [];
mini.on('exception', error => exceptions.push(String(error.stack ?? error)));
const samples = [];
try {
  for (let round = 0; round < rounds; round++) {
    for (let offset = 0; offset < arms.length; offset++) {
      const arm = arms[(offset + round) % arms.length];
      for (const scenario of selected) {
        const url = `/pages/${arm}/index`;
        await bounded(mini.callWxMethod('reLaunch', { url }), 'Navigate fresh page');
        for (let i = 0; ; i++) {
          const status = await bounded(mini.evaluate(() => {
            const page = getCurrentPages().slice(-1)[0];
            return { route: page?.route, ready: page?.__renderReady, pending: getApp().__standard.pending };
          }), 'Read navigation barrier');
          if (status.route === url.slice(1) && status.ready && status.pending === 0) break;
          assert(i < 150, `Fresh page did not settle: ${url}`);
          await new Promise(resolve => setTimeout(resolve, 100));
        }
        const expected = oracle();
        let state;
        for (const step of [...(scenario.setup ? [{ method: scenario.setup, label: 'setup' }] : []), ...scenario.steps]) {
          const timing = await callLongRunning(mini, '__standardMeasure', 300000, step.method, !!step.component);
          state = expected.apply(step.method);
          const first = timing.trace.find(call => call.target), last = timing.trace.at(-1);
          samples.push({ arm, case: scenario.id, step: step.label, round, totalTime: timing.totalTime,
            before: first?.start ?? null, lastStart: last?.start ?? null, calls: timing.calls, bytes: timing.bytes });
        }
        const count = await bounded(mini.evaluate(() => new Promise(resolve => getCurrentPages().slice(-1)[0]
          .createSelectorQuery().selectAll('.couponList >>> .coupon').fields({ size: true }, nodes =>
            resolve(nodes.filter(node => node.width > 0 && node.height > 0).length)).exec())), 'Count native rows', 60000);
        assert.equal(count, (state.show2 ? state.listData2 : state.listData).length, `${arm}/${scenario.id}: native rows`);
        console.error(`round ${round} ${arm} ${scenario.id} ok (${count} rows)`);
      }
    }
  }
} catch (error) {
  // A broken run is not a result; keep what it measured for diagnosis only.
  if (values.out) await writeFile(`${values.out}.failed.json`, JSON.stringify({ buildId, arms, rounds, error: String(error), samples }, null, 1) + '\n');
  throw error;
} finally { mini.disconnect(); }
assert.deepEqual(exceptions, []);
const mean = (rows, field) => rows.every(row => Number.isFinite(row[field]))
  ? (rows.reduce((sum, row) => sum + row[field], 0) / rows.length).toFixed(1) : 'n/a';
const table = {};
for (const sample of samples) (table[`${sample.case}/${sample.step}`] ??= {})[sample.arm] ??= samples.filter(row =>
  row.arm === sample.arm && row.case === sample.case && row.step === sample.step);
for (const [cell, row] of Object.entries(table)) {
  for (const arm of arms) row[arm] = `${mean(row[arm], 'totalTime')} (js ${mean(row[arm], 'before')}→${mean(row[arm], 'lastStart')}, ${row[arm][0].calls}c ${row[arm][0].bytes}B)`;
  table[cell] = row;
}
console.table(table);
if (values.out) await writeFile(values.out, JSON.stringify({ buildId, arms, rounds, samples }, null, 1) + '\n');
