import assert from 'node:assert/strict';

export function assertInspectorRecordCommandBudget(witness, maximum) {
  assert(Number.isInteger(maximum) && maximum >= 0);
  const records = witness.messages.map(message => message.args.at(-1))
    .filter(message => message.command === 'autoTest.command');
  assert(records.length <= maximum, 'Unexpected duplicate recording command');
}

export function assertInspectorRecordJobs(jobs, count) {
  assert(Number.isInteger(count) && count >= 1 && count <= 4);
  const expected = [
    { id: 0, state: 'complete', type: 'tap', target: 'record-tap', patch: { tapCount: 1 } },
    { id: 1, state: 'complete', type: 'input', target: 'record-input', patch: { inputValue: 'recorded-value' } },
    { id: 2, state: 'complete', type: 'tap', target: 'record-tap', patch: { tapCount: 2 } },
    { id: 3, state: 'complete', type: 'input', target: 'record-input', patch: { inputValue: 'recorded-value' } },
  ];
  assert.deepEqual(jobs, expected.slice(0, count), 'Every native business job must submit its exact expected patch');
}

export function assertInspectorRecordedInput(record, expected, route) {
  assert.equal(record?.command, 'input');
  assert.equal(typeof expected, 'string');
  assert.equal(record.value, expected, 'Recorded input must contain the native input value before replay');
  assert.equal(typeof record.value, 'string');
  assert.equal(record.eventData?.detail?.value, expected, 'Recorded input detail must match its value');
  assert.equal(typeof route, 'string'); assert(route.length > 0);
  assert.equal(record.src, route, 'Recorded input must belong to the current route');
  assert.equal(record.target, '#record-input', 'Recorded input must identify the fixture input');
}

export function dispatchInspectorRecordSeed(type, value = '') {
  const host = document.getElementById('record-' + type);
  if (!host) throw Error('Missing recording target: ' + type);
  const native = document.createEvent('Event'); native.initEvent(type, true, true);
  if (type === 'input') {
    const input = host.__wxElement?.$?.input;
    if (!input || input.tagName !== 'INPUT' || !input.isConnected)
      throw Error('Expected connected native input for recording');
    input.value = value;
    input.dispatchEvent(native);
    return { type, target: input.tagName, value: input.value, hostValueOwned: Object.hasOwn(host, 'value') };
  }
  if (type !== 'tap') throw Error('Unsupported recording seed: ' + type);
  const event = window.exparser.Event.create(type, { x: 4, y: 4 },
    { bubbles: true, capturePhase: true, composed: true, originalEvent: native });
  window.exparser.Event.dispatchEvent(host, event);
  return { type, target: host.tagName };
}
