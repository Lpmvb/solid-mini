import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { bounded } from './wechat-appservice.mjs';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), source = process.argv[2];
const prior = JSON.parse(await readFile(source)); assert.equal(prior.state, 'complete');
const probe = JSON.parse(await readFile(prior.source));
const run = runPaths(root, 'dual-list-debugger-errors'); await reserveRun(run);
const result = { state: 'running', source, scope: 'Subscribe to the existing owned frontend debugger stream, enable Runtime/Console/Log to request retained error events, then dispose only this subscription. Preserve business, SDK flow, console history and page. Empty replay does not prove no exception occurred.' };
let mini;
try {
  result.inputs = await hashFiles(root, ['benchmarks/capture-dual-list-debugger-errors.mjs', source, prior.source,
    'benchmarks/wechat-appservice.mjs', 'benchmarks/shared/evidence.mjs']);
  await verifyHashes(probe.project.path, probe.project.hashes);
  mini = await bounded(automator.connect({ wsEndpoint: 'ws://127.0.0.1:9518' }), 'Connect debugger relay');
  const invoke = (service, method, ...args) => bounded(mini.evaluate((service, method, args) =>
    top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', service, method, ...args), service, method, args), method);
  const service = (method, ...args) => invoke('IWebviewManagerServiceMain', method, ...args);
  const snapshot = await invoke('IProxyService', 'getWebContentsSnapshot');
  const frontend = snapshot.find(item => item.url.startsWith('file:') && new URL(item.url).searchParams.get('projectpath') === probe.project.path);
  assert(frontend); result.frontend = frontend;
  await service('attachDebugger', frontend.id);
  const expression = `(async()=>{
    const base='/Applications/wechatwebdevtools.app/Contents/Resources/app.asar/js/';
    const get=require(base+'9eee66f818065fa6881814a83bcfe0cf.js').default;
    const service=get(require(base+'4e21599cebc2825cfb5c6be748ef7f74.js').IWebviewManagerServiceMain);
    const captures=[];
    for(const target of ${JSON.stringify(prior.context)}){
      const capture={target,pid:await service.getProcessId(target.id),events:[],total:0,commands:[]};captures.push(capture);
      if(!capture.pid)continue;
      await service.attachDebugger(target.id);
      const event=await service.onDynamicEvent(target.id,'debuggerMessage');
      const subscription=event(e=>{
        const p=e.params;
        if(!['Runtime.exceptionThrown','Runtime.consoleAPICalled','Console.messageAdded','Log.entryAdded'].includes(e.method))return;
        if(e.method==='Runtime.consoleAPICalled'&&!['error','warning','assert'].includes(p.type))return;
        capture.total++;
        if(capture.events.length>=200)return;
        if(e.method==='Runtime.exceptionThrown')capture.events.push({method:e.method,details:p.exceptionDetails});
        else if(e.method==='Runtime.consoleAPICalled')capture.events.push({method:e.method,type:p.type,
          args:p.args.map(a=>String(a.value??a.description??a.type).slice(0,4096)),stackTrace:p.stackTrace});
        else capture.events.push({method:e.method,message:p.message??p.entry});
      });
      try{
        for(const method of ['Runtime.enable','Console.enable','Log.enable'])try{
          await service.sendDebuggerCommand(target.id,method,{});capture.commands.push({method,acknowledged:true});
        }catch(error){capture.commands.push({method,error:String(error)});}
        await new Promise(resolve=>setTimeout(resolve,250));
      }finally{await subscription.dispose();capture.disposed=true;}
      capture.pidAfter=await service.getProcessId(target.id);
    }
    return captures;
  })()`;
  const response = await service('sendDebuggerCommand', frontend.id, 'Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  assert(!response.exceptionDetails, JSON.stringify(response.exceptionDetails));
  result.captures = response.result.value;
  for (const capture of result.captures) { assert(capture.disposed); assert.equal(capture.pidAfter, capture.pid); }
  await verifyHashes(root, result.inputs); await verifyHashes(probe.project.path, probe.project.hashes);
  result.state = 'complete';
  await writeFile(path.join(run.results, 'capture.json'), JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
  completeRun(run);
  console.log(JSON.stringify({ directory: run.results, captures: result.captures.map(capture => ({
    id: capture.target.id, total: capture.total, events: capture.events.map(event => ({
      method: event.method, args: event.args, message: event.message?.text,
      exception: event.details?.exception?.description ?? event.details?.text })).slice(0, 15) })) }));
} catch (error) {
  result.state = 'failed'; result.error = error.stack;
  await writeFile(path.join(run.results, 'capture.json'), JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
  failRun(run, error); throw error;
} finally { mini?.disconnect(); }
