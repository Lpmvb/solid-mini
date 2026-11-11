import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { waitForWeChatBuild } from '../wechat-ready.mjs';

test('SDK socket readiness waits for App registration on the same connection', async () => {
  let reads = 0, waits = 0;
  const mini = { evaluate: async fn => vm.runInNewContext(`(${fn})()`, {
    getApp: () => ++reads < 3 ? undefined : { __benchmarkBuild: 'wanted' },
  }) };
  await waitForWeChatBuild(mini, { buildId: 'wanted' }, { wait: async () => { waits++; } });
  assert.equal(reads, 3);
  assert.equal(waits, 2);
});

test('a defined wrong identity and unrelated RPC errors fail without readiness retries', async () => {
  const wait = async () => assert.fail('Must not wait after an identified failure');
  await assert.rejects(waitForWeChatBuild({ evaluate: async () => 'other' }, { buildId: 'wanted' }, { wait }),
    error => error.code === 'WECHAT_BUILD_MISMATCH');
  await assert.rejects(waitForWeChatBuild({ evaluate: async () => { throw new Error('transport closed'); } },
    { buildId: 'wanted' }, { wait }), /transport closed/);
});

test('missing App and marker exhaust a bounded wait, and callers without identity keep their contract', async () => {
  await assert.rejects(waitForWeChatBuild({ evaluate: async () => null },
    { buildId: 'wanted', timeout: 5 }, { wait: async () => new Promise(resolve => setTimeout(resolve, 1)) }),
    /build not ready after 5 ms/);
  await waitForWeChatBuild({ evaluate: async () => assert.fail('No identity requested') }, {});
});
