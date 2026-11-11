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
const run = runPaths(root, 'wechat-startup-stages'); await reserveRun(run);
const key = '__solidMiniStartupStages';
const result = { state: 'running', source,
  scope: 'One instrumented launch action in the existing failed project window. Record current renderer/main/backend root fields and service stage boundaries, not credentials or complete configuration. Preserve the source failed run; no new window, port, rebuild, SDK modification or allocator patch.' };
let mini, id;
try {
  result.inputs = await hashFiles(root, ['benchmarks/probe-wechat-startup-stages.mjs', source,
    'benchmarks/wechat-appservice.mjs', 'benchmarks/shared/evidence.mjs']);
  await verifyHashes(project, prior.projectEvidence.projectHashes);
  mini = await bounded(automator.connect({ wsEndpoint: 'ws://127.0.0.1:9516' }), 'Connect startup stage diagnostic');
  const invoke = (service, method, ...args) => bounded(mini.evaluate((service, method, args) =>
    top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', service, method, ...args), service, method, args), method);
  const views = await invoke('IProxyService', 'getWebContentsSnapshot');
  const matches = views.filter(view => new URL(view.url).searchParams.get('projectpath') === project);
  assert.equal(matches.length, 1); id = matches[0].id;
  result.window = { id, pid: await invoke('IWebviewManagerServiceMain', 'getProcessId', id) };
  await invoke('IWebviewManagerServiceMain', 'attachDebugger', id);
  const evaluate = async (expression, budget = 60000) => {
    const response = await bounded(invoke('IWebviewManagerServiceMain', 'sendDebuggerCommand', id,
      'Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }), 'Read startup stages', budget);
    assert(response && !response.exceptionDetails, 'Startup diagnostic evaluation failed');
    return response.result.value;
  };
  result.before = await evaluate(`(async()=>{
    const base='/Applications/wechatwebdevtools.app/Contents/Resources/app.asar/js/';
    const get=require(base+'9eee66f818065fa6881814a83bcfe0cf.js').default;
    const tokens=require(base+'1eeae7c78d763565f3e642f8f25d0053.js');
    const simulator=get(require(base+'dab6dee2df816724ebef200cd323a0e6.js').ISimulatorService);
    const project=get(tokens.IProjectManagerService), projectpath=await project.getProjectPath();
    const sid=await simulator.getSid();
    const pick=v=>({projectpath:v?.projectpath,miniprogramRoot:v?.miniprogramRoot,
      rootType:typeof v?.miniprogramRoot,appidType:typeof v?.appid,hasAppid:!!v?.appid,libVersion:v?.libVersion});
    const state=get(require(base+'36bdd018ddae3596c5b9230a8f320bb2.js').IStoreService).getState();
    const backend=require(base+'bbe40a0b482920fcb9072246c95241b8.js').callBackendServiceByWinId(sid,
      require(base+'f3b07b435517dbf05de9a7807dc99719.js').IBackendCompileManager);
    return {sid,renderer:pick(await project.getRawProject()),
      main:pick(await get(tokens.IProjectManagerServiceMain).getProject(projectpath)),
      backend:pick(await backend.getRawProject()),status:{appLaunched:state.simulator.appLaunched,
        oneWebviewReady:state.simulator.oneWebviewReady,errorTips:state.simulator.errorTips}};
  })()`);
  assert.equal(result.before.renderer.projectpath, project);
  assert.equal(result.before.status.appLaunched, false, 'Only diagnose the preserved failed launch');
  result.trace = await evaluate(`(async()=>{
    const key=${JSON.stringify(key)};
    if(Object.hasOwn(globalThis,key))throw new Error('A startup diagnostic already exists');
    const base='/Applications/wechatwebdevtools.app/Contents/Resources/app.asar/js/';
    const get=require(base+'9eee66f818065fa6881814a83bcfe0cf.js').default;
    const simulator=get(require(base+'dab6dee2df816724ebef200cd323a0e6.js').ISimulatorService);
    const project=get(require(base+'1eeae7c78d763565f3e642f8f25d0053.js').IProjectManagerService);
    const main=get(require(base+'c030b4a5d496a5dd8fb6561391c19bd0.js').ISimulatorServiceMain);
    const trace={events:[],restored:false};const restore=[];
    const describe=e=>({type:typeof e,message:e instanceof Error?e.message:typeof e==='string'?e:String(e)});
    const restoreAll=()=>{for(const fn of restore.splice(0).reverse())fn();trace.restored=true};
    Object.defineProperty(globalThis,key,{configurable:true,value:{trace,restore:restoreAll}});
    try{
      for(const [target,prefix,names] of [[project,'project',['initProjectByHash','updateProjectRuntime']],
        [simulator,'simulator',['getAppConfig','createSimulator','getSimulatorCompileOptions','getSid']],
        [main,'main',['updateSimulatorCompileOptions']]])for(const name of names){
        const descriptor=Object.getOwnPropertyDescriptor(target,name),original=target[name];
        if(typeof original!=='function')throw new Error('Missing stage '+prefix+'.'+name);
        Object.defineProperty(target,name,{configurable:true,writable:true,value:function(...args){
          const event={stage:prefix+'.'+name,start:Date.now(),state:'pending'};trace.events.push(event);
          try{return Promise.resolve(Reflect.apply(original,this,args)).then(value=>{
            event.state='resolved';event.end=Date.now();return value;
          },error=>{event.state='rejected';event.end=Date.now();event.error=describe(error);throw error;});}
          catch(error){event.state='rejected';event.end=Date.now();event.error=describe(error);throw error;}
        }});
        restore.push(()=>descriptor?Object.defineProperty(target,name,descriptor):Reflect.deleteProperty(target,name));
      }
      const actions=require(base+'7f5f6188729adda606437b8a916cd517.js');
      await actions.dispatchAction(actions.ean.simulator.launch);trace.launch='resolved';
    }catch(error){trace.launch='rejected';trace.error=describe(error);}
    finally{restoreAll();}
    return trace;
  })()`);
  result.after = await evaluate(`(()=>{const base='/Applications/wechatwebdevtools.app/Contents/Resources/app.asar/js/';
    const get=require(base+'9eee66f818065fa6881814a83bcfe0cf.js').default;
    const s=get(require(base+'36bdd018ddae3596c5b9230a8f320bb2.js').IStoreService).getState().simulator;
    return{appLaunched:s.appLaunched,oneWebviewReady:s.oneWebviewReady,errorTips:s.errorTips};})()`);
  await verifyHashes(root, result.inputs); await verifyHashes(project, prior.projectEvidence.projectHashes);
  result.state = 'complete';
} catch (error) { result.state = 'failed'; result.error = error.stack; }
finally {
  if (mini && id) try {
    const response = await bounded(mini.evaluate(async (id, key) => {
      const msg=top.__global__.__messager__;
      return msg.invoke('RENDERER_PROJECT','13','IWebviewManagerServiceMain','sendDebuggerCommand',id,
        'Runtime.evaluate',{returnByValue:true,expression:'(()=>{const d=globalThis['+JSON.stringify(key)+'];if(!d)return null;d.restore();return d.trace})()'});
    },id,key),'Restore startup stage wrappers');
    result.finalTrace = response?.result?.value;
  } catch (error) { result.restoreError = error.stack; result.state = 'failed'; }
  mini?.disconnect();
  await writeFile(path.join(run.results, 'probe.json'), JSON.stringify(result, null, 2)+'\n');
  if(result.state==='complete')completeRun(run);else failRun(run,new Error(result.error??result.restoreError));
  console.log(JSON.stringify({directory:run.results,state:result.state,trace:result.finalTrace??result.trace,after:result.after,error:result.error}));
  if(result.state!=='complete')process.exitCode=1;
}
