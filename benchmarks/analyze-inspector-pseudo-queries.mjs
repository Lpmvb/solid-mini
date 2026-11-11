import assert from 'node:assert/strict';
import { cp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { runPaths, reserveRun, hashFiles, verifyHashes, completeRun, failRun } from './shared/evidence.mjs';

const root = process.cwd(), sources = process.argv.slice(2).map(file => path.relative(root, path.resolve(file)));
assert.equal(sources.length, 4, 'Pass probe, business audit, reply audit and verified runtime route capture');
const [source, businessSource, replySource, routeSource] = sources, run = runPaths(root, 'inspector-pseudo-query-analysis'); await reserveRun(run);
const result = { state: 'running', source, businessSource, replySource, routeSource, steps: [],
  limits: 'Independent replay of original-query invocation/settlement and numeric view opcode associations. Query waits overlap, include event-loop delay and observer overhead, and cannot be summed as CPU or operation wall time. Mark after job observation is an upper bound after the business callback. No query is skipped or cached; this is not a performance fix, full consumer proof or stable benchmark.' };
const json = async file => JSON.parse(await readFile(file));
const distribution = values => {
  values.sort((a, b) => a - b);
  const at = quantile => values.length ? values[Math.ceil(values.length * quantile) - 1] : null;
  return { count: values.length, min: values[0] ?? null, p50: at(.5), p95: at(.95), max: values.at(-1) ?? null };
};
try {
  result.inputs = await hashFiles(root, [...sources, 'benchmarks/analyze-inspector-pseudo-queries.mjs', 'benchmarks/shared/evidence.mjs']);
  await cp('benchmarks/analyze-inspector-pseudo-queries.mjs', path.join(run.results, 'analyzer.mjs'), { errorOnExist: true });
  const p = await json(source), business = await json(businessSource), replies = await json(replySource), route = await json(routeSource), directory = path.dirname(source);
  assert.equal(p.state, 'complete'); assert.equal(p.profilePseudoQueries, true); assert.equal(p.profilePseudoReplies, true);
  assert.equal(p.restored.restored, true); assert.deepEqual(p.pidsBefore, p.pidsAfter); assert.deepEqual(p.exceptions, []);
  assert.equal(business.state, 'complete'); assert.equal(business.source, source); assert.equal(business.replay.length, 42);
  assert.equal(replies.state, 'complete'); assert.equal(replies.source, source); assert.equal(replies.businessSource, businessSource); assert.equal(replies.replay.length, 42);
  for (const [file, evidence] of [[businessSource, business], [replySource, replies]]) {
    await verifyHashes(root, evidence.inputs); await verifyHashes(path.dirname(file), evidence.artifacts);
  }
  assert.equal(route.state, 'complete'); await verifyHashes(root, route.inputs); await verifyHashes(path.dirname(routeSource), route.artifacts);
  const routeProbe = await json(route.source); assert.equal(routeProbe.project.buildId, p.project.buildId);
  for (const key of ['app', 'view', 'ui']) assert.equal(route.engine[key].id, p.engine[key].id);
  assert.deepEqual(route.pidsAfter, p.pidsBefore);
  assert.equal(p.pseudoQueryInstalled.source, route.capture.viewer.getPseudoTypes);
  await verifyHashes(path.join(directory, 'sources'), p.inputs); await verifyHashes(directory, p.artifacts); await verifyHashes(directory, p.jobArtifacts);
  let calls = 0, order = 0, peak = 0, last = { calls: 0, settled: 0, pending: 0, peak: 0, errors: 0, owned: true };
  let lastStyle = { styleCalls: 0, propertyCalls: 0, otherStyleCalls: 0, otherPropertyCalls: 0, errors: 0, styleMs: 0, propertyMs: 0, pseudos: {}, properties: {}, owned: true };
  const validateStyle = (value, before) => {
    assert.equal(value.owned, true); assert.equal(value.errors, 0);
    for (const key of ['styleCalls', 'propertyCalls', 'otherStyleCalls', 'otherPropertyCalls', 'errors']) assert(Number.isSafeInteger(value[key]) && value[key] >= before[key]);
    for (const [map, calls, ms] of [['pseudos', 'styleCalls', 'styleMs'], ['properties', 'propertyCalls', 'propertyMs']]) {
      assert(Number.isFinite(value[ms]) && value[ms] >= before[ms]);
      let sumCalls = 0, sumMs = 0;
      for (const [name, bucket] of Object.entries(value[map])) {
        assert(map === 'pseudos' ? /^::[a-z-]+$/.test(name) : ['content', 'display', 'visibility', 'other'].includes(name));
        assert(Number.isSafeInteger(bucket.calls) && bucket.calls >= (before[map][name]?.calls ?? 0));
        assert(Number.isFinite(bucket.ms) && bucket.ms >= (before[map][name]?.ms ?? 0)); sumCalls += bucket.calls; sumMs += bucket.ms;
      }
      for (const name of Object.keys(before[map])) assert(Object.hasOwn(value[map], name));
      assert.equal(sumCalls, value[calls]); assert(Math.abs(sumMs - value[ms]) < .001);
    }
  };
  assert.deepEqual(p.pseudoQueryInstalled.state, last);
  for (const [index, check] of p.checks.entries()) {
    const raw = await json(path.join(directory, check.file)), q = raw.pseudoQueries;
    assert.deepEqual(raw.before.pseudoQueries, last);
    assert([q.beforeMark.at, q.measured.at, q.at].every(Number.isFinite)); assert(q.beforeMark.at <= q.measured.at && q.measured.at <= q.at);
    assert.equal(q.beforeMark.order, order); assert.deepEqual(q.beforeMark.state, last);
    assert(Number.isSafeInteger(q.measured.order) && q.measured.order >= order);
    const orderEvents = [], intervals = [], nullWaits = [], typeWaits = [];
    let syncMs = 0, nonempty = 0;
    for (const event of q.events) {
      assert.equal(event.id, ++calls); assert.equal(event.failed, false);
      assert([event.start, event.returnedAt, event.end].every(Number.isFinite));
      assert(q.beforeMark.at <= event.start && event.start <= event.returnedAt && event.returnedAt <= event.end && event.end <= q.at);
      assert(Number.isSafeInteger(event.startOrder) && Number.isSafeInteger(event.endOrder));
      assert(event.startOrder < event.endOrder);
      assert(event.value === null || (Array.isArray(event.value) && event.value.every(value => typeof value === 'string')));
      orderEvents.push({ order: event.startOrder, id: event.id, start: true }, { order: event.endOrder, id: event.id, start: false });
      intervals.push([event.start, event.end]); syncMs += event.returnedAt - event.start;
      (event.value === null ? nullWaits : typeWaits).push(event.end - event.start);
      if (event.value?.length) nonempty++;
    }
    const active = new Set(); let stepPeak = 0;
    for (const event of orderEvents.sort((a, b) => a.order - b.order)) {
      assert.equal(event.order, ++order);
      if (event.start) { assert(!active.has(event.id)); active.add(event.id); stepPeak = Math.max(stepPeak, active.size); }
      else assert(active.delete(event.id));
    }
    assert.equal(active.size, 0); peak = Math.max(peak, stepPeak);
    last = { calls, settled: calls, pending: 0, peak, errors: 0, owned: true };
    assert.deepEqual(q.state, last); assert.deepEqual(raw.after.pseudoQueries, last);
    assert(q.measured.order <= order);
    const startedAtMark = q.events.filter(event => event.startOrder <= q.measured.order).length,
      settledAtMark = q.events.filter(event => event.endOrder <= q.measured.order).length,
      previousCalls = raw.before.pseudoQueries.calls;
    assert.equal(q.measured.state.calls, previousCalls + startedAtMark);
    assert.equal(q.measured.state.settled, previousCalls + settledAtMark);
    assert.equal(q.measured.state.pending, startedAtMark - settledAtMark); assert.equal(q.measured.state.errors, 0); assert.equal(q.measured.state.owned, true);
    let unionMs = 0, end = -Infinity;
    for (const [start, finish] of intervals.sort((a, b) => a[0] - b[0])) { unionMs += Math.max(0, finish - Math.max(start, end)); end = Math.max(end, finish); }
    const inputOpcodes = {}, sendOpcodes = {}, measuredInputOpcodes = {}, measuredSendOpcodes = {}, queue = [];
    const measured = raw.pseudoReplies.measured, stageCounts = { ...raw.pseudoReplies.before };
    const count = (histogram, codes) => {
      assert(codes === null || (Array.isArray(codes) && codes.every(code => code === null || Number.isSafeInteger(code))));
      for (const code of codes ?? ['unframed']) { const key = code === null ? 'unknown' : String(code); histogram[key] = (histogram[key] ?? 0) + 1; }
    };
    for (const event of raw.pseudoReplies.events) {
      if (event.type === 'input') {
        queue.push(event); count(inputOpcodes, event.opcodes);
        if (measured && event.sequence <= measured.sequence) {
          count(measuredInputOpcodes, event.opcodes); stageCounts.inputs++; stageCounts.sequence++;
          if (event.frames) {
            stageCounts.pseudoFrames += event.frames.filter(frame => frame[0] === 79).length;
            if (p.profileRenderAcks) stageCounts.ackFrames += event.frames.filter(frame => frame[0] === 9).length;
          }
        }
      }
      else {
        const prefix = queue.splice(0, event.sequences.length); assert.equal(prefix.length, event.sequences.length);
        assert.deepEqual(event.sequences, prefix.map(item => item.sequence));
        if (event.frames !== null) assert.deepEqual(event.opcodes, prefix.flatMap(item => item.opcodes));
        else { assert.equal(prefix.length, 1); assert.deepEqual(event.opcodes, prefix[0].opcodes); }
        count(sendOpcodes, event.opcodes);
        if (measured && event.sequences.at(-1) <= measured.sequence) {
          count(measuredSendOpcodes, event.opcodes); stageCounts.sends++;
          if (event.frames?.some(frame => frame[0] === 79)) stageCounts.pseudoSends++;
          if (p.profileRenderAcks && event.frames?.some(frame => frame[0] === 9)) stageCounts.ackSends++;
        }
      }
    }
    assert.equal(queue.length, 0); assert.deepEqual(inputOpcodes, sendOpcodes);
    assert.equal(inputOpcodes['79'] ?? 0, replies.replay[index].pseudoFrames);
    if (measured) { assert.deepEqual(measured, stageCounts); assert.deepEqual(measuredInputOpcodes, measuredSendOpcodes); }
    let nativeStyleMeasurement = null;
    if (p.profileNativeStyles) {
      const styles = raw.pseudoReplies.nativeStyles; assert.deepEqual(styles.before, lastStyle);
      validateStyle(styles.measured, styles.before); validateStyle(styles.after, styles.measured); lastStyle = styles.after;
      nativeStyleMeasurement = Object.fromEntries(['styleCalls', 'propertyCalls', 'styleMs', 'propertyMs', 'otherStyleCalls', 'otherPropertyCalls']
        .map(key => [key, styles.measured[key] - styles.before[key]]));
      nativeStyleMeasurement.pseudos = Object.fromEntries(Object.entries(styles.measured.pseudos).map(([name, bucket]) =>
        [name, { calls: bucket.calls - (styles.before.pseudos[name]?.calls ?? 0), ms: bucket.ms - (styles.before.pseudos[name]?.ms ?? 0) }]));
    }
    result.steps.push({ n: check.n, id: check.id, callbackMs: raw.trace.callbackMs, synchronousMs: raw.trace.synchronousMs,
      calls: q.events.length, peak: stepPeak, syncQueryMs: syncMs, unionQueryMs: unionMs,
      nullResultWaitMs: distribution(nullWaits), typeResultWaitMs: distribution(typeWaits), nonempty,
      pendingAtObservedJobResult: q.measured.state.pending,
      lastSettlementBeforeObservedJobResultMs: intervals.length ? q.measured.at - intervals.reduce((max, interval) => Math.max(max, interval[1]), -Infinity) : null,
      inputOpcodes, sendOpcodes, measuredInputOpcodes: measured ? measuredInputOpcodes : null,
      measuredSendOpcodes: measured ? measuredSendOpcodes : null, nativeStyleMeasurement });
  }
  assert.equal(result.steps.length, 42); assert.deepEqual(p.pseudoQueryRestored, { ...last, owned: false, restored: true });
  if (p.profileNativeStyles) { assert.deepEqual(p.nativeStyleRestored, { ...lastStyle, owned: false, restored: true }); result.nativeStyles = lastStyle; }
  result.totals = last; result.batch = p.batchPseudoReplies; result.batchRenderAcks = !!p.batchRenderAcks; result.buildId = p.project.buildId; result.pids = p.pidsAfter;
  await verifyHashes(root, result.inputs); result.artifacts = await hashFiles(run.results, ['analyzer.mjs']); result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
finally {
  await writeFile(path.join(run.results, 'analysis.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ directory: run.results, state: result.state, steps: result.steps.length, error: result.error }));
}
