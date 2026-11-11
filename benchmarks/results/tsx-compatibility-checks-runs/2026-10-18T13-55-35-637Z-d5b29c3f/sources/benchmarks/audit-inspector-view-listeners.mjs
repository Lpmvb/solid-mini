import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';
import { groupInspectorListenerEvents } from './shared/inspector-listener-events.mjs';

const root = process.cwd(), sources = process.argv.slice(2).map(f => path.relative(root, path.resolve(f)));
assert.equal(sources.length, 2, 'Pass completed probe and its independent business audit');
const [source, businessSource] = sources, run = runPaths(root, 'inspector-view-listener-audit'); await reserveRun(run);
const result = { state: 'running', source, businessSource, operations: [], payloads: [],
  limits: 'Offline integrity, six-slot ordering, exact payload association, timings and owned-restoration audit. Durations include native bridge and original consumer work. Observation/capture overhead and reused scene history prevent stable benchmark claims. Static callback routes do not bind runtime slot identity.' };
const json = async f => JSON.parse(await readFile(f));
try {
  const script = 'benchmarks/audit-inspector-view-listeners.mjs';
  result.inputs = await hashFiles(root, [...sources, script, 'benchmarks/shared/evidence.mjs', 'benchmarks/shared/inspector-listener-events.mjs']);
  await cp(script, path.join(run.results, 'auditor.mjs'), { errorOnExist: true });
  const p = await json(source), b = await json(businessSource), dir = path.dirname(source);
  assert.equal(p.state, 'complete'); assert(p.viewListenerSource);
  assert.equal(b.state, 'complete'); assert.equal(b.source, source); assert.equal(b.replay.length, 42);
  await verifyHashes(root, b.inputs); await verifyHashes(path.dirname(businessSource), b.artifacts);
  await verifyHashes(path.join(dir, 'sources'), p.inputs);
  await verifyHashes(dir, p.artifacts); await verifyHashes(dir, p.checkpointArtifacts);
  assert.deepEqual(p.pidsBefore, p.pidsAfter); assert.deepEqual(p.exceptions, []); assert.deepEqual(p.recoveries, []);
  const a = p.viewListenerAcquisition; assert.deepEqual(a.errors, []);
  assert.equal(a.initial.exists, false); assert.equal(a.initial.cmd, p.viewListenerConfig.cmd);
  assert.equal(a.initialDebuggerDisabled, true); assert.equal(a.sourceMatched, true);
  for (const key of ['breakpointRemoved', 'debuggerRestoredDisabled', 'subscriptionDisposed', 'callbackReleased']) assert.equal(a.cleanup[key], true);
  assert.equal(a.cleanup.page.keyAbsent, true); assert.equal(a.cleanup.page.rows, 0);
  assert.equal(a.cleanup.service.keyAbsent, true); assert.equal(a.cleanup.service.size, a.initial.size);
  assert.equal(p.viewListenerInstalled.calls, 0); assert.equal(p.viewListenerRestored.restored, true);
  assert.equal(p.viewListenerInstalled.activeCalls, 0); assert.equal(p.viewListenerRestored.activeCalls, 0);
  assert.equal(p.viewListenerRestored.listeners, 6); assert.equal(p.viewListenerRestored.commandCount, a.initial.size);
  assert.equal(p.viewListenerRestored.failures, 0); assert.equal(p.viewListenerHandlesReleased, true);
  assert.equal(p.viewListenerFinalDebuggerDisabled, true); assert.equal(p.restored.restored, true);
  let next = 1, skipped = 0;
  const routing = p.pc13RoutingSource ? p.pc13RoutingActivated : null;
  if (routing) {
    assert.equal(routing.activeCalls, 0);
    assert.equal(routing.owned, true); assert.equal(routing.skipped, 0);
    const forward = p.listenerSlotBindings.find(b => b.callbackIndex === 2);
    assert.equal(forward.wrapperVisible, true); assert.equal(forward.sdk.guards.APPSERVICE_PUBLISH, 'PC13');
    assert.equal(routing.routeSlot, forward.slot);
    assert.equal(routing.activation.calls, routing.calls); assert.equal(routing.activation.calls % 6, 0);
    assert.equal(p.listenerBindings.cleanup.debuggerRestoredDisabled, true);
    result.routing = routing;
  }
  function inspect(events) {
    for (const e of events) assert.equal(e.id, next++);
    for (const group of groupInspectorListenerEvents(events)) {
      for (const [slot, e] of group.entries()) {
        assert.equal(e.slot, slot); assert.equal(e.argc, 2);
        assert.equal(e.payloadId, group[0].payloadId); assert(Number.isInteger(e.payloadId));
        assert(Number.isFinite(e.at) && Number.isFinite(e.end) && e.end >= e.at);
        assert(!e.threw && !e.observationError);
        if (Object.hasOwn(e, 'routeSlot')) {
          assert.equal(e.owner, p.viewListenerConfig.group);
          const slot = routing && e.id > routing.activation.calls ? routing.routeSlot : null;
          assert.equal(e.routeSlot, slot); assert.equal(typeof e.eligible, 'boolean');
          assert.equal(e.skipped, slot !== null && e.eligible && e.slot !== slot);
          if (e.eligible) assert.equal(group[0].shape.command, 'PC13');
          if (e.skipped) skipped++;
        } else assert.equal(routing, null, 'Routed events require explicit forwarding evidence');
        if (slot) assert(e.at >= group[slot - 1].end);
        if (e.payloadJSON) {
          assert.equal(slot, 0); assert(e.shape.arrays.some(a => a.length >= 100000));
          const payload = JSON.parse(e.payloadJSON); assert.equal(payload.command, e.shape.command);
          const file = `payload-${e.id}.json`; result.payloads.push({ file, event: e.id, command: payload.command,
            bytes: Buffer.byteLength(e.payloadJSON), sha256: createHash('sha256').update(e.payloadJSON).digest('hex'), shape: e.shape });
        }
      }
    }
  }
  for (const check of p.checks) {
    const raw = await json(path.join(dir, check.file)), q = raw.viewListeners;
    assert.equal(q.state.owned, true); assert.equal(q.state.failures, 0);
    for (const state of [q.state, q.before.state, q.measured.state]) assert.equal(state.activeCalls, 0);
    assert(q.before.state.calls <= q.measured.state.calls && q.measured.state.calls <= q.state.calls);
    const checkpoint = p.checkpoints.find(c => c.n === check.n && c.id === check.id && c.label === 'view-listener-events');
    assert(checkpoint); assert.deepEqual(await json(path.join(dir, checkpoint.file)), q);
    inspect(q.events);
    for (const e of q.events.filter(e => e.payloadJSON)) await writeFile(path.join(run.results, `payload-${e.id}.json`), e.payloadJSON, { flag: 'wx' });
    const measured = q.events.filter(e => e.id > q.before.state.calls && e.id <= q.measured.state.calls);
    assert.equal(measured.length, q.measured.state.calls - q.before.state.calls);
    const commands = {};
    for (const group of groupInspectorListenerEvents(measured)) {
      const command = group[0].shape.command ?? '<unknown>', entry = commands[command] ??= { messages: 0, slotMs: Array(6).fill(0), observationMs: 0, largestArray: 0, skipped: 0, originalCalls: 0 };
      entry.messages++; entry.observationMs += group[0].observationMs;
      for (const e of group) {
        entry.slotMs[e.slot] += e.end - e.at;
        if (e.skipped) entry.skipped++; else entry.originalCalls++;
      }
      entry.largestArray = Math.max(entry.largestArray, ...group[0].shape.arrays.map(a => a.length));
    }
    result.operations.push({ n: check.n, id: check.id, callbackMs: check.callbackMs, calls: measured.length,
      commands, allSlotMs: Object.values(commands).reduce((s, e) => s + e.slotMs.reduce((a,b) => a+b, 0), 0) });
  }
  inspect(p.viewListenerTail); assert.equal(next - 1, p.viewListenerRestored.calls);
  if (Object.hasOwn(p.viewListenerRestored, 'skipped')) {
    assert.equal(p.viewListenerRestored.skipped, skipped);
    assert.equal(p.viewListenerRestored.originalCalls, next - 1 - skipped);
    assert.equal(p.viewListenerRestored.routeSlot, routing?.routeSlot ?? null);
    assert.deepEqual(p.viewListenerRestored.activation, routing?.activation ?? null);
  }
  assert.equal(result.payloads.length, 1); assert.equal(p.viewListenerRestored.captured, true);
  result.calls = next - 1; result.skipped = skipped; result.originalCalls = result.calls - skipped;
  await verifyHashes(root, result.inputs);
  result.artifacts = await hashFiles(run.results, ['auditor.mjs', ...result.payloads.map(e => e.file)]);
  result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
await writeFile(path.join(run.results, 'audit.json'), JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify({ directory: run.results, state: result.state, calls: result.calls, payloads: result.payloads,
  large: result.operations.filter(o => o.n === 5000 && ['install', 'show'].includes(o.id)), error: result.error }));
