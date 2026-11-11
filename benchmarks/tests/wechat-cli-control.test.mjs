import assert from 'node:assert/strict';
import test from 'node:test';
import { requireWeChatCliSuccess, waitForAbsentWeChatTargets } from '../shared/wechat-cli-control.mjs';

test('CLI application errors are rejected even when the child exited zero', () => {
  assert.throws(() => requireWeChatCliSuccess("[error] { code: 10, message: 'window limit' }"), /window limit/);
  assert.throws(() => requireWeChatCliSuccess('initializing\n✖ Fetching permissions'), /Fetching permissions/);
  assert.equal(requireWeChatCliSuccess('✔ close\n'), '✔ close\n');
});

test('already-started IDE warning needs a subsequent same-port connection and successful auto', () => {
  const warning = '✖ IDE may already started at port 43270, trying to connect';
  const connected = '✔ IDE server started successfully, listening on http://127.0.0.1:43270';
  const success = `${warning}\n\n${connected}\n- preparing\n✔ auto\n`;
  assert.equal(requireWeChatCliSuccess(success), success);
  for (const output of [warning, `${warning}\n${connected}`, `${connected}\n${warning}\n✔ auto`,
    success.replace(':43270', ':43271'), success + '✖ Fetching permissions\n',
    success + '[error] {code:10}\n']) assert.throws(() => requireWeChatCliSuccess(output));
});

test('close acknowledgement waits for all exact targets, ignoring foreign windows', async () => {
  const frames = [[{ id: 1 }, { id: 2 }, { id: 99 }], [{ id: 2 }, { id: 99 }], [{ id: 99 }]];
  let elapsed = 0, reads = 0;
  const result = await waitForAbsentWeChatTargets(async () => frames[reads++], [1, 2], {
    now: () => elapsed, wait: async ms => { elapsed += ms; },
  });
  assert.equal(reads, 3); assert.equal(elapsed, 200); assert.deepEqual(result, [{ id: 99 }]);
});

test('a close timeout neither resubmits close nor suppresses a snapshot failure', async () => {
  let elapsed = 0, reads = 0;
  await assert.rejects(waitForAbsentWeChatTargets(async () => { reads++; return [{ id: 7 }]; }, [7], {
    timeout: 250, now: () => elapsed, wait: async ms => { elapsed += ms; },
  }), /exact targets still present: 7/);
  assert.equal(reads, 3);
  await assert.rejects(waitForAbsentWeChatTargets(async () => { throw Error('relay unavailable'); }, [7]), /relay unavailable/);
});
