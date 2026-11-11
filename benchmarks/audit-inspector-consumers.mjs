import assert from 'node:assert/strict';
import { cp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { bindInspectorListenerEvent, groupInspectorListenerEvents } from './shared/inspector-listener-events.mjs';
import { assertInspectorConsumerTransport, auditInspectorPublicOperation, auditInspectorPublicSubmissions,
  inspectorPublicCasePatch } from './shared/inspector-public-consumer.mjs';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';
import { auditInspectorBoundedCase } from './shared/inspector-bounded-consumers.mjs';
import { inspectorRouteSources } from './experimental/inspector-route-environment.mjs';

const root = process.cwd(), source = path.relative(root, path.resolve(process.argv[2]));
const run = runPaths(root, 'inspector-consumers-audit'); await reserveRun(run);
const result = { state: 'running', source, legs: [], limits: 'Offline verification of captured installed-SDK consumers and fixture DOM, not independent live observation, complete IDE workflows, public runtime integration, stable performance or default enablement.' };
try {
  const p = JSON.parse(await readFile(source)), directory = path.dirname(source);
  const boundedRoute = p.boundedRoute === true; result.boundedRoute = boundedRoute;
  const scopedRoute = p.scopedRoute === true, cancellableReadiness = p.cancellableReadiness === true;
  result.scopedRoute = scopedRoute; result.cancellableReadiness = cancellableReadiness;
  if (scopedRoute) {
    assert(boundedRoute); assert.equal(p.environment.supported, true); assert.equal(p.environment.platform, 'darwin');
    assert.equal(p.environment.framework, p.legacy ? 'exparser' : 'glass-easel');
    assert.deepEqual(p.environment.hashes, inspectorRouteSources);
    assert(Object.hasOwn(p.inputs, 'benchmarks/experimental/inspector-route-environment.mjs'));
  }
  if (cancellableReadiness) {
    assert(p.nativeReadiness); assert(Object.hasOwn(p.inputs, 'benchmarks/experimental/inspector-cancellable-readiness.mjs'));
  }
  if (boundedRoute) { assert(p.publicRuntime); assert(!p.reuseSource);
    for (const file of ['benchmarks/experimental/inspector-pc13-route.mjs', 'benchmarks/inspector-pc13-consumer-probe.mjs'])
      assert(Object.hasOwn(p.inputs, file)); }
  assert.equal(p.state, 'complete'); assert.deepEqual(p.exceptions, []);
  if (p.publicRuntime) {
    assert.equal(p.publicRuntime, true); assert(!p.reuseSource);
    assert.equal(p.businessTransport, 'automator-page-callMethod-json-string');
    result.publicRuntime = auditInspectorPublicSubmissions(p.submissions);
    assert(Object.hasOwn(p.inputs, 'benchmarks/wechat/inspector-public-consumer.mjs'));
  }
  assert.equal(p.engine.logical.framework, p.legacy ? 'exparser' : 'glass-easel');
  assert.equal(p.engine.nativeView.framework, p.engine.logical.framework);
  assert(['full', 'non-ib'].includes(p.coverage));
  const excluded = ['ib-select-on', 'ib-enabled-style', 'ib-select-off', 'ib-extend-on', 'ib-extend-off'];
  assert.deepEqual(p.excluded, p.coverage === 'non-ib' ? excluded : []);
  result.coverage = p.coverage; result.excluded = p.excluded;
  if (p.nativeReadiness !== undefined) assert.equal(typeof p.nativeReadiness, 'boolean');
  result.nativeReadiness = p.nativeReadiness === true;
  if (p.ibService !== undefined) assert.equal(typeof p.ibService, 'boolean');
  result.ibService = p.ibService === true;
  if (p.ibService) {
    assert.equal(p.coverage, 'full');
    assert.deepEqual(p.ibServiceContract, { attribute: 'data-ib-structured-id', nodeId: 'body',
      events: { HOVER_NODE: 'hovernode', SELECT_NODE: 'selectnode', UNSELECT_NODE: 'unselectnode', UNHOVER_NODE: 'unhovernode' } });
    assert.deepEqual(p.initialIBService, { selectedId: '', selectedBody: false, selectedNodes: [],
      hoveredId: '', hoveredBody: false, bodyKey: null, overlayAttached: false });
    assert.deepEqual(p.final.ibService, p.initialIBService);
  }
  if (p.nativeReadiness) {
    assert.equal(p.coverage, 'full'); assert.equal(p.legacy, false);
    assert.deepEqual(p.readinessContract, {
      receiver: 'Je.onRecv((t=>{a(),et.task((function*(){try{for(var i=0;i<t.length;i+=1)yield e(t[i]);wx.triggerPageReRender()}',
      event: 'document.dispatchEvent(new CustomEvent("pageReRender",{}))',
      root: '"BODY"===e.tagName&&(window.__DOMTree__=e.__wxElement)',
    });
    const context = JSON.parse(await readFile(path.join(directory, 'sources', p.routeSource)));
    const capture = JSON.parse(await readFile(path.join(directory, 'sources', context.source)));
    const webview = capture.runtimeSources.find(s => s.url.includes('/__dev__/WAWebview.js?'));
    const code = await readFile(path.join(directory, 'sources', webview.file), 'utf8');
    for (const snippet of Object.values(p.readinessContract)) assert(code.includes(snippet));
  }
  const injectedBinding = p.bindingProtocol === 'injected-publish-before-business';
  if (p.bindingProtocol !== undefined) assert(injectedBinding);
  assert.equal(p.submissions.length, (p.coverage === 'non-ib' ? 12 : 15) + (injectedBinding ? 0 : 3));
  await verifyHashes(path.join(directory, 'sources'), p.inputs); await verifyHashes(directory, p.artifacts);
  let submissionBase = 0;
  if (p.reuseSource) {
    assert(Object.hasOwn(p.inputs, p.reuseSource));
    const previous = JSON.parse(await readFile(path.join(directory, 'sources', p.reuseSource)));
    assert.equal(previous.state, 'complete'); assert.equal(previous.port, p.port);
    assert(!previous.reuseSource, 'Only one reconnect to a fresh completed fixture is supported');
    assert.equal(previous.project.project, p.project.project); assert.equal(previous.project.buildId, p.project.buildId);
    assert.deepEqual(previous.project.projectHashes, p.project.projectHashes);
    assert(previous.handlesReleased && previous.finalDebuggerDisabled && previous.sinkRemoved);
    assert.equal(previous.final.rows.length, 0); assert.deepEqual(previous.exceptions, []);
    assert(previous.legs.every(l => l.restored.restored && l.restored.activeCalls === 0));
    assert.deepEqual(previous.pidsAfter, p.pidsBefore);
    assert(previous.submissions.length > 0);
    const previousBase = previous.submissions[0].id;
    assert(Number.isSafeInteger(previousBase) && previousBase >= 0);
    assert.equal(previousBase, 0);
    for (const [index, submission] of previous.submissions.entries()) {
      assert.equal(submission.id, previousBase + index);
      assert(submission.polls.length > 0);
      assert(submission.polls.every(poll => poll.id === submission.id && ['submitted', 'pending', 'complete'].includes(poll.state)));
      assert.equal(submission.polls.at(-1).state, 'complete');
    }
    submissionBase = previous.submissions.at(-1).id + 1;
  }
  result.submissionBase = submissionBase;
  for (const [index, submission] of p.submissions.entries()) {
    const id = submissionBase + index;
    assert.equal(submission.id, id); assert(submission.polls.length > 0);
    assert(submission.polls.every(poll => poll.id === id && ['submitted', 'pending', 'complete'].includes(poll.state)));
    assert.equal(submission.polls.at(-1).state, 'complete');
  }
  await verifyHashes(path.join(directory, 'artifacts'), p.project.projectHashes);
  assert.equal(p.runtime.sdk.sha256, 'a24f76aae046edfa52ada63ce7805ef2497d6f9ec88941456483a3c971da331b');
  assert.equal(p.runtime.preload.sha256, 'a86494e7ef6657f0624424eaff0384b8b1ef93df87ef7e68e17d0b895996203b');
  assert.equal(p.runtime.webviewSha256, 'e804cf9f7e53df29a1ab88b133fc401434e8f52805b533a97add505db52b2721');
  assert.equal(p.discovery.scripts.length, 3); assert(p.discovery.disabled && p.discovery.disposed);
  assert.deepEqual(p.pidsAfter, p.pidsBefore); assert(Object.values(p.pidsBefore).every(v => v > 0));
  assert.equal(p.handlesReleased, true); assert.equal(p.finalDebuggerDisabled, true); assert.equal(p.sinkRemoved, true);
  assert.deepEqual(p.bridgeCleanup, [{ method: 'on', absent: true }, { method: 'subscribe', absent: true }]);
  assert.equal(p.final.rows.length, 0); assert.equal(p.final.recorder, p.initial.recorder); assert.deepEqual(p.final.ib, p.initial.ib);
  assert.deepEqual(p.legs.map(l => l.routed), [false, true, false]);
  const expectedGuards = [
    { AUTO_TEST_CALLBACK: 'autoTest.callback' }, { TRIGGER_ON_EVENT: 'PC8' }, { APPSERVICE_PUBLISH: 'PC13' },
    { IB_SETUP_SELECT_MODE: 'PC11', IB_SETUP_SELECT_EXTEND: 'PC12', IBSERVICE_PUBLISH: 'PC10' },
    { RESET: 'PC14' }, { STOP_PULLDOWN_REFRESH: 'PC2', START_PULLDOWN_REFRESH: 'PC3', SET_BACKGROUND_COLOR: 'PC4', SET_BACKGROUND_TEXT_STYLE: 'PC5' },
  ];
  const expected = [
    ['dynamic-style', 'PC13'], ['leaf-style', 'PC13'], ['reorder-show', 'PC13'], ['event', 'PC8'],
    ['publish-extra-shape', 'PC13'], ['background-color', 'PC4'], ['background-light', 'PC5'],
    ['pull-start', 'PC3'], ['pull-stop', 'PC2'], ['auto-assert-on', 'autoTest.changeAssertMode'],
    ['auto-assert-off', 'autoTest.changeAssertMode'], ['ib-select-on', 'PC11'], ['ib-enabled-style', 'PC13'],
    ['ib-select-off', 'PC11'], ['ib-extend-on', 'PC12'], ['ib-extend-off', 'PC12'],
    ['background-restore', 'PC4'], ['text-style-restore', 'PC5'], ['clear', 'PC13'],
  ].filter(([id]) => !p.excluded.includes(id));
  if (p.ibService) {
    expected.splice(expected.findIndex(([id]) => id === 'ib-select-on'), 0, ['ib-service-disabled', 'PC10']);
    expected.splice(expected.findIndex(([id]) => id === 'ib-enabled-style'), 0,
      ...['hover', 'select', 'unselect', 'unhover'].map(name => ['ib-service-' + name, 'PC10']));
  }
  if (boundedRoute) {
    expected.push(...expected.splice(expected.findIndex(([id]) => id === 'publish-extra-shape'), 1),
      ['publish-after-fallback', 'PC13']);
  }
  const readArtifact = async file => {
    assert(Object.hasOwn(p.artifacts, file)); return JSON.parse(await readFile(path.join(directory, file)));
  };
  let publicSubmissionIndex = 0;
  for (const leg of p.legs) {
    if (p.nativeReadiness) {
      assert.equal(leg.originalReadiness, 'pending'); assert.equal(leg.originalReadinessAfter, 'pending');
      for (const marker of [leg.readinessInstalled, leg.readinessAfterBinding]) {
        assert.equal(marker.ready, false); assert.equal(marker.events, 0); assert.equal(marker.ignored, 0);
        assert.equal(marker.attached, true); assert.equal(marker.restored, false); assert.equal(marker.signal, null);
        assert.equal(marker.originalPromiseRestored, cancellableReadiness); assert.equal(marker.originalResolverUnchanged, true);
        assert.equal(marker.armed, false); assert.equal(marker.armedAt, null);
        assert(Number.isInteger(marker.unarmedEvents) && marker.unarmedEvents >= 0);
      }
      const armed = leg.readinessArmed;
      assert.equal(armed.armed, true); assert.equal(armed.ready, false); assert.equal(armed.events, 0);
      assert.equal(armed.attached, true); assert.equal(armed.signal, null); assert(Number.isFinite(armed.armedAt));
      assert(armed.unarmedEvents >= leg.readinessAfterBinding.unarmedEvents);
      const restored = leg.readinessRestored;
      assert(restored.restored && restored.originalPromiseRestored && restored.originalResolverUnchanged && restored.keyAbsent);
      assert.equal(restored.attached, false); assert.equal(restored.ready, true); assert.equal(restored.events, 1);
      if (cancellableReadiness) {
        const cancelled = leg.cancelledReadiness;
        assert.equal(cancelled.pending.pending, 1); assert.equal(cancelled.pending.active, 0);
        assert.equal(cancelled.pending.originalPromiseUnchanged, true);
        assert.equal(cancelled.restored.cancelled, 1); assert.equal(cancelled.restored.completed, 0);
        assert.equal(cancelled.restored.pending, 0); assert.equal(cancelled.restored.active, 0);
        assert.equal(cancelled.restored.originalPromiseUnchanged, true); assert.equal(cancelled.restored.restored, true);
        assert.equal(cancelled.restored.attached, false); assert.equal(cancelled.restored.failed, 0);
        for (const key of ['enabled', 'extend', 'select']) assert.equal(cancelled[key], false);
        assert.equal(restored.completed, 4); assert.equal(restored.pending, 0); assert.equal(restored.active, 0);
        assert.equal(restored.failed, 0); assert.equal(restored.cleanupFailed, false);
      }
    }
    if (p.bindingProtocol !== undefined) {
      assert.equal(leg.bindingOperation.command, 'PC13'); assert.equal(leg.bindingOperation.handlerAbsent, true);
      assert.equal(leg.bindingOperation.dispatched, true);
    }
    assert.deepEqual(leg.cases.map(c => [c.id, expected.find(([id]) => id === c.id)?.[1]]), expected);
    const binding = await readArtifact(`leg-${leg.index}-binding.json`);
    assert.deepEqual(binding.start, leg.bindingStart); assert.deepEqual(binding.binding, leg.binding);
    assert(binding.start.started && binding.start.initialDebuggerDisabled && binding.start.sourceMatched);
    assert.deepEqual(binding.binding.errors, []); assert.equal(binding.binding.events.length, 6);
    assert(binding.binding.cleanup.debuggerRestoredDisabled && binding.binding.cleanup.subscriptionDisposed && binding.binding.cleanup.page.keyAbsent);
    assert.deepEqual(binding.binding.cleanup.page.seen, Array(6).fill(true));
    assert(binding.binding.breakpoints.every(b => b.removed));
    const owner = binding.binding.events[0].wrapper.owner, origin = binding.start.page.timeOrigin;
    if (injectedBinding) assert.equal(leg.bindingOperation.topic, owner + '-binding-topic-' + leg.index);
    const rebuilt = binding.binding.events.map(e => bindInspectorListenerEvent(binding.events, e, owner, origin));
    assert.deepEqual(rebuilt, leg.bindings); assert.deepEqual(rebuilt, binding.bindings);
    assert.equal(new Set(rebuilt.map(e => e.slot)).size, 6);
    for (const event of binding.binding.events) {
      assert.deepEqual(event.sdk.guards, expectedGuards[event.callbackIndex]);
      if (event.callbackIndex === 0) {
        assert.equal(event.sdk.tableMatch, false);
        assert.deepEqual(event.sdk.tableKeys, ['autoTest.startRecord', 'autoTest.stopRecord', 'autoTest.replayRecord', 'autoTest.changeAssertMode', 'autoTest.startReplay']);
      }
      if (event.callbackIndex === 3) assert.deepEqual(event.sdk.ibEnabled, { own: true, data: true, type: 'boolean' });
    }
    const forward = rebuilt.find(e => e.callbackIndex === 2).slot;
    if (boundedRoute) {
      assert.equal(leg.boundReferencesMatched, true);
      assert.equal(leg.bindingRestored.restored, true); assert.equal(leg.bindingRestored.calls, binding.events.length);
      assert.equal(leg.bindingRestored.skipped, 0); assert.equal(leg.bindingRestored.failures, 0);
      assert.equal(leg.activation.state.enabled, leg.routed); assert.equal(leg.activation.state.calls, 0);
      assert.equal(leg.activation.state.reason, leg.routed ? null : 'disabled');
      if (leg.routed) assert.equal(leg.activation.state.publisherSlot, forward);
    }
    let boundedPrevious = boundedRoute ? leg.activation.state : null;
    const all = [...binding.events], states = {};
    const aRow = { key: 'a', text: 'alpha', color: 'rgb(170, 187, 204)', height: '31px' };
    const bRow = { key: 'b', text: 'beta', color: 'rgb(17, 34, 51)', height: '37px' };
    const changedRow = { ...aRow, text: 'changed', height: '43px' };
    let expectedRows = [];
    let groups = 0, skipped = 0;
    let completedIB = 0;
    for (const c of leg.cases) {
      const a = await readArtifact(c.file), gs = groupInspectorListenerEvents(a.events);
      if (p.nativeReadiness) {
        const ready = a.readiness;
        assert.equal(ready.ready, true); assert.equal(ready.events, 1); assert.equal(ready.ignored, 0);
        assert.equal(ready.attached, cancellableReadiness); assert.equal(ready.restored, false);
        assert.equal(ready.originalResolverUnchanged, true); assert.equal(ready.originalPromiseRestored, cancellableReadiness);
        assert.equal(ready.signal.name, 'pageReRender'); assert.equal(ready.signal.connected, true); assert.equal(ready.signal.tag, 'BODY');
        assert(Number.isFinite(ready.signal.at));
        assert.equal(ready.armed, true); assert.equal(ready.armedAt, leg.readinessArmed.armedAt);
        assert.equal(ready.unarmedEvents, leg.readinessArmed.unarmedEvents);
        assert(ready.signal.at >= ready.armedAt);
        if (c.id === 'dynamic-style') {
          assert(ready.armedAt >= a.before.at);
          assert(ready.signal.at >= a.before.at && ready.signal.at <= a.after.at);
        }
        else if (!cancellableReadiness) assert.deepEqual(ready, (await readArtifact(leg.cases[0].file)).readiness);
        else assert.deepEqual(ready.signal, (await readArtifact(leg.cases[0].file)).readiness.signal);
        if (cancellableReadiness) {
          if (['ib-select-on', 'ib-select-off', 'ib-extend-on', 'ib-extend-off'].includes(c.id)) completedIB++;
          assert.equal(ready.completed, completedIB); assert.equal(ready.queued, completedIB);
          assert.equal(ready.cancelled, 0); assert.equal(ready.pending, 0); assert.equal(ready.active, 0);
          assert.equal(ready.failed, 0); assert.equal(ready.originalPromiseUnchanged, true);
        }
      }
      if (c.id === 'dynamic-style') expectedRows = [aRow, bRow];
      if (c.id === 'leaf-style') expectedRows = [changedRow, bRow];
      if (c.id === 'reorder-show') expectedRows = [bRow, changedRow];
      if (c.id === 'clear') expectedRows = [];
      assert.deepEqual(a.state.rows, expectedRows, c.id + ': complete row projection');
      if (p.validationProtocol !== undefined) {
        assert.equal(p.validationProtocol, 'complete-row-projection'); assertInspectorConsumerTransport(p);
        assert.deepEqual(a.expectedRows, expectedRows);
      }
      if (p.publicRuntime && inspectorPublicCasePatch(c.id)) {
        auditInspectorPublicOperation(p.submissions[publicSubmissionIndex], publicSubmissionIndex, c.id, a.operation);
        publicSubmissionIndex++;
      }
      if (boundedRoute) boundedPrevious = auditInspectorBoundedCase(leg, c, a,
        expected.find(([id]) => id === c.id)[1], boundedPrevious);
      else {
      assert.equal(gs.length, c.groups); assert(gs.length > 0);
      assert.deepEqual([...new Set(gs.map(g => g[0].shape.command))], c.commands);
      assert(c.commands.includes(expected.find(([id]) => id === c.id)[1]));
      for (const marker of [a.before, a.after]) {
        assert.equal(marker.state.owned, true); assert.equal(marker.state.failures, 0); assert.equal(marker.state.activeCalls, 0);
      }
      for (const g of gs) for (const event of g) {
        assert.equal(event.owner, owner); assert.equal(event.argc, 2); assert(!event.threw && !event.observationError);
        const shouldSkip = leg.routed && event.eligible && event.slot !== forward;
        assert.equal(event.skipped, shouldSkip); assert.equal(event.routeSlot, leg.routed ? forward : null);
        if (event.eligible) assert.equal(g[0].shape.command, 'PC13');
      }
      }
      if (c.id === 'publish-extra-shape') {
        if (!boundedRoute) {
        const target = gs.filter(g => g[0].shape.keys.includes('extra')); assert.equal(target.length, 1);
        assert.equal(target[0][0].shape.command, 'PC13'); assert(target[0].every(e => !e.eligible && !e.skipped));
        }
        assert.equal(a.operation.publishes.length, boundedRoute ? leg.index * 2 + 1 : leg.index + 1);
        assert.deepEqual(a.operation.publishes.at(-1).data, { value: leg.index });
      }
      if (c.id === 'publish-after-fallback') {
        assert.equal(a.operation.publishes.length, leg.index * 2 + 2);
        assert.deepEqual(a.operation.publishes.at(-1).data, { value: leg.index, afterFallback: true });
      }
      if (c.id === 'event') {
        assert.equal(a.operation.events.length, leg.index + 1); assert.deepEqual(a.operation.events.at(-1).data, { value: leg.index });
      }
      if (p.ibService && c.id.startsWith('ib-service-')) {
        assert.equal(a.operation, true); assert.equal(c.skipped, 0);
        if (!boundedRoute) { assert.deepEqual(c.commands, ['PC10']); assert.equal(gs.length, 1); assert.equal(a.events.length, 6); }
        if (c.id === 'ib-service-disabled') {
          assert.equal(a.state.ib.enabled, false); assert.deepEqual(a.state.ibService, p.initialIBService);
        } else {
          assert(a.state.ib.enabled && a.state.ib.select && a.state.ibService.overlayAttached);
          assert.equal(a.state.ibService.bodyKey, 'body');
          const stage = c.id.slice('ib-service-'.length), state = a.state.ibService;
          assert.equal(state.hoveredId, stage === 'unhover' ? '' : 'body');
          assert.equal(state.hoveredBody, stage !== 'unhover');
          assert.equal(state.selectedId, stage === 'select' ? 'body' : '');
          assert.equal(state.selectedBody, stage === 'select');
          assert.deepEqual(state.selectedNodes, stage === 'select' ? [{ nodeId: 'body', nodeIndex: 0 }] : []);
        }
      }
      assert.equal(a.events.filter(e => e.skipped).length, c.skipped);
      groups += gs.length; skipped += c.skipped; all.push(...a.events); states[c.id] = a.state;
    }
    if (boundedRoute) {
      assert.equal(leg.restored.exactReferencesRestored, true);
      for (const [key, value] of Object.entries(boundedPrevious)) {
        if (scopedRoute && ['scopeReason', 'attached'].includes(key)) continue;
        assert.deepEqual(leg.restored[key], value);
      }
      if (scopedRoute) {
        assert.equal(leg.restored.attached, false); assert.equal(leg.restored.cleanupFailed ?? false, false);
        const cancelled = leg.scopeCancellation;
        assert.equal(cancelled.before.enabled, true); assert.equal(cancelled.before.attached, true);
        assert.equal(cancelled.after.enabled, false); assert.equal(cancelled.after.restored, true);
        assert.equal(cancelled.after.scopeReason, 'cancelled'); assert.equal(cancelled.after.attached, false);
        assert.equal(cancelled.after.cleanupFailed, false); assert.equal(cancelled.exactReferencesRestored, true);
      }
      assert.equal(leg.restored.restored, true); assert.equal(leg.restored.listeners, 6);
      assert.equal(leg.restored.commandCount, p.acquisition.initial.size);
      assert.deepEqual(leg.pidsAfter, p.pidsBefore);
      assert.equal(leg.restored.enabled, false); assert.equal(leg.restored.failures, 0);
      if (leg.routed) assert(leg.restored.skipped > 0);
    } else {
    for (let i = 0; i < all.length; i++) assert.equal(all[i].id, i + 1, 'All calls must be archived once');
    assert.equal(leg.restored.calls, all.length); assert.equal(leg.restored.originalCalls, all.length - skipped);
    assert.equal(leg.restored.skipped, skipped); assert.equal(leg.restored.restored, true); assert.equal(leg.restored.failures, 0);
    assert.equal(leg.restored.activeCalls, 0); assert.equal(leg.restored.listeners, 6); assert.equal(leg.restored.commandCount, p.acquisition.initial.size);
    assert.deepEqual(leg.pidsAfter, p.pidsBefore);
    if (leg.routed) { assert(skipped > 0); assert.equal(leg.activation.activeCalls, 0); assert.equal(leg.activation.activation.calls, binding.events.at(-1).id); }
    else assert.equal(skipped, 0);
    }
    const s = states['dynamic-style'];
    assert.equal(s.text, 'styled'); assert.equal(s.color, 'rgb(101, 67, 33)'); assert.equal(s.width, '123px');
    assert.equal(s.background, 'rgb(200, 220, 240)'); assert.equal(s.rows.length, 2);
    assert.equal(s.rows[0].color, 'rgb(170, 187, 204)'); assert.equal(s.rows[1].height, '37px');
    assert.equal(states['leaf-style'].rows[0].height, '43px'); assert.equal(states['leaf-style'].rows[0].text, 'changed');
    assert.equal(states['leaf-style'].conditional, null); assert.equal(states['reorder-show'].conditional, 'rebuilt');
    assert.deepEqual(states['reorder-show'].rows.map(r => r.key), ['b', 'a']);
    assert.equal(states['background-color'].pullBackground, 'rgb(36, 104, 172)'); assert(states['background-light'].pullImage.startsWith('url('));
    assert.equal(states['pull-start'].pullMargin, '50px'); assert.equal(states['pull-stop'].pullMargin, '0px');
    assert.equal(states['auto-assert-on'].recorder, 'selector'); assert.equal(states['auto-assert-off'].recorder, p.initial.recorder);
    if (p.coverage === 'full') {
    assert.equal(states['ib-select-on'].ib.enabled, true); assert.equal(states['ib-select-on'].ib.select, true);
    assert.equal(states['ib-enabled-style'].ib.enabled, true); assert.equal(states['ib-enabled-style'].color, 'rgb(171, 205, 239)');
    assert.equal(states['ib-enabled-style'].width, '147px'); assert.equal(states['ib-select-off'].ib.enabled, false);
    assert.equal(states['ib-extend-on'].ib.enabled, true); assert.equal(states['ib-extend-on'].ib.extend, true);
    assert.equal(states['ib-extend-off'].ib.enabled, false); assert.equal(states['ib-extend-off'].ib.extend, false);
    } else for (const state of Object.values(states)) assert.deepEqual(state.ib, p.initial.ib);
    assert.equal(states['background-restore'].pullBackground, 'rgb(255, 255, 255)');
    assert.equal(states.clear.rows.length, 0); assert.equal(states.clear.text, 'initial');
    result.legs.push({ routed: leg.routed, cases: leg.cases.length,
      calls: boundedRoute ? leg.restored.calls : all.length, groups,
      skipped: boundedRoute ? leg.restored.skipped : skipped, states });
  }
  if (p.publicRuntime) assert.equal(publicSubmissionIndex, p.submissions.length);
  // Compare observable consumer/DOM results, excluding cumulative callback evidence.
  for (const leg of result.legs.slice(1)) assert.deepEqual(leg.states, result.legs[0].states);
  const script = 'benchmarks/audit-inspector-consumers.mjs';
  result.inputs = await hashFiles(root, [source, script, 'benchmarks/shared/inspector-listener-events.mjs',
    'benchmarks/experimental/inspector-route-environment.mjs',
    'benchmarks/shared/inspector-public-consumer.mjs', 'benchmarks/shared/inspector-bounded-consumers.mjs', 'benchmarks/shared/evidence.mjs']);
  await cp(script, path.join(run.results, 'audit.mjs'), { errorOnExist: true });
  result.artifacts = await hashFiles(run.results, ['audit.mjs']); result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
finally { await writeFile(path.join(run.results, 'audit.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ directory: run.results, state: result.state,
    legs: result.legs.map(({ states, ...leg }) => leg), error: result.error })); }
