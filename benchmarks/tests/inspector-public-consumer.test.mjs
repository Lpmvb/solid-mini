import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { build } from 'esbuild';
import { callLongRunningTracked } from '../wechat-long-call.mjs';
import { assertInspectorConsumerTransport, auditInspectorPublicOperation, auditInspectorPublicSubmissions,
  inspectorPublicCasePatch } from '../shared/inspector-public-consumer.mjs';

const clone = value => JSON.parse(JSON.stringify(value));
const bundle = await build({ bundle: true, write: false, platform: 'node', format: 'cjs', conditions: ['default'],
  stdin: { resolveDir: process.cwd(), contents: `import {registerInspectorPublicConsumer} from './benchmarks/wechat/inspector-public-consumer.mjs';
    import {flush} from './src/index.ts';globalThis.flush=flush;registerInspectorPublicConsumer({timings:globalThis.timingEnabled});` } });
function fixture(timingEnabled = false) {
  let definition;
  const context = vm.createContext({ Page: value => { definition = value; }, queueMicrotask, setTimeout, clearTimeout, console,
    timingEnabled, wx: { getPerformance: () => performance } });
  vm.runInContext(bundle.outputFiles[0].text, context);
  const callbacks = [], patches = [];
  const prototype = { setData(patch, callback) {
    patches.push(clone(patch));
    for (const [key, value] of Object.entries(patch)) {
      const match = /^rows\[(\d+)\]\.(\w+)$/.exec(key);
      if (match) this.data.rows[Number(match[1])][match[2]] = clone(value);
      else this.data[key] = clone(value);
    }
    callbacks.push(callback);
  } };
  const host = Object.assign(Object.create(prototype), { data: {} });
  context.host = host;
  const app = {};
  context.getApp = () => app; context.getCurrentPages = () => [host];
  const mini = { evaluate: async (fn, ...args) => vm.runInContext(`(${fn})`, context)(...args) };
  const apply = patch => host.consumerApply(JSON.stringify(patch));
  const flush = () => context.flush();
  const release = () => { while (callbacks.length) { callbacks.shift()?.(); flush(); } };
  definition.onLoad.call(host, {}); flush(); release(); definition.onReady.call(host);
  return { host, apply, flush, release, patches, mini, app, unload: () => definition.onUnload.call(host), prototype };
}
const rows = [{ id: 'a', text: 'alpha', height: 31, color: '#aabbcc' },
  { id: 'b', text: 'beta', height: 37, color: '#112233' }];

test('a lost submission acknowledgement retrieves the same public commit with primitive result transport', async () => {
  const f = fixture(true), evaluate = f.mini.evaluate, before = f.patches.length;
  let lost = false, objectResults = 0, archivedId;
  f.mini.evaluate = async (fn, ...args) => {
    const value = await evaluate(fn, ...args);
    if (value && typeof value === 'object') objectResults++;
    if (!lost && String(fn).includes("state: 'running'")) {
      lost = true; throw Error('timeout waiting for automator response');
    }
    return value;
  };
  const id = await callLongRunningTracked(f.mini, 'consumerApply', 2000, {
    onResult(value) { archivedId = value; },
  }, JSON.stringify({ rows }));
  f.flush(); f.release();
  const status = await callLongRunningTracked(f.mini, 'consumerStatus', 2000, {}, id);
  assert.equal(id, 0); assert.equal(archivedId, id); assert.equal(status.state, 'complete');
  assert.equal(f.patches.length, before + 1); assert.equal(f.host.consumerStatus(1), null);
  assert.equal(objectResults, 0); assert.equal(Object.keys(f.app.__benchmarkLongCalls).length, 0);
  assert.deepEqual(clone(status.data.rows), rows); f.unload();
});

test('performance timing remains pending until the real native callback and excludes later status polling', async () => {
  const f = fixture(true), id = f.apply({ rows }); f.flush();
  assert.equal(f.host.consumerStatus(id).timing.callbackMs, null);
  f.release(); const timing = clone(f.host.consumerStatus(id).timing);
  assert(timing.callbackMs >= timing.synchronousMs && timing.synchronousMs >= 0);
  assert.equal(timing.clock, 'wx.getPerformance().now');
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.deepEqual(clone(f.host.consumerStatus(id).timing), timing); f.unload();
});

test('public scalar/list commits require native callbacks and share one bridge request', () => {
  const f = fixture(), before = f.patches.length;
  const id = f.apply({ label: 'styled', rows });
  f.flush();
  assert.equal(f.host.consumerStatus(id).state, 'pending');
  assert.equal(f.patches.length, before + 1);
  assert.deepEqual(f.patches.at(-1), { label: 'styled', rows });
  assert.throws(() => f.apply({ width: 90 }), /pending/);
  f.release(); assert.equal(f.host.consumerStatus(id).state, 'complete'); f.unload();
});

test('leaf updates, reorder, cleanup and independently replayed native patches retain public semantics', () => {
  const f = fixture(), submissions = [];
  for (const patch of [{ rows }, { 'rows[0].text': 'changed', visible: false },
    { rows: [rows[1], { ...rows[0], text: 'changed' }], visible: true }, { rows: [] }]) {
    const id = f.apply(patch); f.flush();
    const pending = clone(f.host.consumerStatus(id)); f.release();
    submissions.push({ id, patch, wireJSON: JSON.stringify(patch), polls: [pending, clone(f.host.consumerStatus(id))] });
  }
  assert.deepEqual(submissions[1].polls.at(-1).writes[0].patch, { visible: false, 'rows[0].text': 'changed' });
  const audit = auditInspectorPublicSubmissions(submissions);
  assert.equal(audit.jobs, 4); assert.equal(audit.writes, 4); assert.deepEqual(audit.final.rows, []);
  const old = f.host.consumerApply, count = f.patches.length;
  f.unload(); assert.equal(f.host.setData, f.prototype.setData); assert(!Object.hasOwn(f.host, 'setData'));
  assert.equal(f.host.consumerApply, undefined); assert.equal(old({ label: 'late' }), undefined);
  f.flush(); assert.equal(f.patches.length, count);
});

test('public submission audit rejects false callback completion and self-consistent wrong business patches', () => {
  const f = fixture(), id = f.apply({ width: 123 }); f.flush();
  const pending = clone(f.host.consumerStatus(id)); f.release();
  const final = clone(f.host.consumerStatus(id)), submission = { id, patch: { width: 123 },
    wireJSON: '{"width":123}', polls: [pending, final] };
  assert.equal(auditInspectorPublicSubmissions([submission]).jobs, 1);
  const missing = clone(submission); missing.polls.at(-1).writes[0].complete = false;
  assert.throws(() => auditInspectorPublicSubmissions([missing]));
  const wrong = clone(submission); wrong.polls.at(-1).writes[0].patch.width = 124;
  assert.throws(() => auditInspectorPublicSubmissions([wrong]));
  const borrowed = clone(submission); borrowed.polls.at(-1).writes = [];
  assert.throws(() => auditInspectorPublicSubmissions([borrowed])); f.unload();
});

test('cross-context RPC objects are rejected before mutation while JSON transport builds local public rows', () => {
  const f = fixture(), count = f.patches.length;
  assert.throws(() => f.host.consumerApply({ rows }), /JSON string/);
  assert.equal(f.patches.length, count);
  const id = f.host.consumerApply(JSON.stringify({ rows }));
  f.flush(); f.release();
  assert.equal(f.host.consumerStatus(id).state, 'complete');
  assert.deepEqual(clone(f.host.data.rows), rows); f.unload();
});

test('consumer audit transport distinguishes public JSON boundaries from native callMethod', () => {
  assertInspectorConsumerTransport({ businessTransport: 'automator-page-callMethod' });
  assertInspectorConsumerTransport({ publicRuntime: true, businessTransport: 'automator-page-callMethod-json-string' });
  assert.throws(() => assertInspectorConsumerTransport({ publicRuntime: true, businessTransport: 'automator-page-callMethod' }));
  assert.throws(() => assertInspectorConsumerTransport({ publicRuntime: false, businessTransport: 'automator-page-callMethod-json-string' }));
});

test('consumer steps reject borrowed, duplicated or mismatched public submissions', () => {
  const submission = { id: 3, patch: { color: '#abcdef', width: 147 } };
  auditInspectorPublicOperation(submission, 3, 'ib-enabled-style', { id: 3, state: 'complete' });
  assert.throws(() => auditInspectorPublicOperation(submission, 4, 'ib-enabled-style', { id: 3, state: 'complete' }));
  assert.throws(() => auditInspectorPublicOperation(submission, 3, 'ib-enabled-style', { id: 2, state: 'complete' }));
  assert.throws(() => auditInspectorPublicOperation(submission, 3, 'leaf-style', { id: 3, state: 'complete' }));
  assert.throws(() => auditInspectorPublicOperation(undefined, 3, 'ib-enabled-style', { id: 3, state: 'complete' }));
  assert.equal(inspectorPublicCasePatch('event'), undefined);
});
