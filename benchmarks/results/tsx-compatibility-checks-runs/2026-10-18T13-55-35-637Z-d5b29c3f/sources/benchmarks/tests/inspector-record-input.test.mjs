import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import vm from 'node:vm';
import { assertInspectorRecordCommandBudget, assertInspectorRecordJobs, assertInspectorRecordedInput, dispatchInspectorRecordSeed } from '../shared/inspector-record-input.mjs';

const failureDirectory = new URL('../results/inspector-record-replay-runs/2026-10-17T03-31-03-342Z-3ee2e901/', import.meta.url);
const failure = JSON.parse(readFileSync(new URL('probe.json', failureDirectory)));
const capture = JSON.parse(readFileSync(new URL('../results/inspector-input-replay-failure-runs/2026-10-17T03-32-22-616Z-f8b0822b/capture.json', import.meta.url)));
const nativeSeedFailure = JSON.parse(readFileSync(new URL('../results/inspector-record-replay-runs/2026-10-17T04-15-30-387Z-dc18d63a/probe.json', import.meta.url)));

test('captured single native input with two recorded commands fails before replay or timeout', () => {
  assertInspectorRecordCommandBudget(nativeSeedFailure.started, 0);
  assertInspectorRecordCommandBudget(nativeSeedFailure.steps[0].polls.at(-1).witness, 1);
  const last = nativeSeedFailure.steps[1].polls.at(-1);
  assertInspectorRecordJobs(last.business.jobs, 2);
  assert.throws(() => assertInspectorRecordCommandBudget(last.witness, 2), /duplicate recording command/);
});

test('business job guard accepts captured prefixes and rejects the captured extra input calls', () => {
  for (const [i, step] of failure.steps.slice(0, 3).entries()) assertInspectorRecordJobs(step.polls.at(-1).business.jobs, i + 1);
  assert.throws(() => assertInspectorRecordJobs(failure.steps.at(-1).polls.at(-1).business.jobs, 4), /exact expected patch/);
});

test('unchanged final input data cannot make an empty or incorrect replay patch pass', () => {
  const first = failure.steps[2].polls.at(-1).business.jobs;
  const replay = { id: 3, state: 'complete', type: 'input', target: 'record-input', patch: { inputValue: 'recorded-value' } };
  assertInspectorRecordJobs([...first, replay], 4);
  for (const patch of [{}, { inputValue: undefined }, { inputValue: 'undefined' }, { inputValue: 'other' }, { tapCount: 2 }])
    assert.throws(() => assertInspectorRecordJobs([...first, { ...replay, patch }], 4), /exact expected patch/);
  assert.throws(() => assertInspectorRecordJobs([...first, { ...replay, state: 'pending' }], 4));
  assert.throws(() => assertInspectorRecordJobs([...first, { ...replay, id: 4 }], 4));
});

test('input replay guard rejects the captured missing value and all mismatched values', () => {
  const record = failure.recorded[1];
  const route = 'pages/flat-local/index';
  assert.equal(record.command, 'input'); assert(!Object.hasOwn(record, 'value'));
  assert.equal(record.eventData.detail.value, 'recorded-value');
  assert.throws(() => assertInspectorRecordedInput(record, 'recorded-value', route), /native input value/);
  assert.throws(() => assertInspectorRecordedInput({ ...record, value: 'undefined' }, 'recorded-value', route));
  assert.throws(() => assertInspectorRecordedInput({ ...record, value: 'recorded-value', eventData: { detail: { value: 'other' } } }, 'recorded-value', route));
  assertInspectorRecordedInput({ ...record, value: 'recorded-value' }, 'recorded-value', route);
  assertInspectorRecordedInput({ ...record, value: '', eventData: { detail: { value: '' } } }, '', route);
  assert.throws(() => assertInspectorRecordedInput({ ...record, value: 'recorded-value', src: 'wrong/page' }, 'recorded-value', route), /current route/);
  assert.throws(() => assertInspectorRecordedInput({ ...record, value: 'recorded-value', target: '#other' }, 'recorded-value', route), /fixture input/);
});

test('input seed dispatches only through the connected native input and leaves host value absent', () => {
  const calls = [];
  const input = { tagName: 'INPUT', isConnected: true, value: '', dispatchEvent(event) { calls.push({ receiver: this, event, value: this.value }); } };
  const host = { tagName: 'WX-INPUT', __wxElement: { $: { input } } };
  const context = vm.createContext({ document: { getElementById(id) { assert.equal(id, 'record-input'); return host; },
    createEvent() { return { initEvent(type, bubbles, cancelable) { Object.assign(this, { type, bubbles, cancelable }); } }; } } });
  const run = () => vm.runInContext(`(${dispatchInspectorRecordSeed})('input','recorded-value')`, context);
  const result = JSON.parse(JSON.stringify(run()));
  assert.deepEqual(result, { type: 'input', target: 'INPUT', value: 'recorded-value', hostValueOwned: false });
  assert.equal(calls.length, 1); assert.equal(calls[0].receiver, input); assert.equal(calls[0].value, 'recorded-value');
  assert.equal(calls[0].event.type, 'input'); assert(!Object.hasOwn(host, 'value'));
  input.isConnected = false; assert.throws(run, /connected native input/); assert.equal(calls.length, 1);
  delete host.__wxElement.$.input; assert.throws(run, /connected native input/); assert.equal(calls.length, 1);
});

test('captured dispatch retargeting explains why a value on the host does not survive bubbling', () => {
  const host = { value: 'recorded-value', __wxEvents: { input() {} } };
  const parent = { __wxEvents: { input() {} } };
  const context = vm.createContext({ a: class Component {}, o: class NativeNode {},
    l(node, _depth, _shadow, visit) { if (visit(node, node, null)) visit(parent, parent, null); }, host });
  const dispatch = vm.runInContext(`(${capture.input.dispatchSource})`, context);
  const event = { __evName: 'input', composed: true, bubbles: true, mutatedMarked() { return false; } };
  dispatch(host, event);
  assert.equal(event.target, parent); assert.equal(host.value, 'recorded-value'); assert.equal(event.target.value, undefined);
});

test('pinned SDK formatInput reads the event target after its asynchronous lookup', async () => {
  const sdkRoute = JSON.parse(readFileSync(new URL('sources/' + failure.routeSource, failureDirectory)));
  const sdk = readFileSync(new URL('sources/' + sdkRoute.runtimeSource.file, failureDirectory), 'utf8');
  assert.equal(createHash('sha256').update(sdk).digest('hex'), 'a24f76aae046edfa52ada63ce7805ef2497d6f9ec88941456483a3c971da331b');
  assert(sdk.includes(capture.input.formatInputSource));
  let release;
  const lookup = new Promise(resolve => { release = resolve; });
  const context = vm.createContext({ r: { domFinder: { getDomInfo: () => lookup } }, location: { pathname: '/__pageframe__/pages/flat-local/index' } });
  const recorder = vm.runInContext(`({${capture.input.formatInputSource}})`, context);
  const target = { value: 'recorded-value' }, event = { type: 'input', target, detail: { value: 'recorded-value' } };
  const pending = recorder.formatInput({}, event); event.target = {};
  release({ tagName: 'input', targetCandidates: ['#record-input'], xPath: '/input' });
  const record = await pending;
  assert.equal(record.value, undefined); assert.equal(record.eventData.detail.value, 'recorded-value');
  assert(!Object.hasOwn(JSON.parse(JSON.stringify(record)), 'value'));
});

test('pinned SDK input replay sends a native event then a separate Exparser event even with a valid value', async () => {
  const sdkRoute = JSON.parse(readFileSync(new URL('sources/' + failure.routeSource, failureDirectory)));
  const sdk = readFileSync(new URL('sources/' + sdkRoute.runtimeSource.file, failureDirectory), 'utf8');
  assert.equal(createHash('sha256').update(sdk).digest('hex'), 'a24f76aae046edfa52ada63ce7805ef2497d6f9ec88941456483a3c971da331b');
  const prefix = 'const o=new class{constructor(){this._isReplay';
  const start = sdk.indexOf(prefix) + 'const o=new '.length, end = sdk.indexOf(';t.replayer=o}', start);
  assert(start > 0 && end > start);
  const events = [];
  const inner = { value: '', dispatchEvent(event) { events.push({ backend: 'native', type: event.type, value: String(this.value) }); } };
  const host = { tagName: 'WX-INPUT', __wxElement: { $: { input: inner } } };
  const context = vm.createContext({ location: { pathname: '/__pageframe__/pages/flat-local/index' },
    r: { getElement: () => ({ node: host, targetUsed: '#record-input' }), normalizeTouches: (_node, values) => values,
      normalizeTouchesForWxapplib: (_event, _node, values) => values },
    i: { inputTagNames: ['WX-INPUT'], editorTagNames: [] },
    document: { createEvent: () => ({ initEvent(type) { this.type = type; } }) },
    window: { exparser: { Event: { create: (type, detail) => ({ type, detail }),
      dispatchEvent(_target, event) { events.push({ backend: 'exparser', type: event.type, value: event.detail.value }); } } } },
    setTimeout() {},
  });
  const replayer = vm.runInContext(`new (${sdk.slice(start, end)})()`, context);
  for (const value of [undefined, 'recorded-value']) {
    events.length = 0;
    await replayer.replayCommand({ ...failure.recorded[1], value, path: 'pages/flat-local/index', waitfor: 800, useExparserEvent: true });
    assert.deepEqual(events, [{ backend: 'native', type: 'input', value: String(value) },
      { backend: 'exparser', type: 'input', value: 'recorded-value' }]);
  }
});
