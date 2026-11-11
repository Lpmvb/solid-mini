import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { bounded, navigate } from './wechat-appservice.mjs';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), source = process.argv[2], existingFile = process.argv[3];
const prior = JSON.parse(await readFile(source));
assert.equal(prior.state, 'complete'); assert.equal(prior.checks.length, 42); assert(prior.renderRoots);
const run = runPaths(root, 'dual-list-render-roots'); await reserveRun(run);
const result = { state: 'running', source,
  scope: 'A separate fresh mount in the completed split-render fixture, using its existing window. Verify simultaneous 5000+5000 SDK witnesses and independently every actual browser DOM row. No performance measurement or change to historical failed scenes.' };
let mini, relay;
try {
  result.inputs = await hashFiles(root, ['benchmarks/verify-dual-list-render-roots.mjs', source,
    'benchmarks/wechat-appservice.mjs', 'benchmarks/shared/evidence.mjs']);
  let existing;
  if (existingFile) {
    existing = JSON.parse(await readFile(existingFile));
    assert.equal(existing.source, source); assert.equal(existing.state, 'failed');
    result.existingScene = await hashFiles(root, [existingFile, path.join(path.dirname(existingFile), 'witness.json')]);
    result.scope = 'Read-only verification of the existing 5000+5000 split-render scene after a DOM selector mistake. No navigation, data operations or rerun of the workload. The original verifier remains failed.';
  }
  await verifyHashes(prior.project.path, prior.project.hashes);
  mini = await bounded(automator.connect({ wsEndpoint: `ws://127.0.0.1:${prior.port}` }), 'Connect completed split-render fixture');
  relay = await bounded(automator.connect({ wsEndpoint: 'ws://127.0.0.1:9518' }), 'Connect discovery relay');
  const invoke = (service, method, ...args) => bounded(relay.evaluate((service, method, args) =>
    top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', service, method, ...args), service, method, args), method);
  const service = (method, ...args) => invoke('IWebviewManagerServiceMain', method, ...args);
  const preserved = [752, 757, 759, 762, 764, 792, 794, 801, 802, 803, 824, 825, 826, 833];
  const processes = async () => Object.fromEntries(await Promise.all(preserved.map(async id => [id, await service('getProcessId', id)])));
  result.processesBefore = await processes();
  const identity = JSON.parse(await bounded(mini.evaluate(() => JSON.stringify({ build: getApp().__benchmarkBuild,
    origin: location.origin })), 'Read split-render identity'));
  assert.equal(identity.build, prior.project.buildId);
  const targets = await invoke('IProxyService', 'getWebContentsSnapshot');
  const ui = targets.find(target => target.url.startsWith('file:') &&
    new URL(target.url).searchParams.get('projectpath') === prior.project.path);
  assert(ui, 'Bind the exact completed architecture variant, not another copy with the historical build marker');
  if (!existing) await navigate(mini, '/pages/index/index');
  const rows = Array.from({ length: 5000 }, (_, id) => ({ id, amount: id % 40, city: `city-${id % 7}` }));
  const witness = JSON.parse(await bounded(mini.evaluate(async (rows, existing) => {
    const panel = getCurrentPages().slice(-1)[0].selectComponent('#panel');
    if (!existing) panel.listOperate({ type: 'install', rows: JSON.parse(JSON.stringify(rows)) });
    return JSON.stringify(await panel.listWitness());
  }, rows, !!existing), 'Independent simultaneous split-render witness', 120000));
  if (existing) assert.deepEqual(witness, JSON.parse(await readFile(path.join(path.dirname(existingFile), 'witness.json'))));
  assert.equal(witness.trace.pending, 0); assert.equal(witness.trace.peak, 1);
  assert.equal(witness.trace.callbacks, witness.trace.patches.length);
  assert.equal(witness.trace.patches.length, 2);
  assert.deepEqual(Object.keys(JSON.parse(witness.trace.patches[1])).sort(), ['items', 'mirror']);
  assert.deepEqual(witness.model, rows);
  for (const key of ['items', 'mirror']) assert.deepEqual(witness.data[key], rows);
  for (const surface of witness.surfaces) assert.deepEqual(surface.rows, rows);
  for (const nodes of witness.nodes.slice(0, 2)) assert.deepEqual(nodes.map(node => node.dataset), rows);
  await writeFile(path.join(run.results, 'witness.json'), JSON.stringify(witness) + '\n', { flag: 'wx' });
  const current = await invoke('IProxyService', 'getWebContentsSnapshot');
  const view = current.find(target => target.url === identity.origin + '/__pageframe__/pages/index/index');
  assert(view); result.view = { ...view, pid: await service('getProcessId', view.id) }; assert(result.view.pid > 0);
  await service('attachDebugger', view.id);
  const domResult = await service('sendDebuggerCommand', view.id, 'Runtime.evaluate', { returnByValue: true,
    expression: `(()=>{const roots=[...document.querySelectorAll('wx-list-rows')];
      const branch=(node,name)=>[...node.querySelectorAll('[class]')].find(child=>child.classList.contains((child.getAttribute('exparser:info-class-prefix')||'')+name))?.textContent??null;
      return {rows:roots.map(root=>[...root.querySelectorAll('[data-id][data-amount][data-city]')].map(node=>({
      dataset:{...node.dataset},width:node.getBoundingClientRect().width,height:node.getBoundingClientRect().height,
      className:node.className,prefix:node.getAttribute('exparser:info-class-prefix')||'',
      high:branch(node,'panel-high'),low:branch(node,'panel-low')}))),
      roots:roots.map(node=>({id:node.getAttribute('exparser:info-attr-id'),is:node.getAttribute('is')})),
      counter:globalThis.$gwxc,render:String(globalThis.__wxAppCode__['components/row-surface/index.wxml'])}})()` });
  assert(!domResult.exceptionDetails, JSON.stringify(domResult.exceptionDetails));
  const dom = domResult.result.value;
  await writeFile(path.join(run.results, 'dom.json'), JSON.stringify(dom) + '\n', { flag: 'wx' });
  assert.equal(dom.roots.length, 2); assert.match(dom.render, /\$gwxc=0/);
  assert.deepEqual(dom.roots.map(root => root.id), ['primary', 'mirror']);
  for (const [list, nodes] of dom.rows.entries()) {
    assert.equal(nodes.length, rows.length); assert.equal(new Set(nodes.map(node => node.dataset.id)).size, rows.length);
    for (const [index, node] of nodes.entries()) {
      for (const [key, value] of Object.entries(rows[index])) assert.equal(node.dataset[key], String(value));
      assert(node.width > 0 && Math.abs(node.height - 24) < .1);
      assert.equal(node.className, node.prefix + (list ? 'mirror-row' : 'panel-row'));
      assert.equal(node.high, list === 0 && rows[index].amount >= 20 ? 'HIGH' : null);
      assert.equal(node.low, list === 0 && rows[index].amount < 20 ? 'LOW' : null);
    }
  }
  result.processesAfter = await processes(); assert.deepEqual(result.processesAfter, result.processesBefore);
  assert.equal(await service('getProcessId', view.id), result.view.pid);
  result.verified = { primary: 5000, mirror: 5000, independentDom: true, order: true, fields: true,
    branches: true, layout: true, sharedFrame: true, childPropertyBoundaries: true, callback: true,
    preservedProcessIdentities: true };
  result.artifacts = await hashFiles(run.results, ['witness.json', 'dom.json']);
  await verifyHashes(root, result.inputs); await verifyHashes(prior.project.path, prior.project.hashes);
  if (result.existingScene) await verifyHashes(root, result.existingScene);
  result.state = 'complete';
  await writeFile(path.join(run.results, 'verification.json'), JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
  completeRun(run); console.log(JSON.stringify({ directory: run.results, verified: result.verified }));
} catch (error) {
  result.state = 'failed'; result.error = error.stack ?? String(error);
  await writeFile(path.join(run.results, 'verification.json'), JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
  failRun(run, error); throw error;
} finally { mini?.disconnect(); relay?.disconnect(); }
