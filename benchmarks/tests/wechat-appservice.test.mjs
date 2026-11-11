import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { callBounded, current, navigate } from '../wechat-appservice.mjs';

function fixture(pages) {
  const context = vm.createContext({ getCurrentPages: () => pages });
  const retained = [];
  const mini = { evaluate: async (fn, ...args) => {
    const value = await vm.runInContext(`(${fn})`, context)(...args);
    if (value && typeof value === 'object') retained.push(value);
    return value;
  } };
  return { mini, retained };
}

test('bounded calls await asynchronous results and return complete JSON without SDK object roots', async () => {
  let calls = 0;
  const expected = { rows: [{ id: 7, text: 'a\n"\\' }], empty: null, zero: 0 };
  const { mini, retained } = fixture([{ async witness(id) {
    calls++; assert.equal(id, 7); await Promise.resolve(); return expected;
  } }]);
  assert.deepEqual(await callBounded(mini, 'witness', 1000, 7), expected);
  assert.equal(calls, 1); assert.deepEqual(retained, []);
});

test('bounded calls preserve primitive and undefined returns', async () => {
  const { mini, retained } = fixture([{ echo(value) { return value; } }]);
  for (const value of [undefined, null, false, 0, 'text']) {
    assert.equal(await callBounded(mini, 'echo', 1000, value), value);
  }
  assert.deepEqual(retained, []);
});

test('bounded calls propagate missing methods, rejection and serialization errors without retries', async () => {
  let calls = 0;
  const circular = {}; circular.self = circular;
  const { mini } = fixture([{ async fail() { calls++; throw new Error('native failure'); },
    cycle() { calls++; return circular; } }]);
  await assert.rejects(callBounded(mini, 'missing', 1000), /Page method missing/);
  await assert.rejects(callBounded(mini, 'fail', 1000), /native failure/);
  await assert.rejects(callBounded(mini, 'cycle', 1000), /circular/i);
  assert.equal(calls, 2);
});

test('bounded timeout does not submit a slow operation again', async () => {
  let calls = 0;
  const { mini } = fixture([{ pending() { calls++; return new Promise(() => {}); } }]);
  await assert.rejects(callBounded(mini, 'pending', 5), /timed out after 5 ms/);
  assert.equal(calls, 1);
});

test('current and navigation decode page state without retaining the page data object', async () => {
  const pages = [], { mini, retained } = fixture(pages);
  assert.equal(await current(mini), null);
  const page = { route: 'old', data: { rows: [{ id: 1 }] }, __renderReady: true };
  pages.push(page);
  assert.deepEqual(await current(mini), { route: 'old', data: page.data, ready: true });
  let launches = 0;
  mini.callWxMethod = async (name, options) => {
    assert.equal(name, 'reLaunch'); assert.equal(options.url, '/new');
    assert.equal(page.__renderReady, false); launches++;
    pages[0] = { route: 'new', data: { rows: [{ id: 2 }] }, __renderReady: true };
  };
  assert.deepEqual(await navigate(mini, '/new'), { route: 'new', data: pages[0].data, ready: true });
  assert.equal(launches, 1); assert.deepEqual(retained, []);
});
