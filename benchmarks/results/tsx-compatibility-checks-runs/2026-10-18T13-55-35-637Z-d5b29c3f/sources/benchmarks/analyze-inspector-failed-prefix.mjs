import assert from 'node:assert/strict';
import { cp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { componentArms, componentFixture, componentSteps, componentStructureSteps, checkComponentSample } from './shared/wechat-component.mjs';
import { applyWindowOperation } from './shared/wechat-window.mjs';
import { replayInspectorComponentIdentity } from './inspector-component-identity.mjs';
import { joinInspectorRenderFrames } from './inspector-queue-replay.mjs';
import { inspectorClockBounds } from './inspector-clock-bounds.mjs';
import { summarizeCpuWindows } from './cpu-profile-windows.mjs';
import { runPaths, reserveRun, hashFiles, verifyHashes, completeRun, failRun } from './shared/evidence.mjs';

const root = process.cwd(), source = process.argv[2] && path.relative(root, path.resolve(process.argv[2]));
assert(source, 'Pass a failed inspector probe with archived completed checks');
const run = runPaths(root, 'inspector-failed-prefix'); await reserveRun(run);
const result = { state: 'running', source, replay: [], phases: [],
  limits: 'Diagnostic analysis of the completed prefix of a failed run. The original run stays failed; restoration, a complete matrix, consumer compatibility and stable performance are not established. Original sources/jobs/profiles have recorded seals; raw check files lacking a terminal seal are hashed at analysis entry, not retroactively authenticated. CPU windows use whole sample intervals and conservative constant-offset/equal-rate clock bounds, not midpoint timing. Overlapping inclusive samples and windows must not be added. The completion marker includes observation overhead.' };
const json = async file => JSON.parse(await readFile(file));
try {
  const p = await json(source), dir = path.dirname(source);
  assert.equal(p.state, 'failed'); assert.equal((await json(path.join(dir, 'run.json'))).state, 'failed');
  assert.equal(p.exercisePageLifecycle, false); assert.equal(p.profileViewBackend, true);
  assert(p.checks.length > 0 && p.checks.length < 42); assert.deepEqual(p.exceptions, []);
  const arm = componentArms.find(a => a.name === p.arm); assert(arm?.component);
  const scripts = ['benchmarks/analyze-inspector-failed-prefix.mjs', 'benchmarks/shared/wechat-component.mjs',
    'benchmarks/shared/wechat-window.mjs', 'benchmarks/inspector-component-identity.mjs', 'benchmarks/inspector-queue-replay.mjs',
    'benchmarks/inspector-clock-bounds.mjs', 'benchmarks/cpu-profile-windows.mjs', 'benchmarks/cpu-profile-summary.mjs', 'benchmarks/shared/evidence.mjs'];
  result.inputs = await hashFiles(root, [source, ...scripts, ...p.checks.map(c => path.join(dir, c.file))]);
  for (const f of scripts) await cp(f, path.join(run.results, path.basename(f)), { errorOnExist: true });
  await verifyHashes(path.join(dir, 'sources'), p.inputs);
  await verifyHashes(dir, p.jobArtifacts); await verifyHashes(dir, p.profileArtifacts);
  await verifyHashes(p.project.project, p.project.projectHashes);
  assert.equal(p.engine.current.build, p.project.buildId);
  assert.equal(p.engine.current.route, 'pages/' + arm.name + '/index');
  const protocol = [100, 1000, 5000].flatMap(n => [{ n, id: 'install', install: true, operation: componentFixture(n) },
    ...[...componentSteps(n), ...componentStructureSteps(n)].map(s => ({ ...s, n }))]);
  const pairs = []; let model, replay, installRaw;
  for (const [i, c] of p.checks.entries()) {
    const step = protocol[i]; assert.deepEqual({ n: c.n, id: c.id }, { n: step.n, id: step.id });
    if (step.install) { model = { rows: componentFixture(step.n), start: 0, visible: true }; replay = {}; }
    else applyWindowOperation(model, step.operation);
    const raw = await json(path.join(dir, c.file));
    for (const [j, [method, value]] of [['windowMeasure', raw.trace], ['windowSnapshot', raw.snapshot], ['windowComponentRows', raw.componentRows]].entries()) {
      const job = p.jobs[i * 3 + j], archived = await json(path.join(dir, job.file));
      assert.equal(job.method, method); assert.deepEqual(job.check, { n: c.n, id: c.id });
      assert.equal(job.status.phase, 'released'); assert.equal(job.status.operationState, 'complete');
      assert.equal(job.status.releaseState, 'acknowledged'); assert.equal(archived.status.id, job.status.id);
      assert.deepEqual(archived.value, value);
    }
    const checked = checkComponentSample(raw.snapshot, raw.trace, arm, model, replay, c.id, raw.componentRows);
    checked.nativeIdentity = replayInspectorComponentIdentity(raw.nativeIdentity, raw.snapshot.rows.map(r => r.dataset));
    assert.deepEqual(c, { n: c.n, id: c.id, ...checked, callbackMs: raw.trace.callbackMs, file: c.file });
    for (const state of [raw.before, raw.after]) {
      for (const key of ['observation', 'dom', 'exparser', 'shared', 'mode', 'owned']) assert.equal(state[key], p.before[key]);
      assert.equal(state.owned, true); assert.equal(state.observers, state.roots); assert.equal(state.prime.state, 'complete');
    }
    assert.equal(raw.afterFence.callbacks, 2);
    const q = raw.queueTiming, v = raw.pseudoReplies;
    const joined = joinInspectorRenderFrames(q.events, raw.renderRequests.events);
    const receives = q.events.filter(e => e.type === '_recvMessage' && e.frame.opcode === 9);
    const byReceive = new Map(joined.map(pair => [pair.receive, pair]));
    const inputs = new Map(v.events.filter(e => e.type === 'input').map(e => [e.sequence, e])), acknowledgements = [];
    for (const send of v.events.filter(e => e.type === 'send')) {
      assert.equal(send.returned, true); assert.equal(send.error, undefined);
      for (const sequence of send.sequences) {
        const input = inputs.get(sequence); assert(input && input.at <= send.startedAt);
        for (const frame of input.frames ?? []) if (frame[0] === 9) {
          assert.equal(frame[2], null); acknowledgements.push({ id: frame[1], at: input.at, sent: send.startedAt, sequence });
        }
      }
    }
    assert.equal(receives.length, acknowledgements.length); assert.equal(receives.length, joined.length);
    for (const [index, receive] of receives.entries()) {
      const request = byReceive.get(receive), ack = acknowledgements[index]; assert(request);
      assert.equal(receive.frame.id, ack.id);
      assert.equal(receive.order <= q.measured.order, request.push.order <= q.measured.order);
      assert.equal(ack.sequence <= v.measured.sequence, request.push.order <= q.measured.order);
      pairs.push({ sentAt: request.send.at, producedAt: ack.at, replySendAt: ack.sent, receivedAt: receive.at });
    }
    result.replay.push({ n: c.n, id: c.id, hosts: raw.nativeIdentity.hosts, callbackMs: raw.trace.callbackMs });
    if (c.n === 5000 && c.id === 'install') installRaw = raw;
  }
  assert(installRaw); assert.deepEqual(p.pending, { n: protocol[p.checks.length].n, id: protocol[p.checks.length].id });
  const offset = inspectorClockBounds(pairs); result.offset = offset; result.pairs = pairs.length;
  const q = installRaw.queueTiming, events = q.events.filter(e => e.order <= q.measured.order);
  const sends = events.filter(e => e.type === '_sendMessage'), pushes = events.filter(e => e.type === 'push');
  const acks = events.filter(e => e.type === '_recvMessage' && e.frame.opcode === 9);
  const arrivals = installRaw.backendRenders.events.filter(e => e.id <= installRaw.backendRenders.measured.state.calls);
  const produced = installRaw.pseudoReplies.events.filter(e => e.type === 'input' && e.sequence <= installRaw.pseudoReplies.measured.sequence && e.frames?.some(f => f[0] === 9));
  assert.equal(sends.length, 1); for (const a of [acks, arrivals, produced]) assert.equal(a.length, 5002);
  const intervals = { app: [
    { label: 'first-push-to-send-return', start: pushes[0].at, end: sends[0].end },
    { label: 'send-return-to-first-ack', start: sends[0].end, end: acks[0].at },
    { label: 'first-to-last-ack', start: acks[0].at, end: acks.at(-1).end },
    { label: 'last-ack-to-observed-completion', start: acks.at(-1).end, end: q.measured.at }],
  view: [
    { label: 'after-latest-converted-send-to-first-render-arrival', start: sends[0].at - offset.min, end: arrivals[0].at },
    { label: 'first-to-last-render-arrival', start: arrivals[0].at, end: arrivals.at(-1).at },
    { label: 'last-render-arrival-to-first-ack-produced', start: arrivals.at(-1).at, end: produced[0].at },
    { label: 'first-to-last-ack-produced', start: produced[0].at, end: produced.at(-1).at }] };
  const profile = p.profiles.find(r => r.check.n === 5000 && r.check.id === 'install');
  assert.equal(profile.state, 'complete'); assert.equal(profile.interrupted, false);
  assert.deepEqual(profile.pidsBefore, p.pidsBefore); assert.deepEqual(profile.pidsAfter, p.pidsBefore);
  for (const key of ['app', 'view']) {
    const target = profile.targets.find(t => t.key === key); assert.equal(target.state, 'complete');
    assert.equal(target.id, p.engine[key].id); assert(target.clock);
    const cpu = await json(path.join(dir, target.file));
    for (const window of intervals[key]) {
      assert(window.end >= window.start, window.label);
      result.phases.push({ target: key, ...window, wallMs: window.end - window.start,
        sampling: summarizeCpuWindows(cpu, target.clock, [window]) });
    }
  }
  result.original = { state: p.state, phase: p.phase, pending: p.pending, checks: p.checks.length };
  result.callbackMs = installRaw.trace.callbackMs; result.buildId = p.project.buildId; result.pids = p.pidsBefore;
  await verifyHashes(root, result.inputs); result.artifacts = await hashFiles(run.results, scripts.map(f => path.basename(f)));
  result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
finally {
  await writeFile(path.join(run.results, 'analysis.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ directory: run.results, state: result.state, prefix: result.replay.length,
    callbackMs: result.callbackMs, phases: result.phases.map(p => ({ target: p.target, label: p.label, wallMs: p.wallMs })), error: result.error }));
}
