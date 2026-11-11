import assert from 'node:assert/strict';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), source = path.relative(root, path.resolve(process.argv[2]));
const captureSource = path.relative(root, path.resolve(process.argv[3]));
const run = runPaths(root, 'inspector-record-replay-audit'); await reserveRun(run);
const result = { state: 'running', source, captureSource,
  limits: 'Independent offline audit of the failed native recording prefix and input replay counterexample. A complete audit does not promote the failed probe, prove hook restoration or close full recording compatibility.' };
try {
  const p = JSON.parse(await readFile(source)), capture = JSON.parse(await readFile(captureSource));
  assert.equal(p.state, 'failed'); assert.equal(p.pending, 'replay-input');
  assert.equal(p.engine.logical.framework, 'exparser'); assert.equal(p.engine.nativeView.framework, 'exparser');
  assert.equal(capture.state, 'complete'); assert.equal(capture.source, source);
  assert.deepEqual(capture.pidsBefore, p.pidsBefore); assert.deepEqual(capture.pidsAfter, p.pidsBefore);
  assert.deepEqual(p.exceptions, []);
  await verifyHashes(path.join(path.dirname(source), 'sources'), p.inputs);
  await verifyHashes(path.join(path.dirname(source), 'artifacts'), p.project.projectHashes);
  await verifyHashes(p.project.project, p.project.projectHashes);
  await verifyHashes(path.dirname(captureSource), capture.artifacts);
  const commands = state => state.messages.map(m => m.args.at(-1)).filter(m => m.command === 'autoTest.command').map(m => m.data);
  const callbacks = state => state.messages.map(m => m.args.at(-1)).filter(m => m.command === 'autoTest.callback').map(m => m.data);
  assert(p.started.patched && !p.started.stopped && !p.started.dispatchOriginal);
  assert.deepEqual(callbacks(p.started).map(c => c.callbackID), [p.startCallback]);
  assert.equal(commands(p.started).length, 0);
  assert.deepEqual(p.steps.map(s => s.label), ['record-tap', 'record-input', 'replay-tap', 'replay-input']);
  assert.deepEqual(p.steps.map(s => !!s.complete), [true, true, true, false]);
  let previous = [];
  for (const step of p.steps) {
    assert(step.polls.length > 0);
    for (const poll of step.polls) {
      const jobs = poll.business.jobs;
      assert.deepEqual(jobs.map(j => j.id), jobs.map((_, i) => i));
      assert(jobs.length >= previous.length);
      for (const job of previous.filter(j => j.state === 'complete')) assert.deepEqual(jobs[job.id], job);
      assert.deepEqual(poll.witness.messageErrors, []); previous = jobs;
    }
  }
  const expected = [
    { id: 0, state: 'complete', type: 'tap', target: 'record-tap', patch: { tapCount: 1 } },
    { id: 1, state: 'complete', type: 'input', target: 'record-input', patch: { inputValue: 'recorded-value' } },
    { id: 2, state: 'complete', type: 'tap', target: 'record-tap', patch: { tapCount: 2 } },
  ];
  for (const [i, step] of p.steps.slice(0, 3).entries()) {
    const last = step.polls.at(-1);
    assert.deepEqual(last.business.jobs, expected.slice(0, i + 1));
    assert.equal(last.dom.tap, i === 2 ? 'taps:2' : 'taps:1');
    assert.equal(last.dom.value, i === 0 ? '' : 'recorded-value');
    assert.equal(commands(last.witness).length, Math.min(i + 1, 2));
  }
  assert(p.stopped.stopped && !p.stopped.patched && p.stopped.dispatchOriginal);
  assert.deepEqual(p.recorded, commands(p.stopped));
  assert.deepEqual(p.recorded.map(r => r.command), ['tap', 'input']);
  assert(!Object.hasOwn(p.recorded[1], 'value'));
  assert.equal(p.recorded[1].eventData.detail.value, 'recorded-value');
  assert.deepEqual(p.replayCommands, p.recorded.map(r => ({ ...r, path: r.src, useExparserEvent: true })));
  const last = p.steps.at(-1).polls.at(-1);
  const failedJobs = [...expected,
    { id: 3, state: 'complete', type: 'input', target: 'record-input', patch: { inputValue: 'undefined' } },
    { id: 4, state: 'complete', type: 'input', target: 'record-input', patch: { inputValue: 'recorded-value' } },
  ];
  assert.deepEqual(last.business.jobs, failedJobs); assert.deepEqual(capture.business[0].jobs, failedJobs);
  assert.deepEqual(capture.business[0].data, last.business.data);
  assert.equal(capture.input.host.tag, 'WX-INPUT'); assert.equal(capture.input.host.ownValue, true);
  assert.equal(capture.input.host.value, null); assert.equal(capture.input.inner.tag, 'INPUT');
  assert.equal(capture.input.inner.value, 'recorded-value');
  assert.equal(capture.input.lifecycle.patched, false); assert.equal(capture.input.lifecycle.stopped, true);
  assert.deepEqual(commands(capture.messages), p.recorded); assert.deepEqual(capture.messages.errors, []);
  assert.equal(capture.messages.restored, false); assert.equal(p.restored, undefined); assert.equal(p.messagesRestored, undefined);
  assert.deepEqual(callbacks(capture.messages).map(c => c.command),
    ['autoTest.startRecord', 'autoTest.stopRecord', 'autoTest.replayRecord', 'autoTest.replayRecord']);
  const callbackIDs = callbacks(capture.messages).map(c => c.callbackID);
  assert.equal(new Set(callbackIDs).size, 4); assert.equal(callbackIDs[0], p.startCallback); assert.equal(callbackIDs[1], p.stopCallback);
  result.prefix = { completed: 3, recordedCommands: 2, tapReplay: true, startCanaryBeforeBusiness: true };
  result.counterexample = { inputValueMissing: true, replayInputJobs: 2, patches: failedJobs.slice(3).map(j => j.patch),
    finalDataCannotProveExactlyOnce: true, fullProbePassed: false };
  result.archived = { inputs: Object.keys(p.inputs).length, projectArtifacts: Object.keys(p.project.projectHashes).length };
  result.inputs = await hashFiles(root, [source, captureSource, 'benchmarks/audit-inspector-record-replay.mjs', 'benchmarks/shared/evidence.mjs']);
  for (const file of Object.keys(result.inputs)) {
    const target = path.join(run.results, 'sources', file); await mkdir(path.dirname(target), { recursive: true });
    await cp(file, target, { errorOnExist: true, force: false });
  }
  await verifyHashes(root, result.inputs); await verifyHashes(path.join(run.results, 'sources'), result.inputs);
  result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
finally { await writeFile(path.join(run.results, 'audit.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ directory: run.results, state: result.state, prefix: result.prefix, counterexample: result.counterexample, error: result.error })); }
