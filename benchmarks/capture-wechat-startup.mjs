import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { bounded } from './wechat-appservice.mjs';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), source = process.argv[2];
assert(source, 'Pass the failed component results.json');
const prior = JSON.parse(await readFile(source)); assert.equal(prior.state, 'failed');
const project = prior.projectEvidence.project;
const run = runPaths(root, 'wechat-startup-capture'); await reserveRun(run);
const result = { state: 'running', source,
  scope: 'Inspect the existing failed project window through the healthy retained automation connection. Attach to the selected project UI only; export error/status text and code key names, not storage, login data or complete configuration. No navigation, restart, recompilation or port change.' };
let mini;
try {
  result.inputs = await hashFiles(root, ['benchmarks/capture-wechat-startup.mjs', source,
    'benchmarks/wechat-appservice.mjs', 'benchmarks/shared/evidence.mjs']);
  await verifyHashes(project, prior.projectEvidence.projectHashes);
  mini = await bounded(automator.connect({ wsEndpoint: 'ws://127.0.0.1:9516' }), 'Connect healthy diagnostic channel');
  const invoke = (service, method, ...args) => bounded(mini.evaluate((service, method, args) =>
    top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', service, method, ...args), service, method, args), method);
  const views = await invoke('IProxyService', 'getWebContentsSnapshot');
  const matches = views.filter(view => new URL(view.url).searchParams.get('projectpath') === project);
  assert.equal(matches.length, 1); const selected = matches[0];
  const url = new URL(selected.url);
  result.window = { id: selected.id, url: `${url.origin}${url.pathname}`, port: Number(url.searchParams.get('autoPort')),
    session: url.searchParams.get('devid'), pid: await invoke('IWebviewManagerServiceMain', 'getProcessId', selected.id) };
  await invoke('IWebviewManagerServiceMain', 'attachDebugger', selected.id);
  const command = (method, params = {}) => invoke('IWebviewManagerServiceMain', 'sendDebuggerCommand', selected.id, method, params);
  const response = await command('Runtime.evaluate', { returnByValue: true, expression: `(()=>({
    readyState:document.readyState,title:document.title,
    statusLines:(document.body?.innerText??'').split('\\n').map(s=>s.trim()).filter(s=>s&&/编译|错误|失败|加载|初始化|error|undefined|loading|failed/i.test(s)).slice(0,40).map(s=>s.slice(0,300)),
    globalKeys:Object.keys(globalThis.__global__??{}),
    frameUrls:[...document.querySelectorAll('iframe')].map(f=>{try{const u=new URL(f.src,location.href);return u.origin+u.pathname}catch{return '<invalid>'}})
  }))()` });
  assert(!response.exceptionDetails); result.ui = response.result.value;
  result.heap = await command('Runtime.getHeapUsage');
  result.processes = await Promise.all(views.filter(view => !view.isDefaultSession && !view.url.startsWith('devtools:')).map(async view => {
    const url = new URL(view.url); return { id: view.id, url: `${url.origin}${url.pathname}`,
      pid: await invoke('IWebviewManagerServiceMain', 'getProcessId', view.id) };
  }));
  await verifyHashes(root, result.inputs); await verifyHashes(project, prior.projectEvidence.projectHashes);
  result.state = 'complete';
} catch (error) { result.state = 'failed'; result.error = error.stack; }
finally {
  mini?.disconnect(); await writeFile(path.join(run.results, 'capture.json'), JSON.stringify(result, null, 2) + '\n');
  if (result.state === 'complete') completeRun(run); else failRun(run, new Error(result.error));
  console.log(JSON.stringify({ directory: run.results, ...result }));
  if (result.state !== 'complete') process.exitCode = 1;
}
