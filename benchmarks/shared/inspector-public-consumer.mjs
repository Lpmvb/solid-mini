import assert from 'node:assert/strict';

const clone = value => JSON.parse(JSON.stringify(value));
export function assertInspectorConsumerTransport(report) {
  assert.equal(report.businessTransport, report.publicRuntime
    ? 'automator-page-callMethod-json-string' : 'automator-page-callMethod');
}

export function inspectorPublicCasePatch(id) {
  const a = { id: 'a', text: 'alpha', height: 31, color: '#aabbcc' };
  const b = { id: 'b', text: 'beta', height: 37, color: '#112233' };
  return {
    'dynamic-style': { label: 'styled', tone: 'cool', color: '#654321', width: 123, rows: [a, b] },
    'leaf-style': { 'rows[0].height': 43, 'rows[0].text': 'changed', visible: false },
    'reorder-show': { visible: true, label: 'rebuilt', rows: [b, { ...a, text: 'changed', height: 43 }] },
    'ib-enabled-style': { color: '#abcdef', width: 147 },
    clear: { label: 'initial', tone: 'warm', color: '#123456', width: 80, visible: true, rows: [] },
  }[id];
}

export function auditInspectorPublicOperation(submission, index, caseId, operation) {
  const patch = inspectorPublicCasePatch(caseId); assert(patch, 'Not a public business operation');
  assert(submission); assert.equal(submission.id, index);
  assert.deepEqual(operation, { id: index, state: 'complete' });
  assert.deepEqual(submission.patch, patch, 'Consumer case must use its own requested submission');
}

function apply(data, patch) {
  for (const [key, value] of Object.entries(patch)) {
    if (['label', 'tone', 'color', 'width', 'visible', 'rows'].includes(key)) data[key] = clone(value);
    else {
      const match = /^rows\[(\d+)\]\.(text|height|color)$/.exec(key);
      assert(match && data.rows[Number(match[1])], 'Unsupported public consumer patch: ' + key);
      assert(!Object.hasOwn(patch, 'rows'), 'Conflicting root and leaf patch');
      data.rows[Number(match[1])][match[2]] = clone(value);
    }
  }
}

// Rebuild both requested state and acknowledged native patches without using the probe's expected state.
export function auditInspectorPublicSubmissions(submissions) {
  const expected = { label: 'initial', tone: 'warm', color: '#123456', width: 80, visible: true, rows: [] };
  const native = clone(expected);
  let writes = 0;
  for (const [id, submission] of submissions.entries()) {
    assert.equal(typeof submission.wireJSON, 'string');
    assert.deepEqual(JSON.parse(submission.wireJSON), submission.patch);
    assert.equal(submission.id, id); apply(expected, submission.patch);
    assert(submission.polls.length > 0);
    let previous = [];
    for (const poll of submission.polls) {
      assert.equal(poll.id, id); assert.equal(poll.runtime, 'public-data-and-createList');
      assert(['pending', 'complete'].includes(poll.state));
      assert(Array.isArray(poll.writes) && poll.writes.length >= previous.length);
      for (const [index, old] of previous.entries()) {
        assert.deepEqual(poll.writes[index].patch, old.patch);
        assert(!old.complete || poll.writes[index].complete, 'Native completion cannot reverse');
      }
      assert.deepEqual(poll.expected, expected);
      previous = poll.writes;
    }
    const final = submission.polls.at(-1);
    assert.equal(final.state, 'complete'); assert(final.writes.length > 0);
    for (const write of final.writes) {
      assert.equal(write.complete, true); apply(native, write.patch); writes++;
    }
    assert.deepEqual(native, expected, 'Actual native patches must produce the requested business state');
    assert.deepEqual(final.data, native);
  }
  return { jobs: submissions.length, writes, final: native };
}
