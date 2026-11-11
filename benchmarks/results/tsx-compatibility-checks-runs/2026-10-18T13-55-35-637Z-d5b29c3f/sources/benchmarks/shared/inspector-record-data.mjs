import assert from 'node:assert/strict';

export function assertInspectorRecordData(data, pageId, expected) {
  assert.deepEqual(Object.keys(data).sort(), ['__webviewId__', 'inputValue', 'tapCount']);
  assert.equal(data.__webviewId__, pageId, 'SDK page identity must match the captured logical page');
  assert.deepEqual({ tapCount: data.tapCount, inputValue: data.inputValue }, expected);
}
