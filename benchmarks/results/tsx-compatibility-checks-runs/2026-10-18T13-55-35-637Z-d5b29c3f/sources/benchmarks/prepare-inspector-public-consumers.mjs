import assert from 'node:assert/strict';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import { buildInspectorConsumerProject } from './build-inspector-consumers.mjs';
import { auditInspectorPublicSubmissions, inspectorPublicCasePatch } from './shared/inspector-public-consumer.mjs';
import { prepareWeChatProject } from './shared/wechat-evidence.mjs';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), run = runPaths(root, 'inspector-public-consumer-preparation'); await reserveRun(run);
const timings = process.argv.includes('--timings');
const result = { state: 'running', submissions: [],
  limits: 'Build and seal an owned public consumer project; exercise its exact production artifact in a VM with JSON RPC and delayed native callback mocks. No WeChat connection, window, real SDK/DOM validation or performance measurement.' };
const clone = value => JSON.parse(JSON.stringify(value));
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
try {
  assert(!process.env.WECHAT_SKIP_BUILD && !process.env.WECHAT_CONNECT, 'Preparation must build a fresh offline fixture');
  result.project = await prepareWeChatProject(root, run, project => buildInspectorConsumerProject(project, { publicRuntime: true, timings }));
  result.inputs = await hashFiles(root, [...Object.keys(result.project.buildInputs),
    'benchmarks/prepare-inspector-public-consumers.mjs', 'benchmarks/shared/inspector-public-consumer.mjs',
    'benchmarks/shared/wechat-evidence.mjs', 'benchmarks/shared/evidence.mjs']);
  for (const file of Object.keys(result.inputs)) {
    const target = path.join(run.results, 'sources', file); await mkdir(path.dirname(target), { recursive: true });
    await cp(file, target, { force: false, errorOnExist: true });
  }
  let definition;
  const context = vm.createContext({ Page: value => { definition = value; }, setTimeout, clearTimeout, queueMicrotask, console,
    wx: { getPerformance: () => performance } });
  const artifact = 'miniprogram/pages/flat-local/index.js';
  vm.runInContext(await readFile(path.join(result.project.project, artifact), 'utf8'), context);
  const callbacks = [];
  const prototype = { setData(patch, callback) {
    for (const [key, value] of Object.entries(patch)) {
      const match = /^rows\[(\d+)\]\.(text|height|color)$/.exec(key);
      if (match) this.data.rows[Number(match[1])][match[2]] = clone(value);
      else { assert(['label', 'tone', 'color', 'width', 'visible', 'rows'].includes(key)); this.data[key] = clone(value); }
    }
    callbacks.push(callback);
  } };
  const host = Object.assign(Object.create(prototype), { data: {} });
  definition.onLoad.call(host, {}); await tick();
  while (callbacks.length) { callbacks.shift()?.(); await tick(); }
  definition.onReady.call(host);
  assert.equal(host.__renderReady, true); assert.equal(host.data.label, 'initial'); assert.deepEqual(host.data.rows, []);
  assert.throws(() => host.consumerApply({ rows: [] }), /JSON string transport/);
  for (let leg = 0; leg < 3; leg++) for (const caseId of ['dynamic-style', 'leaf-style', 'reorder-show', 'ib-enabled-style', 'clear']) {
    const patch = inspectorPublicCasePatch(caseId), wireJSON = JSON.stringify(patch), id = host.consumerApply(wireJSON);
    const submission = { id, leg, caseId, patch, wireJSON, polls: [] }; result.submissions.push(submission);
    const deadline = Date.now() + 3000;
    let sawUnacknowledged = false;
    while (Date.now() < deadline) {
      await tick();
      const poll = clone(host.consumerStatus(id)); submission.polls.push(poll);
      if (poll.writes.some(w => !w.complete)) {
        assert.equal(poll.state, 'pending'); sawUnacknowledged = true;
      }
      if (poll.state === 'complete') break;
      while (callbacks.length) callbacks.shift()?.();
    }
    assert(sawUnacknowledged, 'Every business operation must await an actual callback');
    assert.equal(submission.polls.at(-1).state, 'complete');
  }
  result.contract = auditInspectorPublicSubmissions(result.submissions);
  const retained = host.consumerApply;
  definition.onUnload.call(host);
  assert.equal(host.setData, prototype.setData); assert(!Object.hasOwn(host, 'setData'));
  assert.equal(host.consumerApply, undefined); assert.equal(retained('{}'), undefined); assert.equal(callbacks.length, 0);
  result.cleanup = { setDataRestored: true, methodsRemoved: true, retainedMethodInactive: true, callbacks: callbacks.length };
  await verifyHashes(root, result.inputs); await verifyHashes(path.join(run.results, 'sources'), result.inputs);
  await verifyHashes(result.project.project, result.project.projectHashes);
  await verifyHashes(path.join(run.results, 'artifacts'), result.project.projectHashes);
  result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
await writeFile(path.join(run.results, 'preparation.json'), JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify({ directory: run.results, state: result.state, contract: result.contract, error: result.error }));
