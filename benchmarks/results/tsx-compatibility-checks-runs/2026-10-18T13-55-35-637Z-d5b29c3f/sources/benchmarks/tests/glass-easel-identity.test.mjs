import assert from 'node:assert/strict';
import test from 'node:test';
import { readGlassEaselIdentity } from '../shared/glass-easel-identity.mjs';

const engine = { app: { id: 1 }, view: { id: 2 }, context: { id: 3 } };
const expected = [{ id: 7, amount: 19 }, { id: 8, amount: 20 }];
function fixture(ids = [10, 11]) {
  return {
    logical: ids.map((nativeId, i) => ({ nativeId, backendId: nativeId,
      expectedId: expected[i].id, reverseMatches: true })),
    view: ids.map((nativeId, i) => ({ nativeId, reverseMatches: true,
      dataset: expected[i], height: 32, width: 390 })),
  };
}
function mini(data) {
  return { async evaluate(_fn, id) {
    return JSON.stringify({ result: { value: id === engine.app.id ? data.logical : data.view } });
  } };
}

test('glass identity uses live maps on both sides and allows ID reuse between captures', async () => {
  for (const ids of [[10, 11], [11, 10]]) {
    const result = await readGlassEaselIdentity(mini(fixture(ids)), engine, expected);
    assert.equal(result.hosts, 2); assert.equal(result.uniqueNativeIds, 2);
  }
  assert.equal((await readGlassEaselIdentity(mini({ logical: [], view: [] }), engine, [])).hosts, 0);
});

test('glass identity archives the logical read before a failed view read', async () => {
  const events = [], data = fixture();
  const target = mini(data), evaluate = target.evaluate;
  target.evaluate = async (...args) => {
    events.push(['read', args[1]]);
    if (args[1] === engine.view.id) throw Error('view unavailable');
    return evaluate(...args);
  };
  await assert.rejects(() => readGlassEaselIdentity(target, engine, expected, {
    onStage: name => events.push(['stage', name]),
    onRead: async (name, value) => { assert.deepEqual(value, data.logical); events.push(['archived', name]); },
  }), /view unavailable/);
  assert.deepEqual(events, [['stage', 'logical'], ['read', 1], ['archived', 'logical'], ['stage', 'view'], ['read', 2]]);
});

test('glass identity stops before the next read when archival fails', async () => {
  const ids = [], data = fixture(), target = mini(data), evaluate = target.evaluate;
  target.evaluate = async (...args) => { ids.push(args[1]); return evaluate(...args); };
  await assert.rejects(() => readGlassEaselIdentity(target, engine, expected, {
    onRead: async () => { throw Error('archive failed'); },
  }), /archive failed/);
  assert.deepEqual(ids, [engine.app.id]);
});

for (const [name, mutate] of [
  ['missing IDs', d => { d.logical = []; }],
  ['duplicate logical IDs', d => { d.logical[1] = { ...d.logical[0], expectedId: 8 }; }],
  ['duplicate view IDs', d => { d.view[1].nativeId = d.view[0].nativeId; }],
  ['logical map overwrite', d => { d.logical[0].reverseMatches = false; }],
  ['view map overwrite', d => { d.view[0].reverseMatches = false; }],
  ['cross-end identity mismatch', d => { d.logical[0].expectedId = 8; }],
  ['wrong actual DOM data', d => { d.view[0].dataset = expected[1]; }],
]) test(`glass identity rejects ${name}`, async () => {
  const data = fixture(); mutate(data);
  await assert.rejects(() => readGlassEaselIdentity(mini(data), engine, expected));
});
