import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { bounded } from './wechat-appservice.mjs';
import { waitForWeChatBuild } from './wechat-ready.mjs';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';

const root=process.cwd(), source=process.argv[2]; assert(source, 'Pass the completed startup stage probe.json');
const stages=JSON.parse(await readFile(source));
assert.equal(stages.state,'complete'); assert.equal(stages.trace.launch,'resolved'); assert.equal(stages.finalTrace.restored,true);
const failed=JSON.parse(await readFile(stages.source)); assert.equal(failed.state,'failed');
const {project,buildId,projectHashes}=failed.projectEvidence;
const run=runPaths(root,'wechat-startup-continuation');await reserveRun(run);
const result={state:'running',source,window:stages.window,
  scope:'Complete only the original AppService reload success continuation after the separately instrumented launch action resolved. Use the existing React component webview wrapper and serveAppservice URL, as in the installed reload implementation. No recompile, restart, new window, port change, SDK edit or change to source failed lifecycle. This is diagnostic recovery, not a startup fix.'};
let healthy, mini;
try{
  result.inputs=await hashFiles(root,['benchmarks/recover-wechat-startup-continuation.mjs',source,stages.source,
    'benchmarks/wechat-ready.mjs','benchmarks/wechat-appservice.mjs','benchmarks/shared/evidence.mjs']);
  await verifyHashes(project,projectHashes);
  healthy=await bounded(automator.connect({wsEndpoint:'ws://127.0.0.1:9516'}),'Connect continuation diagnostic');
  result.continuation=await bounded(healthy.evaluate(async(id,project)=>{
    const msg=top.__global__.__messager__;
    const snapshot=await msg.invoke('RENDERER_PROJECT','13','IProxyService','getWebContentsSnapshot');
    const view=snapshot.find(v=>v.id===id);
    if(!view||new URL(view.url).searchParams.get('projectpath')!==project)throw new Error('Failed project window changed');
    return msg.invoke('RENDERER_PROJECT','13','IWebviewManagerServiceMain','sendDebuggerCommand',id,'Runtime.evaluate',{
      returnByValue:true,awaitPromise:true,expression:`(async()=>{
        const w=document.querySelector('webview#appservice');
        if(!w||w.getAttribute('src')!=='about:blank')throw new Error('Original blank AppService is absent');
        const candidates=new Set();
        for(let el=w,i=0;el&&i<5;el=el.parentElement,i++){
          const key=Object.keys(el).find(k=>/^__reactFiber|^__reactInternalInstance/.test(k));
          if(!key)continue;
          for(let f=el[key],j=0;f&&j<20;f=f.return,j++){
            const s=f.stateNode;
            if(s&&s.appservicecontainer===el&&typeof s.reload==='function'&&s.webview)candidates.add(s);
          }
        }
        if(candidates.size!==1)throw new Error('Exactly one mounted AppService component is required');
        const component=[...candidates][0];
        const base='/Applications/wechatwebdevtools.app/Contents/Resources/app.asar/js/';
        const get=require(base+'9eee66f818065fa6881814a83bcfe0cf.js').default;
        const service=get(require(base+'dab6dee2df816724ebef200cd323a0e6.js').ISimulatorService);
        const url=await service.serveAppservice();
        const parsed=new URL(url);
        if(parsed.origin!==service.getSimulatorHost())throw new Error('AppService host mismatch');
        component.webview.src=url;
        return {target:parsed.origin+parsed.pathname,webContentsId:w.getWebContentsId()};
      })()`});
  },stages.window.id,project),'Resume the original AppService success continuation');
  assert(result.continuation&&!result.continuation.exceptionDetails,'AppService continuation failed');
  mini=await bounded(automator.connect({wsEndpoint:'ws://127.0.0.1:9517'}),'Connect recovered original project');
  result.registration=await waitForWeChatBuild(mini,{buildId,timeout:45000,probeTimeout:10000});
  result.app=await bounded(mini.evaluate(()=>({build:getApp().__benchmarkBuild,
    route:getCurrentPages().slice(-1)[0]?.route,version:wx.getSystemInfoSync().SDKVersion})),'Verify recovered App identity');
  assert.equal(result.app.build,buildId);
  await verifyHashes(root,result.inputs);await verifyHashes(project,projectHashes);result.state='complete';
}catch(error){result.state='failed';result.error=error.stack;}
finally{
  mini?.disconnect();healthy?.disconnect();
  await writeFile(path.join(run.results,'recovery.json'),JSON.stringify(result,null,2)+'\n');
  if(result.state==='complete')completeRun(run);else failRun(run,new Error(result.error));
  console.log(JSON.stringify({directory:run.results,state:result.state,app:result.app,error:result.error}));
  if(result.state!=='complete')process.exitCode=1;
}
