import assert from 'node:assert/strict';
import path from 'node:path';
import { bounded } from '../wechat-appservice.mjs';
import { hashFiles } from './evidence.mjs';

/** Semantic checks use native nodes and explicit dispatch, never claim mouse input. */
export async function verifyTasks(mini, run, evidence, save, onWitness = async () => {}) {
  evidence.scope = 'native WXML, explicit tap/input dispatch; physical input and device pending';
  async function witness(label, expected, marker) {
    for (let attempt = 0; attempt < 50; attempt++) {
      const nodes = JSON.parse(await bounded(mini.evaluate(() => new Promise(resolve => {
        wx.createSelectorQuery().selectAll('.task, .check, .remove, #reverse, #clear, #toggle-list, #add-task, #summary, #task-input, #empty, #hidden')
          .fields({ id: true, dataset: true, rect: true }).exec(result => resolve(result[0]));
      }).then(JSON.stringify)), label));
      const rows = nodes.filter(node => node.dataset.task).map(node => ({
        id: node.dataset.task, done: node.dataset.done, local: node.dataset.local,
        index: node.dataset.index, title: node.dataset.title,
      }));
      evidence.pending = { label, nodes, rows };
      const summary = nodes.find(node => node.id === 'summary')?.dataset;
      const controls = ['reverse', 'clear', 'toggle-list', 'add-task', 'task-input',
        ...expected.flatMap(row => [`check-${row.id}`, `remove-${row.id}`])];
      const ready = controls.every(id => nodes.some(node => node.id === id))
        && (marker === 'hidden' || (summary?.total === expected.length
          && summary?.completed === expected.filter(row => row.done).length));
      if (ready && JSON.stringify(rows) === JSON.stringify(expected) && (!marker || nodes.some(node => node.id === marker))) {
        for (const node of nodes) assert(node.right > node.left && node.bottom > node.top, `Invisible ${node.id}`);
        await onWitness(label, expected, marker);
        evidence.checks.push({ label, rows, nodes }); delete evidence.pending;
        await save(); return Object.fromEntries(nodes.filter(node => node.id).map(node => [node.id, node]));
      }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw new Error(`Native task rows did not reach ${label}`);
  }
  const row = (id, index, title, done = false, local = 0) => ({ id, done, local, index, title });
  let expected = [row('1', 0, '喝一杯水'), row('2', 1, '站起来走走'), row('3', 2, '读两页书')];
  let nodes = await witness('initial task list', expected);
  await bounded(mini.screenshot({ path: path.join(run.results, 'preview.png') }), 'Task screenshot');
  evidence.screenshots = await hashFiles(run.results, ['preview.png']);
  await bounded(mini.evaluate(() => {
    const host = getCurrentPages().slice(-1)[0], original = host.setData.bind(host);
    getApp().__tsxPatches = [];
    host.setData = (patch, callback) => { getApp().__tsxPatches.push(JSON.parse(JSON.stringify(patch))); original(patch, callback); };
  }), 'Track actual native patches');
  async function dispatch(dataset, type = 'tap', detail = {}) {
    await bounded(mini.evaluate(async (dataset, type, detail) => {
      await getCurrentPages().slice(-1)[0].__sm_event({ type, currentTarget: { dataset }, detail });
    }, dataset, type, detail), 'Explicit task event dispatch');
  }
  const stale = nodes['check-1'].dataset;
  await dispatch(stale);
  expected[0] = row('1', 0, '喝一杯水', true, 1);
  nodes = await witness('single row update and local state', expected);
  const patches = JSON.parse(await bounded(mini.evaluate(() => JSON.stringify(getApp().__tsxPatches)), 'Read sparse row patches'));
  evidence.singleRowPatches = patches;
  const entries = patches.flatMap(patch => Object.entries(patch));
  assert(entries.some(([key]) => /\.items\[0\]\.node\./.test(key)), 'Changed row must submit leaves');
  for (const [key, value] of entries) {
    assert(value === null || ['string', 'number', 'boolean'].includes(typeof value), 'Single row submitted an aggregate');
    assert(/\.items\[0\]\.node\./.test(key) || /^__sm(?:\.c\d+)*\.v\d*$/.test(key),
      'Single row rewrote a list, another row or an ancestor');
  }
  await dispatch(nodes.reverse.dataset);
  expected = [row('3', 0, '读两页书'), row('2', 1, '站起来走走'), row('1', 2, '喝一杯水', true, 1)];
  nodes = await witness('reorder preserves local state', expected);
  assert.equal(nodes['check-1'].dataset.smTap, stale.smTap);
  await dispatch(stale);
  expected[2] = row('1', 2, '喝一杯水', false, 2);
  nodes = await witness('moved handler targets same task', expected);
  await dispatch(nodes['remove-1'].dataset);
  expected = expected.slice(0, 2);
  nodes = await witness('delete row', expected);
  await dispatch(stale);
  nodes = await witness('deleted handler inactive', expected);
  await dispatch(nodes['task-input'].dataset, 'input', { value: '测试输入' });
  await dispatch(nodes['add-task'].dataset);
  expected.push(row('4', 2, '测试输入'));
  nodes = await witness('input and append', expected);
  const remountStale = nodes['check-4'].dataset;
  await dispatch(remountStale); expected[2] = row('4', 2, '测试输入', true, 1);
  nodes = await witness('new row event', expected);
  await dispatch(nodes['toggle-list'].dataset);
  nodes = await witness('Show removes list', [], 'hidden');
  await dispatch(nodes['toggle-list'].dataset);
  expected[2] = row('4', 2, '测试输入', true, 0);
  nodes = await witness('Show remount resets local state and preserves task data', expected);
  assert.notEqual(nodes['check-4'].dataset.smTap, remountStale.smTap);
  await dispatch(remountStale);
  nodes = await witness('old remount handler inactive', expected);
  await dispatch(nodes.clear.dataset);
  nodes = await witness('empty fallback', [], 'empty');
  await dispatch(nodes['task-input'].dataset, 'input', { value: '重新开始' });
  await dispatch(nodes['add-task'].dataset);
  expected = [row('5', 0, '重新开始')];
  nodes = await witness('append after empty', expected);
  await dispatch(nodes['check-5'].dataset);
  await witness('deferred component and hooks mount correctly', [row('5', 0, '重新开始', true, 1)]);
}
