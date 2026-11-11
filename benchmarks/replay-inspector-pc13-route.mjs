import assert from 'node:assert/strict';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
import { installInspectorPC13Route } from './experimental/inspector-pc13-route.mjs';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), source = path.relative(root, path.resolve(process.argv[2] ?? ''));
const run = runPaths(root, 'inspector-pc13-route-replay'); await reserveRun(run);
const result = { state: 'running', source, comparisons: [],
  limits: 'Exact archived SDK callback sources executed with controlled closure dependencies in isolated VMs. No connection to WeChat, fresh SDK binding, complete IDE, physical recording, production readiness or stable performance claim.' };
try {
  const route = JSON.parse(await readFile(source)); assert.equal(route.state, 'complete');
  const sdk = await readFile(route.runtimeSource.file, 'utf8');
  assert.equal(createHash('sha256').update(sdk).digest('hex'), route.runtimeSource.sha256);
  assert.equal(route.runtimeSource.sha256, 'a24f76aae046edfa52ada63ce7805ef2497d6f9ec88941456483a3c971da331b');
  assert.equal(route.registrations.length, 6);
  const codes = { AUTO_TEST_CALLBACK: 'autoTest.callback', TRIGGER_ON_EVENT: 'PC8', APPSERVICE_PUBLISH: 'PC13',
    IB_SETUP_SELECT_MODE: 'PC11', IB_SETUP_SELECT_EXTEND: 'PC12', IBSERVICE_PUBLISH: 'PC10', RESET: 'PC14',
    STOP_PULLDOWN_REFRESH: 'PC2', START_PULLDOWN_REFRESH: 'PC3', SET_BACKGROUND_COLOR: 'PC4', SET_BACKGROUND_TEXT_STYLE: 'PC5' };
  for (const [name, value] of Object.entries(codes)) assert(sdk.includes('.' + name + '=' + JSON.stringify(value)));
  for (const record of route.registrations)
    assert.equal(sdk.slice(record.callbackOffset, record.callbackOffset + record.callbackSource.length), record.callbackSource);
  result.inputs = await hashFiles(root, [source, route.runtimeSource.file, 'benchmarks/replay-inspector-pc13-route.mjs',
    'benchmarks/experimental/inspector-pc13-route.mjs', 'benchmarks/shared/evidence.mjs']);
  for (const file of Object.keys(result.inputs)) {
    const target = path.join(run.results, 'sources', file); await mkdir(path.dirname(target), { recursive: true });
    await cp(file, target, { force: false, errorOnExist: true });
  }
  const cases = [
    ['PC13', { data: { eventName: 'topic', data: { value: 1 }, webviewId: 7 } }],
    ['PC8', { eventName: 'event', data: { value: 2 } }], ['PC10', { value: 3 }],
    ['PC11', true], ['PC10', { value: 4 }], ['PC11', false], ['PC12', { enable: true }], ['PC12', { enable: false }],
    ['PC14', {}], ['PC3'], ['PC3', {}], ['PC4', { backgroundColorTop: '#123456' }], ['PC5', { textStyle: 'light' }], ['PC2'], ['PC2', {}],
    ['autoTest.changeAssertMode', { callbackID: 'cb', mode: 'selector' }], ['PC99', {}],
    ['PC13', { data: { eventName: 'topic', data: { value: 5 } } }, { future: true }],
    ['PC13', { data: { eventName: 'topic', data: { value: 6 } } }],
  ];
  function replay(order, enabled, ibEnabled) {
    const context = vm.createContext({ callbackSources: route.registrations.map(r => r.callbackSource),
      codesJSON: JSON.stringify(codes), casesJSON: JSON.stringify(cases), orderJSON: JSON.stringify(order),
      enabled, ibEnabled, installSource: String(installInspectorPC13Route) });
    return JSON.parse(vm.runInContext(`JSON.stringify((()=>{
      const codes=JSON.parse(codesJSON),cases=JSON.parse(casesJSON),order=JSON.parse(orderJSON),trace=[];
      const emit=(...args)=>trace.push(args), console={log:(...args)=>emit('log',...args),warn:(...args)=>emit('warn',...args)};
      const ib={_enabled:ibEnabled,handleServiceMessage:n=>emit('ib-service',n),
        setupSelectMode(n){this._enabled=n;emit('ib-select',n)},setupAllExtend(n){this._enabled=n;emit('ib-extend',n)}};
      const env={__wxConfig:{window:{enablePullDownRefresh:true}},document:{body:{style:{}}}},element={style:{}},icon={style:{}};
      const prelude=[
        'const e=Object.assign(Object.create(null),{"autoTest.changeAssertMode":n=>{emit("auto",n);return "done"}}),h={EPageframeCMD:codes,EMessagerCMD:{PAGEFRAME_COMMAND:"51"}};',
        'const s={EPageframeCMD:codes},c=(...args)=>emit("event",...args);',
        'const s={EPageframeCMD:codes},e={topic:[(...args)=>emit("publish",...args)]},o={webviewID:9};',
        'const E={EPageframeCMD:codes};',
        'const r={EPageframeCMD:codes},i={setPageframeReady:v=>emit("page-ready",v)},o={default:{emit:v=>emit("reset",v)}};',
        'const s={EPageframeCMD:codes},e=env,E=element,f=icon,r={default:"dark"},i={default:"light"};let _=false,o,n;const m=()=>emit("pull-init"),A=()=>emit("pull-start"),N=()=>emit("pull-stop");'
      ];
      const callbacks=callbackSources.map((source,i)=>eval('(function(){'+prelude[i]+'return ('+source+')}).call(ib)'));
      ib.messager={send:(...args)=>emit('send',...args)};
      const list=order.map(i=>new Proxy(callbacks[i],{})),originals=list.slice(),service={_cmdListeners:new Map([['51',list]])};
      const install=eval('('+installSource+')'),handle=install(service,{enabled,listeners:originals,publisherSlot:order.indexOf(2)});
      const stages=[],routingStates=[];
      for(const entry of cases){const [command,data,extra]=entry,
        payload=entry.length===1?{command}:{command,data,...extra},meta={from:'app',fromShortName:'app'};
        for(const fn of list.slice())fn(payload,meta);stages.push({command,traceLength:trace.length});routingStates.push(handle.state().enabled);}
      const before=handle.state();if(enabled)handle.deactivate();
      return{trace,stages,routingStates,dom:{env,element,icon},ibEnabled:ib._enabled,before,after:handle.state(),restored:originals.every((fn,i)=>list[i]===fn)};
    })())`, context));
  }
  for (const order of [[0, 1, 2, 3, 4, 5], [2, 5, 0, 3, 1, 4], [5, 4, 3, 1, 0, 2]]) for (const ibEnabled of [false, true]) {
    const baseline = replay(order, false, ibEnabled), candidate = replay(order, true, ibEnabled);
    for (const key of ['trace', 'stages', 'dom', 'ibEnabled']) assert.deepEqual(candidate[key], baseline[key], key);
    assert(candidate.restored && baseline.restored); assert(candidate.before.skipped > 0);
    assert.equal(candidate.before.reason, 'unsupported-call'); assert.equal(candidate.after.restored, true);
    assert.deepEqual(candidate.routingStates, cases.map((_, i) => i < cases.length - 2));
    result.comparisons.push({ order, ibEnabled, cases: cases.length, baseline, candidate });
  }
  result.contract = { comparisons: result.comparisons.length, commands: result.comparisons.reduce((n, r) => n + r.cases, 0),
    callbackSources: route.registrations.length, sdkSha256: route.runtimeSource.sha256 };
  await verifyHashes(root, result.inputs); await verifyHashes(path.join(run.results, 'sources'), result.inputs);
  result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
await writeFile(path.join(run.results, 'replay.json'), JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify({ directory: run.results, state: result.state, contract: result.contract, error: result.error }));
