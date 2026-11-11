import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), source = path.relative(root, path.resolve(process.argv[2]));
const run = runPaths(root, 'inspector-record-replay-analysis'); await reserveRun(run);
const result = { state: 'running', source, controls: [],
  limits: 'Controlled execution of pinned original recorder/replayer classes. DOM, bridge, event backend and scheduling are test doubles. Not live SDK, native business, physical input, full IDE recording/replay, performance or default enablement validation.' };
try {
  const capture = JSON.parse(await readFile(source)); assert.equal(capture.state, 'complete');
  const sdk = capture.runtimeSources.find(s => s.url.endsWith('/__dev__/jsdebug.js'));
  const code = await readFile(sdk.file, 'utf8');
  assert.equal(createHash('sha256').update(code).digest('hex'), 'a24f76aae046edfa52ada63ce7805ef2497d6f9ec88941456483a3c971da331b');
  const extract = (startText, endText, retainedPrefix) => {
    assert.equal(code.split(startText).length - 1, 1);
    const offset = code.indexOf(startText) + startText.length - retainedPrefix.length;
    const end = code.indexOf(endText, offset);
    assert(end > offset); return { offset, text: code.slice(offset, end) };
  };
  result.classes = {
    recorder: extract('t.UIRecorder=class{', '},5299:(e,t,n)=>', 'class{'),
    replayer: extract('const o=new class{constructor(){this._isReplay', ';t.replayer=o}', 'class{constructor(){this._isReplay'),
  };
  const replies = [], records = [], events = [], lookups = [];
  let handler, releaseLookup, pendingLookup = null, releaseSleep, pendingSleep = null, recordWitness, eventWitness;
  const node = { tagName: 'WX-VIEW', innerText: 'business', id: 'record-target' };
  const input = { tagName: 'WX-INPUT', value: '', id: 'input-target' };
  const dispatch = (target, event) => {
    events.push({ target: target.id, type: event.type, value: target.value ?? null }); eventWitness?.();
  };
  const context = vm.createContext({
    console: { log() {}, warn() {} }, location: { pathname: '/__pageframe__/pages/flat-local/index' },
    node, input, setTimeout, clearTimeout,
    window: { __autotest: true, exparser: { Event: { dispatchEvent: dispatch,
      create: (type, detail, options) => ({ type, detail, __originalEvent: options.originalEvent }) } } },
    document: { documentElement: {}, body: {}, createEvent: () => ({ initEvent(type) { this.type = type; } }) },
    __virtualDOM__: { wrapTapMark: fn => fn() },
    a: { HighLight: class { hide() {} show() {} } },
    o: { patchAuto() {} }, l: { registerBeforePublish() {} }, d: () => true,
    s: { inputTagNames: ['INPUT', 'WX-INPUT', 'TEXTAREA', 'WX-TEXTAREA'], editorTagNames: ['WX-EDITOR'], scrollViewTagNames: ['WX-SCROLL-VIEW'] },
    c: { saveTouches: touches => touches },
    r: { domFinder: { async getDomInfo(target) {
      lookups.push(target.id); if (pendingLookup) await pendingLookup;
      return { tagName: 'view', innerText: target.innerText, targetCandidates: ['#' + target.id], xPath: '/view[1]' };
    } }, getElement: target => ({ node: target === '#input-target' ? input : target === '#record-target' ? node : null, targetUsed: target }),
    normalizeTouches: (_target, touches) => touches, normalizeTouchesForWxapplib: (_event, _target, touches) => touches },
    h: { EMessagerCMD: { PAGEFRAME_COMMAND: 'pageframe' }, EConstMessagerName: { PROJECT: 'project' }, EPageframeCMD: {
      AUTO_TEST_START_RECORD: 'autoTest.startRecord', AUTO_TEST_STOP_RECORD: 'autoTest.stopRecord',
      AUTO_TEST_REPLAY_RECORD: 'autoTest.replayRecord', AUTO_TEST_CHANGE_ASSERT_MODE: 'autoTest.changeAssertMode',
      AUTO_TEST_START_REPLAY: 'autoTest.startReplay', AUTO_TEST_CALLBACK: 'autoTest.callback', AUTO_TEST_COMMAND: 'autoTest.command',
    } },
    messager: { onMessage(_name, fn) { handler = fn; }, send(...args) {
      const message = args.at(-1); (message.command === 'autoTest.callback' ? replies : records).push(message);
      if (message.command === 'autoTest.command') recordWitness?.();
    } },
    sleep: () => pendingSleep,
  });
  vm.runInContext(`const replayer=new (${result.classes.replayer.text})();
    const i={replayer,inputTagNames:s.inputTagNames,editorTagNames:s.editorTagNames};
    const Recorder=${result.classes.recorder.text};
    const recorder=new Recorder(null,messager);replayer.sleep=sleep;
    const original=window.exparser.Event.dispatchEvent;
    const event={type:'tap',detail:{x:1,y:2},timeStamp:123,__originalEvent:{}};`, context);
  const command = (name, data = {}) => handler({ command: 'autoTest.' + name, data: { callbackID: name, ...data } });
  const state = () => vm.runInContext('({stopped:recorder.isStop,owned:!!recorder.originEventDispatch,original:window.exparser.Event.dispatchEvent===original})', context);

  pendingLookup = new Promise(resolve => { releaseLookup = resolve; });
  const recordingDone = new Promise(resolve => { recordWitness = resolve; });
  command('startRecord'); assert.equal(replies.at(-1).command, 'autoTest.callback');
  vm.runInContext('window.exparser.Event.dispatchEvent(node,event)', context);
  assert.equal(events.length, 1); assert.equal(records.length, 0); assert.equal(lookups.length, 1);
  result.controls.push({ id: 'record-awaits-dom-lookup', businessEvents: events.length, records: records.length });
  releaseLookup(); pendingLookup = null; await recordingDone; assert.equal(records.length, 1);
  const recorded = JSON.parse(JSON.stringify(records[0].data));
  assert.equal(recorded.command, 'tap'); assert.equal(recorded.target, '#record-target');
  assert.equal(recorded.src, 'pages/flat-local/index'); assert.equal(recorded.timeStamp, 123);
  result.controls.push({ id: 'recorded-tap', recorded });
  command('stopRecord'); assert.equal(state().original, true); assert.equal(state().stopped, true);
  vm.runInContext('window.exparser.Event.dispatchEvent(node,event)', context);
  assert.equal(events.length, 2); assert.equal(records.length, 1);
  result.controls.push({ id: 'stop-restores-original', ...state(), businessEvents: events.length, records: records.length });
  command('startRecord'); assert.equal(state().owned, true); assert.equal(state().stopped, true);
  vm.runInContext('window.exparser.Event.dispatchEvent(node,event)', context);
  assert.equal(events.length, 3); assert.equal(records.length, 1);
  result.controls.push({ id: 'same-instance-restart-retains-stop', ...state(), businessEvents: events.length, records: records.length });
  command('stopRecord');

  // The IDE supplies replay.path from recorded.src; preserve that explicit conversion.
  context.replayInput = { ...recorded, path: recorded.src, useExparserEvent: true };
  const replayed = await vm.runInContext('replayer.replayCommand(replayInput)', context);
  assert.equal(replayed.targetUsed, '#record-target'); assert.equal(events.length, 4);
  assert.equal(events.at(-1).type, 'tap');
  result.controls.push({ id: 'recorded-tap-replayed', targetUsed: replayed.targetUsed, businessEvents: events.length,
    conversion: 'replay.path = recorded.src; useExparserEvent = true' });

  pendingSleep = new Promise(resolve => { releaseSleep = resolve; });
  const replayDone = new Promise(resolve => { eventWitness = resolve; });
  const before = events.length;
  command('replayRecord', { command: { path: recorded.src, target: '#input-target', command: 'confirm', waitfor: 0 } });
  const callback = replies.at(-1);
  assert.equal(callback.data.command, 'autoTest.replayRecord'); assert.equal(callback.data.res, undefined);
  assert.equal(events.length, before);
  result.controls.push({ id: 'replay-callback-precedes-completion', callback: JSON.parse(JSON.stringify(callback)), businessEvents: events.length });
  releaseSleep(); await replayDone; assert.equal(events.length, before + 1); assert.equal(events.at(-1).type, 'confirm');
  result.controls.push({ id: 'replay-completes-after-sleep', businessEvents: events.length, event: events.at(-1) });

  context.wrongPath = { path: 'wrong/page', target: '#record-target', command: 'tap' };
  const wrongPath = await vm.runInContext('replayer.replayCommand(wrongPath)', context);
  assert.match(wrongPath.error.message, /path error/); assert.equal(events.length, before + 1);
  result.controls.push({ id: 'wrong-path-rejected', response: JSON.parse(JSON.stringify(wrongPath)) });
  context.missingNode = { path: recorded.src, target: '#absent', command: 'tap' };
  const missingNode = await vm.runInContext('replayer.replayCommand(missingNode)', context);
  assert.match(missingNode.error.message, /can not get node/); assert.equal(events.length, before + 1);
  result.controls.push({ id: 'missing-node-rejected', response: JSON.parse(JSON.stringify(missingNode)) });
  assert.equal(state().original, true); assert.equal(state().owned, false);
  result.final = { ...state(), businessEvents: events.length, records: records.length };
  result.inputs = await hashFiles(root, [source, sdk.file, 'benchmarks/analyze-inspector-record-replay.mjs', 'benchmarks/shared/evidence.mjs']);
  for (const file of Object.keys(result.inputs)) {
    const destination = path.join(run.results, 'sources', file); await mkdir(path.dirname(destination), { recursive: true });
    await cp(file, destination, { errorOnExist: true });
  }
  await verifyHashes(root, result.inputs); await verifyHashes(path.join(run.results, 'sources'), result.inputs);
  result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
finally { await writeFile(path.join(run.results, 'analysis.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ directory: run.results, state: result.state, controls: result.controls.map(c => c.id), error: result.error })); }
