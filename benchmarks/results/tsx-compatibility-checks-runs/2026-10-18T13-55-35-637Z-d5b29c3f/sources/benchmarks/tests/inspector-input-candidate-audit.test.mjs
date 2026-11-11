import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { auditInspectorInputCandidate } from '../audit-inspector-input-candidate.mjs';

const source = new URL('../results/inspector-record-replay-runs/2026-10-17T04-30-58-363Z-eb550bad/probe.json', import.meta.url);
const fixture = () => JSON.parse(readFileSync(source));

test('candidate auditor accepts the complete sealed native run with exact restoration', () => {
  assert.deepEqual(auditInspectorInputCandidate(fixture()), {
    recordedInputs: 1, replayInputJobs: 1, completeBusinessJobs: 4, delayedCallbacks: 1,
    exactMethodsAndDescriptorsRestored: true, fullIDECompatibility: false, defaultPerformanceFixed: false,
  });
});

test('candidate auditor rejects a duplicate business input even when its final value is correct', () => {
  const p = fixture(), last = p.steps[3].polls.at(-1);
  last.business.jobs.push({ ...last.business.jobs[3], id: 4 });
  assert.throws(() => auditInspectorInputCandidate(p));
});

test('candidate auditor rejects extra SDK records and altered completed job prefixes', () => {
  for (const change of [
    p => p.steps[1].polls.at(-1).witness.messages.push(p.steps[1].polls.at(-1).witness.messages.at(-1)),
    p => { p.steps[2].polls[0].business.jobs[1].patch.inputValue = 'wrong'; },
    p => { p.recorded[1].value = undefined; },
  ]) {
    const p = fixture(); change(p); assert.throws(() => auditInspectorInputCandidate(p));
  }
});

test('candidate auditor rejects pending callbacks, failed exact restoration and changed process identity', () => {
  for (const change of [
    p => { p.inputCandidate.restored.timers = 1; },
    p => { p.inputCandidate.restored.originalDescriptors = false; },
    p => { p.messagesRestored.sendRestored = false; },
    p => { p.pidsAfter.view++; },
    p => { p.steps[4].complete = false; },
  ]) {
    const p = fixture(); change(p); assert.throws(() => auditInspectorInputCandidate(p));
  }
});

const routed = () => JSON.parse(readFileSync(new URL('../results/inspector-record-replay-runs/2026-10-17T06-19-53-018Z-097c0fc7/probe.json', import.meta.url)));

test('candidate auditor verifies real recording with the lightweight route still enabled', () => {
  const contract = auditInspectorInputCandidate(routed());
  assert.equal(contract.completeBusinessJobs, 4);
  assert.equal(contract.route.bindings, 6); assert(contract.route.skipped > 0);
  assert.equal(contract.route.exactReferencesRestored, true);
});

test('candidate auditor rejects route fallback during replay and counterfeit restoration counters', () => {
  for (const change of [
    p => { p.steps[3].polls[0].route.state.enabled = false; },
    p => { p.steps[3].polls[0].route.state.calls = 0; },
    p => { p.route.restored.exactReferencesRestored = false; },
    p => { p.route.restored.skipped++; },
  ]) {
    const p = routed(); change(p); assert.throws(() => auditInspectorInputCandidate(p));
  }
});
