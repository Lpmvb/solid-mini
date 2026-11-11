import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { prepareInspectorInputSDKCandidate } from '../experimental/inspector-record-input-sdk.mjs';

const archive = new URL('../results/inspector-record-replay-runs/2026-10-17T04-15-30-387Z-dc18d63a/sources/', import.meta.url);
const probe = JSON.parse(readFileSync(new URL('../probe.json', archive)));
const route = JSON.parse(readFileSync(new URL(probe.routeSource, archive)));
const sdk = readFileSync(new URL(route.runtimeSource.file, archive), 'utf8');
const candidate = prepareInspectorInputSDKCandidate(sdk);

function recorderFixture(source, lookup = async () => ({ tagName: 'input', targetCandidates: ['#record-input'], xPath: '/input' })) {
  const messages = [];
  const context = vm.createContext({
    document: {},
    r: { domFinder: { getDomInfo: lookup } }, location: { pathname: '/__pageframe__/pages/flat-local/index' },
    s: { inputTagNames: ['INPUT', 'WX-INPUT'], editorTagNames: [], scrollViewTagNames: [] },
    h: { EConstMessagerName: { PROJECT: 'project' }, EMessagerCMD: { PAGEFRAME_COMMAND: '51' },
      EPageframeCMD: { AUTO_TEST_COMMAND: 'autoTest.command' } },
  });
  const recorder = vm.runInContext(`Object.create((${source}).prototype)`, context);
  recorder.messager = { send(...args) { messages.push(JSON.parse(JSON.stringify(args.at(-1)))); } };
  const inner = { tagName: 'INPUT', value: 'recorded-value' };
  const host = { tagName: 'WX-INPUT', __wxElement: { $: { input: inner } } };
  inner.parentElement = { tagName: 'DIV', parentElement: host };
  return { recorder, messages, inner, host };
}

test('SDK candidate refuses source drift and retains original classes for comparison', () => {
  assert.throws(() => prepareInspectorInputSDKCandidate(sdk + '\n'), /pinned SDK source/);
  assert.notEqual(candidate.hashes.originalRecorder, candidate.hashes.recorder);
  assert.notEqual(candidate.hashes.originalReplayer, candidate.hashes.replayer);
  assert(sdk.includes(candidate.originalRecorder) && sdk.includes(candidate.originalReplayer));
});

test('original class records both input layers; candidate skips only the structurally owned internal layer', async () => {
  for (const [source, expected] of [[candidate.originalRecorder, 2], [candidate.recorder, 1]]) {
    const f = recorderFixture(source);
    await f.recorder.recordEvent(f.inner, { type: 'input', target: f.inner });
    await f.recorder.recordEvent(f.host, { type: 'input', target: f.inner, detail: { value: 'recorded-value', cursor: 14 } });
    assert.equal(f.messages.length, expected);
    assert.equal(f.messages.at(-1).data.value, 'recorded-value');
    assert.deepEqual(f.messages.at(-1).data.eventData.detail, { value: 'recorded-value', cursor: 14 });
  }
  const f = recorderFixture(candidate.recorder);
  await f.recorder.recordEvent({ $$: f.inner }, { type: 'input', target: f.inner });
  assert.equal(f.messages.length, 0);
  f.inner.parentElement = null;
  await f.recorder.recordEvent(f.inner, { type: 'input', target: f.inner });
  assert.equal(f.messages.length, 1);
  f.inner.parentElement = { tagName: 'WX-INPUT', __wxElement: { $: { input: {} } } };
  await f.recorder.recordEvent(f.inner, { type: 'input', target: f.inner });
  assert.equal(f.messages.length, 2);
  f.inner.parentElement = { tagName: 'WX-OTHER', parentElement: f.host };
  await f.recorder.recordEvent(f.inner, { type: 'input', target: f.inner });
  assert.equal(f.messages.length, 3);
  for (let i = 0; i < 2; i++) await f.recorder.recordEvent(f.host,
    { type: 'input', target: f.inner, detail: { value: 'recorded-value' } });
  assert.equal(f.messages.length, 5, 'Equal values from distinct semantic events must remain distinct records');
});

test('candidate snapshots component input value before the actual SDK asynchronous lookup', async () => {
  let release;
  const lookup = new Promise(resolve => { release = resolve; });
  const f = recorderFixture(candidate.recorder, () => lookup);
  const event = { type: 'input', target: f.inner, detail: { value: 'recorded-value' } };
  const pending = f.recorder.formatInput(f.host, event);
  event.target = {}; f.inner.value = 'later-value';
  release({ tagName: 'input', targetCandidates: ['#record-input'], xPath: '/input' });
  const record = await pending;
  assert.equal(record.value, 'recorded-value'); assert.equal(record.eventData.detail.value, 'recorded-value');
  assert(!Object.hasOwn(f.host, 'value'));
});

function replayerFixture(source) {
  const events = [], timers = [];
  const inner = { isConnected: true, value: '', dispatchEvent(event) { events.push(['native', event.type, this.value]); } };
  const host = { tagName: 'WX-INPUT', __wxElement: { $: { input: inner } },
    dispatchEvent(event) { events.push(['host', event.type]); } };
  const context = vm.createContext({
    location: { pathname: '/__pageframe__/pages/flat-local/index' },
    r: { getElement: target => ({ node: target === '#record-input' ? host : null, targetUsed: target }),
      normalizeTouches: (_node, values) => values, normalizeTouchesForWxapplib: (_event, _node, values) => values },
    i: { inputTagNames: ['WX-INPUT', 'WX-TEXTAREA'], editorTagNames: [] },
    document: { createEvent: () => ({ initEvent(type) { this.type = type; } }) },
    window: { exparser: { Event: { create: (type, detail) => ({ type, detail }),
      dispatchEvent(_target, event) { events.push(['exparser', event.type, event.detail.value]); } } } },
    __virtualDOM__: { wrapTapMark: fn => fn() },
    setTimeout(fn, ms) { timers.push({ fn, ms }); },
  });
  const replayer = vm.runInContext(`new (${source})()`, context);
  const command = value => ({ path: 'pages/flat-local/index', target: '#record-input', command: 'input',
    value, eventData: { detail: { value } }, waitfor: 800, useExparserEvent: true });
  return { replayer, inner, host, events, timers, command };
}

test('candidate replays one native input, preserves target result, empty strings and delayed blur', async () => {
  for (const value of ['recorded-value', '']) {
    const f = replayerFixture(candidate.replayer);
    assert.deepEqual(JSON.parse(JSON.stringify(await f.replayer.replayCommand(f.command(value)))), { targetUsed: '#record-input' });
    assert.deepEqual(f.events, [['native', 'input', value]]); assert(!Object.hasOwn(f.host, 'value'));
    assert.equal(f.timers.length, 1); assert.equal(f.timers[0].ms, 100);
    f.timers[0].fn();
    assert.deepEqual(f.events.slice(1), [['host', 'blur'], ['native', 'blur', value]]);
  }
  const original = replayerFixture(candidate.originalReplayer);
  await original.replayer.replayCommand(original.command('recorded-value'));
  assert.deepEqual(original.events.map(e => e[0]), ['native', 'exparser']);
});

test('candidate falls back only before dispatch; dispatch errors never trigger a second event', async () => {
  for (const unavailable of ['missing', 'disconnected', 'not-callable']) {
    const f = replayerFixture(candidate.replayer);
    if (unavailable === 'missing') delete f.host.__wxElement.$.input;
    if (unavailable === 'disconnected') f.inner.isConnected = false;
    if (unavailable === 'not-callable') f.inner.dispatchEvent = null;
    await f.replayer.replayCommand(f.command('recorded-value'));
    assert.deepEqual(f.events, [['exparser', 'input', 'recorded-value']]);
    assert.equal(f.timers.length, 1); f.timers[0].fn();
    assert.equal(f.events[1][1], 'blur');
  }
  const f = replayerFixture(candidate.replayer);
  f.inner.dispatchEvent = () => { throw Error('Native dispatch failed'); };
  await assert.rejects(f.replayer.replayCommand(f.command('recorded-value')), /Native dispatch failed/);
  assert.deepEqual(f.events, []); assert.deepEqual(f.timers, []);
  const canceled = replayerFixture(candidate.replayer);
  canceled.inner.dispatchEvent = event => { canceled.events.push(['native', event.type]); return false; };
  await canceled.replayer.replayCommand(canceled.command('recorded-value'));
  assert.deepEqual(canceled.events, [['native', 'input']]);
  canceled.timers[0].fn();
  assert.deepEqual(canceled.events.slice(1), [['host', 'blur'], ['native', 'blur']]);
});

test('candidate preserves wrong-route, missing-target, child-target and other input-tag behavior', async () => {
  const f = replayerFixture(candidate.replayer);
  for (const overrides of [{ path: 'wrong' }, { target: '#missing' }, { childName: 'missing' }]) {
    const result = await f.replayer.replayCommand({ ...f.command('recorded-value'), ...overrides });
    assert(result.error); assert.deepEqual(f.events, []); assert.deepEqual(f.timers, []);
  }
  f.host.tagName = 'WX-TEXTAREA';
  await f.replayer.replayCommand(f.command('recorded-value'));
  assert.deepEqual(f.events.map(e => e[0]), ['native', 'exparser']);
});
