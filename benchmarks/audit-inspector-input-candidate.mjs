import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import vm from 'node:vm';
import automator from 'miniprogram-automator';
import { bounded } from './wechat-appservice.mjs';
import { verifyWeChatBuild } from './shared/wechat-evidence.mjs';
import { auditInspectorRecordRoute } from './inspector-record-route.mjs';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const commands = state => state.messages.map(m => m.args.at(-1))
  .filter(m => m.command === 'autoTest.command').map(m => m.data);
const callbacks = state => state.messages.map(m => m.args.at(-1))
  .filter(m => m.command === 'autoTest.callback').map(m => m.data);
const expectedJobs = [
  { id: 0, state: 'complete', type: 'tap', target: 'record-tap', patch: { tapCount: 1 } },
  { id: 1, state: 'complete', type: 'input', target: 'record-input', patch: { inputValue: 'recorded-value' } },
  { id: 2, state: 'complete', type: 'tap', target: 'record-tap', patch: { tapCount: 2 } },
  { id: 3, state: 'complete', type: 'input', target: 'record-input', patch: { inputValue: 'recorded-value' } },
];

export function auditInspectorInputCandidate(p) {
  assert.equal(p.state, 'complete'); assert.equal(p.pending, undefined);
  assert.equal(p.engine.logical.framework, 'exparser'); assert.equal(p.engine.nativeView.framework, 'exparser');
  assert.deepEqual(p.initialBusiness, { jobs: [], data: { tapCount: 0, inputValue: '', __webviewId__: p.engine.logical.pageId } });
  assert(!p.initial.patched && !p.initial.stopped && !p.initial.assertMode);
  assert.deepEqual(p.exceptions, []); assert.deepEqual(p.pidsAfter, p.pidsBefore);
  assert(Object.values(p.pidsBefore).every(pid => Number.isInteger(pid) && pid > 0));
  assert.equal(p.recorderClassSha256, '8d76f51ec59e61dccd9bb82c316e40cc412c01dbf9ba9b8ce2d0359699ad92d7');
  assert.equal(p.inputCandidate.hashes.originalRecorder, p.recorderClassSha256);
  assert.equal(p.inputCandidate.hashes.originalReplayer, '4452f9a3623f98c3a1e366e2f794d5ebfbe2bbe64e7b023290e9de567bf4e885');
  assert.equal(p.inputCandidate.hashes.recorder, 'e27061de31b0364793b4b9cd367a5762f7b75ed4e643ca08243a805c822a6e97');
  assert.equal(p.inputCandidate.hashes.replayer, '9567d5d5b74d22a9d9d479235f9fcdfcd553b1dbc5da697bda29e5986491d1d3');
  assert(p.inputCandidate.installed.methodsOwned && p.inputCandidate.installed.prototypesOriginal
    && !p.inputCandidate.installed.restored);
  assert(p.started.patched && !p.started.stopped && !p.started.dispatchOriginal);
  assert.deepEqual(callbacks(p.started).map(c => c.callbackID), [p.startCallback]);
  assert.deepEqual(commands(p.started), []);
  assert.deepEqual(p.seeds, [{ type: 'tap', target: 'WX-VIEW' },
    { type: 'input', target: 'INPUT', value: 'recorded-value', hostValueOwned: false }]);
  assert.deepEqual(p.steps.map(s => s.label), ['record-tap', 'record-input', 'replay-tap', 'replay-input', 'candidate-drain']);
  let previousJobs = [], previousMessages = p.started.messages;
  for (const [index, step] of p.steps.entries()) {
    assert.equal(step.complete, true); assert(step.polls.length);
    const maximum = Math.min(index + 1, 4);
    for (const poll of step.polls) {
      const jobs = poll.business.jobs;
      assert(jobs.length >= previousJobs.length && jobs.length <= maximum);
      assert.deepEqual(jobs.map(j => j.id), jobs.map((_, i) => i));
      for (const job of previousJobs.filter(j => j.state === 'complete')) assert.deepEqual(jobs[job.id], job);
      for (const job of jobs) if (job.state === 'complete') assert.deepEqual(job, expectedJobs[job.id]);
      assert.deepEqual(poll.witness.messages.slice(0, previousMessages.length), previousMessages);
      assert.deepEqual(poll.witness.messageErrors, []);
      assert(commands(poll.witness).length <= Math.min(maximum, 2));
      assert.deepEqual(poll.inputBinding.errors, []);
      assert(poll.inputBinding.methodsOwned && poll.inputBinding.prototypesOriginal && !poll.inputBinding.restored);
      previousJobs = jobs; previousMessages = poll.witness.messages;
    }
    const last = step.polls.at(-1);
    assert.deepEqual(last.business.jobs, expectedJobs.slice(0, maximum));
    assert.deepEqual(last.business.data, { tapCount: maximum < 3 ? 1 : 2,
      inputValue: maximum < 2 ? '' : 'recorded-value', __webviewId__: p.engine.logical.pageId });
    assert.equal(last.dom.tap, maximum < 3 ? 'taps:1' : 'taps:2');
    assert.equal(last.dom.input, maximum < 2 ? '' : 'recorded-value');
    assert.equal(last.dom.value, maximum < 2 ? '' : 'recorded-value');
    assert.equal(commands(last.witness).length, Math.min(maximum, 2));
  }
  assert(p.stopped.stopped && !p.stopped.patched && p.stopped.dispatchOriginal);
  assert.deepEqual(p.recorded, commands(p.stopped));
  assert.deepEqual(p.recorded.map(c => c.command), ['tap', 'input']);
  const input = p.recorded[1];
  assert.equal(input.value, 'recorded-value'); assert.equal(input.eventData.detail.value, input.value);
  assert.equal(input.src, p.engine.logical.route); assert.equal(input.target, '#record-input');
  assert.equal(input.childName, undefined);
  assert.deepEqual(p.replayCommands, p.recorded.map(r => ({ ...r, path: r.src, useExparserEvent: true })));
  assert.deepEqual(commands(p.beforeRestore.witness), p.recorded);
  assert.deepEqual(callbacks(p.beforeRestore.witness).map(c => c.command),
    ['autoTest.startRecord', 'autoTest.stopRecord', 'autoTest.replayRecord', 'autoTest.replayRecord']);
  const ids = callbacks(p.beforeRestore.witness).map(c => c.callbackID);
  assert.equal(new Set(ids).size, 4); assert.equal(ids[0], p.startCallback); assert.equal(ids[1], p.stopCallback);
  assert.deepEqual(p.beforeRestore.business.jobs, expectedJobs);
  const binding = p.inputCandidate.restored;
  for (const flag of ['restored', 'keyAbsent', 'originalMethods', 'originalDescriptors', 'prototypesOriginal']) assert.equal(binding[flag], true);
  assert.equal(binding.active, 0); assert.equal(binding.timers, 0); assert.deepEqual(binding.errors, []);
  assert.equal(binding.counts.formatInput, 1); assert.equal(binding.counts.replayCommand, 2);
  assert.equal(binding.counts.delayedCallbacks, 1);
  for (const flag of ['restored', 'messengerRestored', 'autoRestored', 'keyAbsent', 'dispatchOriginal']) assert.equal(p.restored[flag], true);
  assert(!p.restored.patched && !p.restored.stopped);
  for (const flag of ['restored', 'sendRestored', 'keyAbsent']) assert.equal(p.messagesRestored[flag], true);
  assert.deepEqual(p.messagesRestored.errors, []); assert.deepEqual(commands(p.messagesRestored), p.recorded);
  assert(p.handlesReleased && p.inputCandidate.handlesReleased && p.finalDebuggerDisabled);
  const route = p.boundedRoute ? auditInspectorRecordRoute(p.route,
    [...p.steps.flatMap(step => step.polls.map(poll => poll.route)), p.beforeRestore.route]) : undefined;
  return { ...(route ? { route } : {}), recordedInputs: 1, replayInputJobs: 1, completeBusinessJobs: 4, delayedCallbacks: 1,
    exactMethodsAndDescriptorsRestored: true, fullIDECompatibility: false, defaultPerformanceFixed: false };
}

async function main() {
  const root = process.cwd(), source = path.relative(root, path.resolve(process.argv[2]));
  const run = runPaths(root, 'inspector-input-candidate-audit'); await reserveRun(run);
  const result = { state: 'running', source,
    limits: 'Independent exact job/message prefix audit plus read-only original-PID restoration checks. Programmatic native WXML tap/input with opt-in candidate only; not physical input, default touch, full IDE, cross-page, PC13 composition, performance or default enablement.' };
  let mini, command, group;
  try {
    const p = JSON.parse(await readFile(source));
    result.contract = auditInspectorInputCandidate(p);
    const archive = path.dirname(source);
    await verifyHashes(path.join(archive, 'sources'), p.inputs);
    await verifyHashes(path.join(archive, 'artifacts'), p.project.projectHashes);
    await verifyHashes(p.project.project, p.project.projectHashes);
    const route = JSON.parse(await readFile(path.join(archive, 'sources', p.routeSource)));
    const sdk = await readFile(path.join(archive, 'sources', route.runtimeSource.file), 'utf8');
    const sha = value => createHash('sha256').update(value).digest('hex');
    if (p.boundedRoute) {
      const context = JSON.parse(await readFile(path.join(archive, 'sources', route.source)));
      const preload = JSON.parse(await readFile(path.join(archive, 'sources', context.preloadSource)));
      const webview = context.runtimeSources.find(s => s.url.includes('/__dev__/WAWebview.js?'));
      const expected = [sha(sdk), preload.runtime.sha256, webview.sha256].sort();
      assert.deepEqual(p.sources.map(s => s.sha256).sort(), expected);
      for (const file of [preload.runtime.sourceFile, webview.file]) {
        assert(Object.hasOwn(p.inputs, file));
        assert(expected.includes(sha(await readFile(path.join(archive, 'sources', file), 'utf8'))));
      }
      assert(Object.hasOwn(p.inputs, 'benchmarks/experimental/inspector-pc13-route.mjs'));
      assert(Object.hasOwn(p.inputs, 'benchmarks/inspector-record-route.mjs'));
      result.limits = 'Independent native job/message audit, fresh six-slot binding and fixed route counters, plus read-only original-PID restoration checks. Not physical input, full IDE, cross-page, stable performance or default enablement.';
    }
    assert.equal(sha(sdk), 'a24f76aae046edfa52ada63ce7805ef2497d6f9ec88941456483a3c971da331b');
    const recorderStart = sdk.indexOf('t.UIRecorder=class{') + 't.UIRecorder='.length;
    const recorderClass = sdk.slice(recorderStart, sdk.indexOf('},5299:(e,t,n)=>', recorderStart));
    const replayStart = sdk.indexOf('const o=new class{constructor(){this._isReplay') + 'const o=new '.length;
    const replayerClass = sdk.slice(replayStart, sdk.indexOf(';t.replayer=o}', replayStart));
    assert.equal(sha(recorderClass), p.inputCandidate.hashes.originalRecorder);
    assert.equal(sha(replayerClass), p.inputCandidate.hashes.originalReplayer);
    mini = await bounded(automator.connect({ wsEndpoint: `ws://127.0.0.1:${p.port}` }), 'Read successful candidate scene');
    await verifyWeChatBuild(mini, p.project.buildId, bounded);
    const service = async (method, ...args) => JSON.parse(await bounded(mini.evaluate(async (method, args) =>
      JSON.stringify({ value: await top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', 'IWebviewManagerServiceMain', method, ...args) }), method, args), method)).value;
    const pids = async () => Object.fromEntries(await Promise.all(['app', 'view', 'ui'].map(async key => [key, await service('getProcessId', p.engine[key].id)])));
    result.pidsBefore = await pids(); assert.deepEqual(result.pidsBefore, p.pidsBefore);
    command = (method, params) => service('sendDebuggerCommand', p.engine.view.id, method, params);
    const checked = value => { assert(!value.exceptionDetails, JSON.stringify(value.exceptionDetails)); return value.result; };
    group = 'input-candidate-audit-' + randomUUID();
    const live = checked(await command('Runtime.evaluate', { returnByValue: true, expression: `({
      constructor:uiRecorder.constructor.toString(),recordEvent:uiRecorder.recordEvent.toString(),formatInput:uiRecorder.formatInput.toString(),
      ownRecordEvent:Object.hasOwn(uiRecorder,'recordEvent'),ownFormatInput:Object.hasOwn(uiRecorder,'formatInput'),
      stopped:uiRecorder.isStop,patched:!!uiRecorder.originEventDispatch,
      keys:Object.keys(globalThis).filter(k=>k.startsWith('__solidMiniRecord_')),
      input:document.getElementById('record-input').__wxElement.$.input.value,
      hostValueOwned:Object.hasOwn(document.getElementById('record-input'),'value'),
      tap:document.getElementById('record-tap').textContent,value:document.getElementById('record-value').textContent})` })).value;
    assert.equal(live.constructor, recorderClass);
    for (const name of ['recordEvent', 'formatInput']) assert.equal(live[name], vm.runInNewContext(`(${recorderClass}).prototype.${name}.toString()`));
    assert(!live.ownRecordEvent && !live.ownFormatInput && !live.hostValueOwned && !live.stopped && !live.patched);
    assert.deepEqual(live.keys, []); assert.equal(live.input, 'recorded-value');
    assert.equal(live.tap, 'taps:2'); assert.equal(live.value, 'recorded-value');
    result.liveRecorder = live;
    const fn = checked(await command('Runtime.evaluate', { expression: 'uiRecorder.initMessager', objectGroup: group }));
    const props = await command('Runtime.getProperties', { objectId: fn.objectId, ownProperties: true });
    const scopes = props.internalProperties.find(p => p.name === '[[Scopes]]').value.objectId;
    const list = await command('Runtime.getProperties', { objectId: scopes, ownProperties: true });
    let moduleId;
    for (const scope of list.result.filter(p => /^\d+$/.test(p.name) && p.value.description !== 'Global')) {
      const fields = await command('Runtime.getProperties', { objectId: scope.value.objectId, ownProperties: true });
      moduleId ??= fields.result.find(p => p.name === 'i')?.value.objectId;
    }
    assert(moduleId);
    result.liveReplayer = checked(await command('Runtime.callFunctionOn', { objectId: moduleId, returnByValue: true,
      functionDeclaration: `function(){return{constructor:this.replayer.constructor.toString(),method:this.replayer.replayCommand.toString(),own:Object.hasOwn(this.replayer,'replayCommand')}}` })).value;
    assert.equal(result.liveReplayer.constructor, replayerClass);
    assert.equal(result.liveReplayer.method, vm.runInNewContext(`(${replayerClass}).prototype.replayCommand.toString()`));
    assert.equal(result.liveReplayer.own, false);
    result.liveBusiness = JSON.parse(await bounded(mini.evaluate(() => JSON.stringify(getCurrentPages().map(page => ({
      route: page.route, data: page.data, jobs: page.__recordJobs ?? [] })))), 'Read restored scene business'));
    assert.deepEqual(result.liveBusiness, [{ route: p.engine.logical.route, ...p.beforeRestore.business }]);
    let disabled;
    try { await command('Debugger.getScriptSource', { scriptId: p.sources[0].scriptId }); } catch (error) { disabled = String(error); }
    assert.match(disabled ?? '', /Debugger agent is not enabled/); result.debuggerStillDisabled = true;
    await command('Runtime.releaseObjectGroup', { objectGroup: group }); group = null; result.handlesReleased = true;
    result.pidsAfter = await pids(); assert.deepEqual(result.pidsAfter, result.pidsBefore);
    result.inputs = await hashFiles(root, [source, 'benchmarks/audit-inspector-input-candidate.mjs',
      'benchmarks/inspector-record-route.mjs', 'benchmarks/inspector-view-listeners.mjs',
      'benchmarks/inspector-listener-bindings.mjs', 'benchmarks/experimental/inspector-pc13-route.mjs',
      'benchmarks/inspector-pc13-consumer-probe.mjs', 'benchmarks/shared/inspector-listener-sites.mjs',
      'benchmarks/shared/inspector-listener-events.mjs',
      'benchmarks/wechat-appservice.mjs', 'benchmarks/shared/wechat-evidence.mjs', 'benchmarks/shared/evidence.mjs']);
    for (const file of Object.keys(result.inputs)) {
      const target = path.join(run.results, 'sources', file); await mkdir(path.dirname(target), { recursive: true });
      await cp(file, target, { errorOnExist: true, force: false });
    }
    await verifyHashes(root, result.inputs); await verifyHashes(path.join(run.results, 'sources'), result.inputs);
    result.archived = { inputs: Object.keys(p.inputs).length, projectArtifacts: Object.keys(p.project.projectHashes).length };
    result.state = 'complete'; completeRun(run);
  } catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
  finally {
    if (group && command) await command('Runtime.releaseObjectGroup', { objectGroup: group }).catch(() => {});
    mini?.disconnect(); await writeFile(path.join(run.results, 'audit.json'), JSON.stringify(result, null, 2) + '\n');
    console.log(JSON.stringify({ directory: run.results, state: result.state, contract: result.contract, error: result.error }));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) await main();
