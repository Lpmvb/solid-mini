import test from 'node:test';
import assert from 'node:assert/strict';
import { upstreamTestNames, assertUpstreamTestLog } from '../upstream-test-log.mjs';

const summary = (count, prefix = '# ') => ['tests ' + count, 'pass ' + count,
  'fail 0', 'cancelled 0', 'skipped 0', 'todo 0'].map(line => prefix + line).join('\n');

test('upstream audit accepts added named tests in TAP and spec reports', () => {
  const names = upstreamTestNames("test('existing', () => {}); test('new regression', async () => {});");
  assert.deepEqual(names, ['existing', 'new regression']);
  assertUpstreamTestLog('ok 1 - existing\nok 2 - new regression\n' + summary(2), names);
  assertUpstreamTestLog('\u2714 existing (1ms)\n\u2714 new regression (2ms)\n' + summary(2, '\u2139 '), names);
});

test('upstream audit rejects stale totals and incomplete or skipped success reports', () => {
  const names = ['existing', 'new regression'];
  const valid = 'ok 1 - existing\nok 2 - new regression\n' + summary(2);
  for (const invalid of [valid.replace('tests 2', 'tests 1'), valid.replace('pass 2', 'pass 1'),
    valid.replace('ok 2 - new regression', 'ok 2 - unrelated'), valid.replace('skipped 0', 'skipped 1'),
    valid + '\nok 3 - existing', valid.replace('fail 0', 'fail 1')]) {
    assert.throws(() => assertUpstreamTestLog(invalid, names));
  }
});

test('upstream audit refuses unknown or duplicate test inventories', () => {
  assert.throws(() => upstreamTestNames('test(dynamicName, () => {});'));
  assert.throws(() => upstreamTestNames('const noTests = true;'));
  assert.throws(() => assertUpstreamTestLog('', ['same', 'same']));
});
