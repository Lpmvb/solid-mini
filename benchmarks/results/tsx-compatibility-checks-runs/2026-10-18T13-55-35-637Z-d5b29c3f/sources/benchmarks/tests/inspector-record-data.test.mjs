import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { assertInspectorRecordData } from '../shared/inspector-record-data.mjs';

test('recording data contract accepts the actual SDK-injected metadata from the preparation failure', async () => {
  const source = new URL('../results/inspector-record-replay-runs/2026-10-17T01-02-22-651Z-6b3ce679/probe.json', import.meta.url);
  const failure = JSON.parse(await readFile(source));
  assert.equal(failure.state, 'failed'); assert.equal(failure.steps.length, 0);
  assertInspectorRecordData(failure.initialBusiness.data, failure.engine.logical.pageId, { tapCount: 0, inputValue: '' });
});

test('recording data contract rejects wrong page identity, missing or extra fields and wrong business data', () => {
  const data = { tapCount: 0, inputValue: '', __webviewId__: 3 }, expected = { tapCount: 0, inputValue: '' };
  for (const broken of [{ ...data, __webviewId__: 4 }, { tapCount: 0, inputValue: '' }, { ...data, extra: true },
    { ...data, tapCount: 1 }, { ...data, inputValue: 'unexpected' }]) {
    assert.throws(() => assertInspectorRecordData(broken, 3, expected));
  }
});
