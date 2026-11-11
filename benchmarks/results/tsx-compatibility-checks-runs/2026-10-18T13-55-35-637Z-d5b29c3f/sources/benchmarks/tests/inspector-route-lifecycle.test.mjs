import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { auditInspectorRouteLifecycle } from '../audit-inspector-route-lifecycle.mjs';

const source = new URL('../results/inspector-route-lifecycle-runs/2026-10-17T08-15-19-320Z-cdfe813c/probe.json', import.meta.url);
const fixture = () => JSON.parse(readFileSync(source));

test('lifecycle auditor accepts two actual documents with fresh bindings and controlled ownership loss', () => {
  assert.deepEqual(auditInspectorRouteLifecycle(fixture()), {
    documents: 2, freshBindings: 12, explicitRestoreBeforeNavigation: true,
    ownershipLossChecks: 2, automaticNavigationCleanup: false, stablePerformanceVerified: false,
  });
});

test('lifecycle auditor rejects preparation, missing navigation and a reused document', () => {
  for (const change of [
    p => { p.documents = []; },
    p => { p.navigationRequested = false; },
    p => { p.documents[1].engine.logical.pageId = p.documents[0].engine.logical.pageId; },
    p => { p.documents[1].document.url = p.documents[0].document.url; },
    p => { p.documents[1].discovery.scripts[0].sha256 = 'unknown-sdk'; },
  ]) {
    const p = fixture(); change(p); assert.throws(() => auditInspectorRouteLifecycle(p));
  }
});

test('lifecycle auditor rejects overwritten foreign state, active retained wrappers and incomplete cleanup', () => {
  for (const change of [
    p => { p.documents[1].ownership.foreignUntouched = false; },
    p => { p.documents[0].ownership.candidateRestoredForeignState = true; },
    p => { p.documents[1].ownership.retained.calls++; },
    p => { p.documents[0].ownership.ownedMutationRestored = false; },
    p => { p.documents[1].route.restored.exactReferencesRestored = false; },
    p => { p.documents[1].handlesReleased = false; },
    p => { p.documents[1].final.keys.push('retained-owner'); },
  ]) {
    const p = fixture(); change(p); assert.throws(() => auditInspectorRouteLifecycle(p));
  }
});

test('lifecycle auditor rejects an extra business job or a changed unrelated target', () => {
  for (const change of [
    p => { p.documents[1].polls.at(-1).business.jobs.push({ id: 1 }); },
    p => { p.documents[0].polls.at(-1).business.jobs[0].state = 'pending'; },
    p => { p.documents[0].pids.view++; },
    p => { p.targetsAfter.find(t => t.id === p.targetsBefore.find(t => !t.url.startsWith('devtools:')).id).pid++; },
  ]) {
    const p = fixture(); change(p); assert.throws(() => auditInspectorRouteLifecycle(p));
  }
});
