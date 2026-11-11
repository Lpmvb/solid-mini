import assert from 'node:assert/strict';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), source = path.relative(root, path.resolve(process.argv[2]));
const captureSource = path.relative(root, path.resolve(process.argv[3]));
const script = 'benchmarks/audit-inspector-input-seed.mjs';
const run = runPaths(root, 'inspector-input-seed-audit'); await reserveRun(run);
const result = { state: 'running', source, captureSource,
  limits: 'Offline audit of a failed original-SDK native input seed. Verifies one business input and two recording commands, not replay, restoration, physical input or complete compatibility.' };
try {
  const p = JSON.parse(await readFile(source)), capture = JSON.parse(await readFile(captureSource));
  assert.equal(p.state, 'failed'); assert.equal(p.pending, 'record-input');
  assert.equal(capture.state, 'complete'); assert.equal(capture.source, source);
  assert.deepEqual(capture.pidsBefore, p.pidsBefore); assert.deepEqual(capture.pidsAfter, p.pidsBefore);
  assert.deepEqual(p.exceptions, []);
  await verifyHashes(path.join(path.dirname(source), 'sources'), p.inputs);
  await verifyHashes(path.join(path.dirname(source), 'artifacts'), p.project.projectHashes);
  await verifyHashes(p.project.project, p.project.projectHashes);
  await verifyHashes(root, capture.inputs); await verifyHashes(path.dirname(captureSource), capture.artifacts);
  assert.deepEqual(p.seeds, [{ type: 'tap', target: 'WX-VIEW' },
    { type: 'input', target: 'INPUT', value: 'recorded-value', hostValueOwned: false }]);
  assert.deepEqual(p.steps.map(s => [s.label, !!s.complete]), [['record-tap', true], ['record-input', false]]);
  const commands = witness => witness.messages.map(m => m.args.at(-1)).filter(m => m.command === 'autoTest.command').map(m => m.data);
  const callbacks = witness => witness.messages.map(m => m.args.at(-1)).filter(m => m.command === 'autoTest.callback').map(m => m.data);
  assert.deepEqual(callbacks(p.started).map(c => c.callbackID), [p.startCallback]);
  assert.deepEqual(commands(p.started), []);
  const expectedJobs = [
    { id: 0, state: 'complete', type: 'tap', target: 'record-tap', patch: { tapCount: 1 } },
    { id: 1, state: 'complete', type: 'input', target: 'record-input', patch: { inputValue: 'recorded-value' } },
  ];
  let previousJobs = [], previousMessages = [];
  for (const step of p.steps) for (const poll of step.polls) {
    assert.deepEqual(poll.witness.messageErrors, []);
    assert.deepEqual(poll.business.jobs.map(j => j.id), poll.business.jobs.map((_, i) => i));
    assert(poll.business.jobs.length >= previousJobs.length && poll.business.jobs.length <= 2);
    for (const job of previousJobs.filter(j => j.state === 'complete')) assert.deepEqual(poll.business.jobs[job.id], job);
    assert.deepEqual(poll.witness.messages.slice(0, previousMessages.length), previousMessages);
    previousJobs = poll.business.jobs; previousMessages = poll.witness.messages;
  }
  const last = p.steps.at(-1).polls.at(-1), records = commands(last.witness);
  assert.deepEqual(last.business.jobs, expectedJobs); assert.deepEqual(capture.business[0].jobs, expectedJobs);
  assert.deepEqual(capture.business[0].data, last.business.data);
  assert.equal(last.dom.input, 'recorded-value'); assert.equal(last.dom.value, 'recorded-value');
  assert.equal(last.dom.tap, 'taps:1');
  assert.deepEqual(records.map(r => r.command), ['tap', 'input', 'input']);
  for (const r of records.slice(1)) {
    assert.equal(r.value, 'recorded-value'); assert.equal(r.target, '#record-input');
    assert.equal(r.src, p.engine.logical.route);
  }
  assert.equal(records[1].childName, 'input'); assert.deepEqual(records[1].eventData, {});
  assert.deepEqual(records[2].eventData.detail, { cursor: 14, value: 'recorded-value' });
  assert.deepEqual(commands(capture.messages), records); assert.deepEqual(capture.messages.errors, []);
  assert.deepEqual(callbacks(capture.messages).map(c => c.callbackID), [p.startCallback]);
  assert.equal(capture.messages.restored, false);
  assert.equal(capture.input.host.ownValue, false); assert.equal(capture.input.inner.value, 'recorded-value');
  assert.deepEqual(capture.input.lifecycle, { stopped: false, patched: true });
  assert.equal(capture.input.witnesses.length, 1); assert.equal(capture.input.witnesses[0].state.restored, false);
  for (const field of ['stopped', 'recorded', 'replayCommands', 'restored', 'messagesRestored']) assert.equal(p[field], undefined);
  result.prefix = { completed: 1, inputBusinessJobs: 1, startCanaryBeforeBusiness: true };
  result.counterexample = { nativeInputSeeds: 1, inputRecordingCommands: 2, bothValuesPresent: true,
    firstInputDetailMissing: true, replayStarted: false, fullProbePassed: false };
  result.archived = { inputs: Object.keys(p.inputs).length, projectArtifacts: Object.keys(p.project.projectHashes).length };
  result.inputs = await hashFiles(root, [source, captureSource, script, 'benchmarks/shared/evidence.mjs']);
  for (const file of Object.keys(result.inputs)) {
    const target = path.join(run.results, 'sources', file); await mkdir(path.dirname(target), { recursive: true });
    await cp(file, target, { errorOnExist: true, force: false });
  }
  await verifyHashes(root, result.inputs); await verifyHashes(path.join(run.results, 'sources'), result.inputs);
  result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
finally { await writeFile(path.join(run.results, 'audit.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ directory: run.results, state: result.state, prefix: result.prefix, counterexample: result.counterexample, error: result.error })); }
