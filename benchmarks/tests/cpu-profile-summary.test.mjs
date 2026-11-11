import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeCpuProfile } from '../cpu-profile-summary.mjs';

const frame = functionName => ({ functionName, url: 'sdk.js', lineNumber: 1, columnNumber: 0 });
const fixture = () => ({ startTime: 100, endTime: 6100,
  nodes: [{ id: 1, callFrame: frame('(root)'), children: [2, 4] },
    { id: 2, callFrame: frame('recursive'), children: [3] },
    { id: 3, callFrame: frame('recursive') }, { id: 4, callFrame: frame('(idle)') }],
  samples: [2, 3, 4], timeDeltas: [1000, 2000, 3000] });

test('CPU summary preserves weighted self time, recursive call sites, idle and full ancestry', () => {
  const result = summarizeCpuProfile(fixture());
  assert.equal(result.spanMs, 6); assert.equal(result.sampledMs, 6);
  assert.deepEqual(result.self.map(row => [row.id, row.sampledMs]), [[4, 3], [3, 2], [2, 1]]);
  assert.deepEqual(result.inclusive.map(row => [row.id, row.sampledMs]), [[1, 6], [2, 3], [4, 3], [3, 2]]);
  assert.deepEqual(result.self.find(row => row.id === 3).stack.map(row => row.id), [1, 2, 3]);
  assert.equal(result.self[0].share, 0.5);
});
for (const [name, mutate] of [
  ['delta count mismatch', p => p.timeDeltas.pop()],
  ['negative delta', p => p.timeDeltas[0] = -1],
  ['nonfinite delta', p => p.timeDeltas[0] = Infinity],
  ['unknown sample', p => p.samples[0] = 99],
  ['duplicate node', p => p.nodes.push(p.nodes[1])],
  ['multiple parents', p => p.nodes[3].children = [3]],
  ['unknown child', p => p.nodes[1].children = [99]],
  ['disconnected cycle', p => { p.nodes[0].children = [4]; p.nodes[2].children = [2]; }],
  ['root cycle', p => p.nodes[3].children = [1]],
  ['invalid clock', p => p.endTime = NaN],
  ['no weighted samples', p => p.timeDeltas.fill(0)],
]) test('CPU summary rejects ' + name, () => {
  const profile = fixture(); mutate(profile); assert.throws(() => summarizeCpuProfile(profile));
});
