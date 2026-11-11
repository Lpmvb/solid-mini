import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { runPaths, reserveRun, hashFiles, verifyHashes, completeRun, failRun } from './shared/evidence.mjs';

const root = process.cwd(), sources = process.argv.slice(2);
assert.equal(sources.length, 2, 'Pass the exparser and glass verification.json paths');
const run = runPaths(root, 'tsx-workbench-audit'); await reserveRun(run);
const result = { state: 'running', sources, engines: [], checks: 0 };
const labels = ['initial', 'invalid-add', 'add-confirm', 'cancel-edit', 'invalid-edit', 'save-edit', 'toggle',
  'recursive-touch', 'reorder', 'moved-recursive-event', 'recursive-native-custom-event', 'root-native-custom-event',
  'filter-done', 'search-empty', 'filter-open', 'filter-reset', 'hide', 'retired-event', 'remount', 'delete',
  'loading', 'latest-result', 'stale-result', 'load-error', 'load-retry', 'navigate-detail', 'navigate-back',
  'clear', 'empty-readd', 'unload-loading', 'unload'];
const crucial = {
  initial: { summary: '1/3 已完成', 'nested-heading': '交互检查', 'nested-slot': '递归子任务的验收记录' },
  reorder: { 'state-a': '完成 / 操作 1', 'sub-value-a11': '检查交互:完成' },
  'moved-recursive-event': { 'sub-value-a11': '检查交互:待办' },
  'recursive-native-custom-event': { 'sub-value-a11': '检查交互:完成' },
  'root-native-custom-event': { summary: '3/4 已完成' },
  remount: { 'state-a': '完成 / 操作 0', 'sub-value-a11': '检查交互:待办' },
  'stale-result': { suggestion: '最新建议' },
  'load-error': { 'load-status': 'error' },
  'load-retry': { suggestion: '重试成功' },
  'navigate-detail': { 'detail-summary': '2/3 已完成' },
  'navigate-back': { summary: '2/3 已完成' },
  unload: { 'detail-summary': '0/1 已完成' },
};
try {
  result.inputs = await hashFiles(root, ['benchmarks/audit-tsx-workbench.mjs', ...sources.map(file => path.relative(root, path.resolve(file)))]);
  for (const source of sources) {
    const record = JSON.parse(await readFile(source)), directory = path.dirname(source);
    assert.equal(record.state, 'passed'); assert.deepEqual(record.exceptions, []); assert.equal(record.pendingCheck, undefined);
    assert.equal(record.checks.length, labels.length); assert(!result.engines.includes(record.engine)); result.engines.push(record.engine);
    await verifyHashes(root, record.project.buildInputs);
    await verifyHashes(path.join(directory, 'sources'), record.project.buildInputs);
    await verifyHashes(record.project.project, record.project.projectHashes);
    await verifyHashes(path.join(directory, 'artifacts'), record.project.projectHashes);
    await verifyHashes(directory, record.screenshots);
    const identities = new Map();
    for (const [index, check] of record.checks.entries()) {
      await verifyHashes(directory, check.hashes);
      const checkpoint = JSON.parse(await readFile(path.join(directory, check.file)));
      assert.equal(checkpoint.label, labels[index]);
      const { logical, native, expected } = checkpoint;
      assert.equal(native.value.engine, record.engine);
      for (const [id, value] of Object.entries({ ...expected.text, ...crucial[checkpoint.label] })) {
        const nodes = native.value.texts.filter(node => node.id === id);
        assert.equal(nodes.length, 1); assert.equal(nodes[0].text, value);
        if (value) assert(nodes[0].width > 0 && nodes[0].height > 0);
      }
      for (const id of expected.absent ?? []) assert(!native.value.texts.some(node => node.id === id));
      if (expected.titles) assert.deepEqual(native.value.titles, expected.titles);
      if (expected.progress) assert.deepEqual(native.value.texts.filter(node => node.id === 'progress-value').map(node => node.text), expected.progress);
      assert.equal(logical.trace.lateWrites, 0);
      assert(logical.trace.hosts.every(host => host.pending === 0 && host.peak <= 1));
      if (checkpoint.label !== 'unload') {
        const identity = { id: native.target.id, pid: native.pid };
        if (identities.has(logical.route)) assert.deepEqual(identity, identities.get(logical.route));
        else identities.set(logical.route, identity);
      }
      result.checks++;
    }
    const style = record.initialStyle.native.value;
    assert.deepEqual(style.styles, ['rgb(235, 243, 225)', 'rgb(235, 243, 225)']);
    const nested = style.texts.find(node => node.id === 'sub-value-a11'), sibling = style.texts.find(node => node.id === 'sub-value-a2');
    assert.equal(nested.fontSize, sibling.fontSize);
    assert.equal(record.unload.logical.model.suggestion, '重试成功');
    const retired = record.unload.logical.trace.hosts.filter(host => !host.active);
    assert(retired.some(host => host.kind === 'page')); assert(retired.some(host => host.kind === 'component'));
    assert(record.events.every(event => event.kind === 'Explicit native dataset event in owning host'));
    assert(record.events.some(event => event.id === 'advance' && event.owner.id === 'nested-progress'));
    assert(record.events.some(event => event.id === 'advance' && event.owner.id === 'overview'));
    assert(record.events.some(event => event.id === 'sub-a11' && event.owner.is.endsWith('.recursive/index')));
  }
  assert.deepEqual(result.engines.sort(), ['exparser', 'glass-easel']);
  result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
await writeFile(path.join(run.results, 'audit.json'), JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify({ directory: run.results, ...result }));
