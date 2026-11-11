import assert from 'node:assert/strict';
import { cp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { runPaths, reserveRun, hashFiles, verifyHashes, completeRun, failRun } from './shared/evidence.mjs';

const root = process.cwd(), sources = process.argv.slice(2).map(file => path.relative(root, path.resolve(file)));
assert.equal(sources.length, 4, 'Pass probe, business audit, reply audit and render-route capture');
const [source, businessSource, replySource, routeSource] = sources, run = runPaths(root, 'inspector-render-analysis'); await reserveRun(run);
const result = { state: 'running', source, businessSource, replySource, routeSource, steps: [],
  limits: 'Independent render invocation/callback and view reply-clock replay. Callback identity changes in the diagnostic. App and view clocks are separate; only same-clock intervals are reported, with no one-way IPC attribution. Callback waits overlap; original synchronous sends include native transport and cannot be equated to exclusive CPU. First four stacks per step are samples. This is not a fix, stable benchmark or full consumer compatibility.' };
const json = async file => JSON.parse(await readFile(file));
const distribution = values => {
  values.sort((a, b) => a - b); const at = q => values.length ? values[Math.ceil(values.length * q) - 1] : null;
  return { count: values.length, min: values[0] ?? null, p50: at(.5), p95: at(.95), max: values.at(-1) ?? null };
};
const span = values => values.length ? Math.max(...values) - Math.min(...values) : null;
try {
  result.inputs = await hashFiles(root, [...sources, 'benchmarks/analyze-inspector-render-requests.mjs', 'benchmarks/shared/evidence.mjs']);
  await cp('benchmarks/analyze-inspector-render-requests.mjs', path.join(run.results, 'analyzer.mjs'), { errorOnExist: true });
  const p = await json(source), business = await json(businessSource), replies = await json(replySource), route = await json(routeSource), directory = path.dirname(source);
  assert.equal(p.state, 'complete'); assert.equal(p.profileRenderRequests, true); assert.equal(p.profileRenderAcks, true);
  assert.equal(p.restored.restored, true); assert.deepEqual(p.exceptions, []); assert.deepEqual(p.pidsBefore, p.pidsAfter);
  assert.equal(business.state, 'complete'); assert.equal(business.source, source); assert.equal(business.replay.length, 42);
  assert.equal(replies.state, 'complete'); assert.equal(replies.source, source); assert.equal(replies.businessSource, businessSource); assert.equal(replies.replay.length, 42);
  for (const [file, record] of [[businessSource, business], [replySource, replies], [routeSource, route]]) {
    assert.equal(record.state, 'complete'); await verifyHashes(root, record.inputs); await verifyHashes(path.dirname(file), record.artifacts);
  }
  const routeProbe = await json(route.source); assert.equal(routeProbe.project.buildId, p.project.buildId);
  assert.deepEqual(route.pidsAfter, p.pidsBefore); assert.equal(p.renderRequestInstalled.source, route.capture.channel.render.source);
  for (const key of ['app', 'view', 'ui']) assert.equal(route.engine[key].id, p.engine[key].id);
  await verifyHashes(path.join(directory, 'sources'), p.inputs); await verifyHashes(directory, p.artifacts); await verifyHashes(directory, p.jobArtifacts);
  let order = 0, last = { calls: 0, completed: 0, pending: 0, peak: 0, callbacks: 0, duplicates: 0, errors: 0, forwarded: 0, owned: true };
  assert.deepEqual(p.renderRequestInstalled.state, last);
  for (const [index, check] of p.checks.entries()) {
    const raw = await json(path.join(directory, check.file)), r = raw.renderRequests, v = raw.pseudoReplies;
    assert.deepEqual(r.before.state, last); assert.equal(r.before.order, order);
    assert([r.before.at, r.measured.at, r.after.at].every(Number.isFinite)); assert(r.before.at <= r.measured.at && r.measured.at <= r.after.at);
    assert(Number.isSafeInteger(r.measured.order) && r.measured.order >= order);
    const timeline = [], initial = { ...last }, active = new Set(); let synchronousMs = 0;
    for (const [i, event] of r.events.entries()) {
      assert.equal(event.id, initial.calls + i + 1); assert.equal(event.threw, undefined); assert.equal(event.callbacks.length, 1);
      const callback = event.callbacks[0]; assert.equal(callback.threw, undefined);
      assert([event.start, event.returnedAt, callback.at, callback.end].every(Number.isFinite));
      assert(r.before.at <= event.start && event.start <= event.returnedAt && event.returnedAt <= r.after.at);
      assert(event.start <= callback.at && callback.at <= callback.end && callback.end <= r.after.at);
      assert(callback.values.every(value => value.type === 'null'), 'Successful render callback values must be archived explicitly');
      assert(Number.isSafeInteger(event.startOrder) && Number.isSafeInteger(callback.order) && event.startOrder < callback.order);
      if (i < 4) assert(typeof event.stack === 'string' && event.stack.includes('Render request origin')); else assert.equal(event.stack, undefined);
      timeline.push({ order: event.startOrder, start: true, id: event.id }, { order: callback.order, start: false, id: event.id });
      synchronousMs += event.returnedAt - event.start;
    }
    let measuredState = r.measured.order === order ? { ...last } : null, stepPeak = 0;
    for (const item of timeline.sort((a, b) => a.order - b.order)) {
      assert.equal(item.order, ++order);
      if (item.start) { assert(!active.has(item.id)); active.add(item.id); last.calls++; last.pending++; last.peak = Math.max(last.peak, last.pending); stepPeak = Math.max(stepPeak, last.pending); }
      else { assert(active.delete(item.id)); last.completed++; last.callbacks++; last.pending--; }
      if (order === r.measured.order) measuredState = { ...last };
    }
    assert.equal(active.size, 0); assert.equal(last.pending, 0); assert.deepEqual(r.after.state, last); assert.equal(r.after.order, order);
    assert.deepEqual(r.measured.state, measuredState);
    const operation = r.events.filter(event => event.startOrder <= r.measured.order), callbacks = operation.map(event => event.callbacks[0]);
    const measuredCalls = operation.length, measuredCompleted = callbacks.filter(event => event.order <= r.measured.order).length;
    assert.equal(measuredCalls, r.measured.state.calls - initial.calls); assert.equal(measuredCompleted, r.measured.state.completed - initial.completed);
    const measuredAckInputs = v.events.filter(event => event.type === 'input' && event.sequence <= v.measured.sequence && event.frames?.some(frame => frame[0] === 9));
    const measuredSends = v.events.filter(event => event.type === 'send' && event.sequences.at(-1) <= v.measured.sequence);
    const ackSends = measuredSends.filter(event => event.frames?.some(frame => frame[0] === 9));
    assert([v.timing.before, v.timing.measured, v.timing.after].every(Number.isFinite));
    assert(v.timing.before <= v.timing.measured && v.timing.measured <= v.timing.after);
    const inputs = new Map(); let lastInput = v.timing.before;
    for (const event of v.events) {
      if (event.type === 'input') {
        assert(Number.isFinite(event.at) && event.at >= lastInput && event.at <= v.timing.after); lastInput = event.at; inputs.set(event.sequence, event);
        if (event.sequence <= v.measured.sequence) assert(event.at <= v.timing.measured);
      } else {
        assert(Number.isFinite(event.startedAt) && Number.isFinite(event.endedAt) && event.startedAt <= event.endedAt && event.endedAt <= v.timing.after);
        for (const id of event.sequences) assert(inputs.get(id).at <= event.startedAt);
        if (event.sequences.at(-1) <= v.measured.sequence) assert(event.endedAt <= v.timing.measured);
      }
    }
    const ackFrames = measuredAckInputs.reduce((sum, event) => sum + event.frames.filter(frame => frame[0] === 9).length, 0);
    assert.equal(ackFrames, v.measured.ackFrames - v.before.ackFrames); assert.equal(ackSends.length, v.measured.ackSends - v.before.ackSends);
    assert.equal(v.after.ackFrames - v.before.ackFrames, replies.replay[index].ackFrames);
    assert.equal(r.events.length, v.after.ackFrames - v.before.ackFrames, 'Same-step request/ack totals agree; IDs are not joined across clocks');
    const sendDelay = ackSends.flatMap(event => event.sequences.flatMap(id => inputs.get(id).frames?.filter(frame => frame[0] === 9).map(() => event.startedAt - inputs.get(id).at) ?? []));
    const ackTimes = measuredAckInputs.map(event => event.at), starts = operation.map(event => event.start), callbackTimes = callbacks.map(event => event.at);
    result.steps.push({ n: check.n, id: check.id, callbackMs: raw.trace.callbackMs, synchronousMs: raw.trace.synchronousMs,
      requests: measuredCalls, completedAtObservedJob: measuredCompleted, peak: stepPeak, allRequestSynchronousMs: synchronousMs,
      requestSpanMs: span(starts), callbackSpanMs: span(callbackTimes),
      firstCallbackAfterLastRequestMs: starts.length ? Math.min(...callbackTimes) - Math.max(...starts) : null,
      lastCallbackAfterLastRequestMs: starts.length ? Math.max(...callbackTimes) - Math.max(...starts) : null,
      requestRoundtripMs: distribution(operation.map(event => event.callbacks[0].at - event.start)),
      view: { ackFrames, ackSends: ackSends.length, ackSpanMs: span(ackTimes),
        firstAckAfterViewMarkMs: ackTimes.length ? ackTimes[0] - v.timing.before : null,
        ackGapMs: distribution(ackTimes.slice(1).map((time, i) => time - ackTimes[i])), inputToSendMs: distribution(sendDelay),
        ackSendSynchronousMs: ackSends.reduce((sum, event) => sum + event.endedAt - event.startedAt, 0),
        allSendSynchronousMs: measuredSends.reduce((sum, event) => sum + event.endedAt - event.startedAt, 0) },
      sampledOrigins: r.events.slice(0, 4).map(event => ({ id: event.id, stack: event.stack })) });
  }
  assert.equal(result.steps.length, 42); assert.deepEqual(p.renderRequestRestored, { ...last, owned: false, restored: true });
  result.totals = last; result.buildId = p.project.buildId; result.pids = p.pidsAfter;
  await verifyHashes(root, result.inputs); result.artifacts = await hashFiles(run.results, ['analyzer.mjs']); result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
finally {
  await writeFile(path.join(run.results, 'analysis.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ directory: run.results, state: result.state, steps: result.steps.length, error: result.error }));
}
