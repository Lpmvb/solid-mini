import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import automator from 'miniprogram-automator';
import { bounded } from './wechat-appservice.mjs';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), source = process.argv[2], captured = process.argv[3];
const prior = JSON.parse(await readFile(source)); assert.equal(prior.state, 'complete');
const view = prior.captures.find(capture => capture.target.url.includes('/__pageframe__/'));
assert(view.events.some(event => event.message?.text.includes('Dom limit exceeded')));
const run = runPaths(root, 'dual-list-dom-limit'); await reserveRun(run);
const result = { state: 'running', source,
  scope: 'Read the compiled WXML factory and render wrapper from the exact failed view without executing them there. Replay only that compiled template in isolated Node VM contexts. This tests a per-render virtual-node construction guard, not physical device DOM capacity or framework performance.' };
let mini;
try {
  result.inputs = await hashFiles(root, ['benchmarks/probe-dual-list-dom-limit.mjs', source,
    'benchmarks/wechat-appservice.mjs', 'benchmarks/shared/evidence.mjs']);
  if (captured) {
    const previous = JSON.parse(await readFile(captured));
    assert.equal(previous.source, source);
    result.captured = await hashFiles(root, [captured]);
    result.actual = previous.actual;
  } else {
  mini = await bounded(automator.connect({ wsEndpoint: 'ws://127.0.0.1:9518' }), 'Connect template capture relay');
  const service = (method, ...args) => bounded(mini.evaluate((method, args) =>
    top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', 'IWebviewManagerServiceMain', method, ...args), method, args), method);
  assert.equal(await service('getProcessId', view.target.id), view.pid);
  await service('attachDebugger', view.target.id);
  const evaluate = async expression => {
    const response = await service('sendDebuggerCommand', view.target.id, 'Runtime.evaluate', { expression, returnByValue: true });
    assert(!response.exceptionDetails, JSON.stringify(response.exceptionDetails)); return response.result.value;
  };
  result.actual = await evaluate(`(()=>({factory:String(globalThis.$gwx),
    render:String(globalThis.__wxAppCode__['components/panel/index.wxml']),counter:globalThis.$gwxc,
    version:globalThis.__wxml_comp_version__,rows:document.querySelectorAll('.panel-row,.mirror-row').length}))()`);
  result.checkLive = async () => {
    result.after = await evaluate(`(()=>({counter:globalThis.$gwxc,rows:document.querySelectorAll('.panel-row,.mirror-row').length}))()`);
    assert.deepEqual(result.after, { counter: result.actual.counter, rows: result.actual.rows });
    assert.equal(await service('getProcessId', view.target.id), view.pid);
  };
  }
  assert.equal(result.actual.counter, 16000);
  assert.match(result.actual.factory, /\$gwxc\+\+;if\(\$gwxc>=16000\)/);
  assert.match(result.actual.render, /\$gwxc=0/);
  await writeFile(path.join(run.results, 'compiled-wxml.js'), result.actual.factory + '\n', { flag: 'wx' });
  result.cases = [];
  for (const [primary, mirror] of [[100, 100], [1000, 1000], [5000, 0], [0, 5000], [5000, 5000]]) {
    const context = vm.createContext({ console: { log() {}, warn() {}, error() {} } });
    vm.runInContext(`var window=globalThis;var $gwxc=0;var __WXML_GLOBAL__={};var __wxAppCode__={};var $gwx=${result.actual.factory};
      var render=$gwx('./components/panel/index.wxml');`, context, { timeout: 10000 });
    const rows = n => Array.from({ length: n }, (_, id) => ({ id, amount: id % 40, city: `city-${id % 7}` }));
    context.input = { title: 'initial', visible: true, items: rows(primary), mirror: rows(mirror) };
    const entry = { primary, mirror };
    try {
      const tree = vm.runInContext('render(input,{},{})', context, { timeout: 10000 });
      const counts = {};
      const visit = node => { if (!node || typeof node !== 'object') return;
        counts[node.tag] = (counts[node.tag] ?? 0) + 1; for (const child of node.children ?? []) visit(child); };
      visit(tree); Object.assign(entry, { state: 'rendered', counts });
    } catch (error) { Object.assign(entry, { state: 'threw', error: String(error) }); }
    entry.counter = context.$gwxc;
    if (primary === 5000 && mirror === 5000) {
      assert.equal(entry.state, 'threw'); assert.match(entry.error, /Dom limit exceeded/); assert.equal(entry.counter, 16000);
    } else assert.equal(entry.state, 'rendered', entry.error);
    result.cases.push(entry);
  }
  if (result.checkLive) { await result.checkLive(); delete result.checkLive; }
  if (result.captured) await verifyHashes(root, result.captured);
  result.artifacts = await hashFiles(run.results, ['compiled-wxml.js']);
  await verifyHashes(root, result.inputs);
  result.conclusion = 'The exact compiled template increments $gwxc for constructed virtual elements and throws at >=16000; each template render resets it to zero. Both lists at 5000 hit the guard, while either list alone at 5000 succeeds. Separate component render roots are a candidate solution; the original fixture remains failed until a distinct implementation passes full simultaneous-list verification.';
  result.state = 'complete';
  await writeFile(path.join(run.results, 'probe.json'), JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
  completeRun(run); console.log(JSON.stringify({ directory: run.results, cases: result.cases }));
} catch (error) {
  result.state = 'failed'; result.error = error.stack ?? String(error);
  await writeFile(path.join(run.results, 'probe.json'), JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
  failRun(run, error); throw error;
} finally { mini?.disconnect(); }
