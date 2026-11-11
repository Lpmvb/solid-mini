import assert from 'node:assert/strict';
import { bounded } from '../wechat-appservice.mjs';

// Configuration is only a request. Read the current page's engine and backend
// without allocating an ID or invoking a page operation.
export async function readWeChatComponentEngine(mini, project, buildId) {
  // returnByValue on the inner CDP call does not release an outer SDK object handle.
  const invoke = async (service, method, ...args) => JSON.parse(await bounded(mini.evaluate(async (service, method, args) =>
    JSON.stringify({ value: await top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', service, method, ...args) }),
  service, method, args), method)).value;
  const service = (method, ...args) => invoke('IWebviewManagerServiceMain', method, ...args);
  const current = JSON.parse(await mini.evaluate(() => JSON.stringify({ origin: location.origin,
    build: getApp().__benchmarkBuild, route: getCurrentPages().slice(-1)[0].route })));
  assert.equal(current.build, buildId);
  const snapshot = await invoke('IProxyService', 'getWebContentsSnapshot');
  const app = snapshot.find(v => v.url.startsWith(current.origin + '/appservice/') && v.url.includes('/mainframe'));
  const ui = snapshot.find(v => v.url.startsWith('file:') && new URL(v.url).searchParams.get('projectpath') === project);
  const view = snapshot.find(v => v.url === current.origin + '/__pageframe__/' + current.route);
  assert(app && ui && view, 'Find exact project, AppService and current view');
  for (const target of [ui, app, view]) await service('attachDebugger', target.id);
  const evaluate = async (id, expression, extra = {}) => {
    const r = await service('sendDebuggerCommand', id, 'Runtime.evaluate', { expression, returnByValue: true, ...extra });
    assert(!r.exceptionDetails, JSON.stringify(r.exceptionDetails)); return r.result.value;
  };
  const replay = await evaluate(ui.id, `(async()=>{
    const b='/Applications/wechatwebdevtools.app/Contents/Resources/app.asar/js/';
    const get=require(b+'9eee66f818065fa6881814a83bcfe0cf.js').default;
    const s=get(require(b+'4e21599cebc2825cfb5c6be748ef7f74.js').IWebviewManagerServiceMain);
    const contexts=[],event=await s.onDynamicEvent(${app.id},'debuggerMessage');
    const subscription=event(e=>{if(e.method==='Runtime.executionContextCreated')contexts.push(e.params.context)});
    try{await s.sendDebuggerCommand(${app.id},'Runtime.disable',{});await s.sendDebuggerCommand(${app.id},'Runtime.enable',{});
      await new Promise(resolve=>setTimeout(resolve,100));}finally{await subscription.dispose()}
    return{contexts,disposed:true};})()`, { awaitPromise: true });
  assert(replay.disposed);
  const candidates = [];
  for (const context of replay.contexts.filter(c => c.auxData.isDefault)) {
    const has = await evaluate(app.id, `typeof __glassEaselAdapter__!=='undefined'`, { contextId: context.id });
    if (has) candidates.push(context);
  }
  assert.equal(candidates.length, 1, 'Find the actual logical adapter context');
  const logical = await evaluate(app.id, `(()=>{
    const a=__glassEaselAdapter__,e=a.getAppServiceEngine(),p=e.getCurrentPages().slice(-1)[0],id=p.__wxWebviewId__;
    const env=a.getEnv(),page=env.pages.get(id),backend=page?.renderBackend,
      active=typeof backend?._activeContext==='function'?backend._activeContext():null,
      allocator=backend?._elementIdGen?backend:active;
    return{pageId:id,route:p.route,framework:e.getComponentFramework(id),
      pageKeys:Object.keys(page??{}),backendKeys:Object.keys(backend??{}),activeKeys:Object.keys(active??{}),
      compatible:env.isComponentGlassEaselCompatible(p.route),
      allocatorLocation:allocator===backend?'renderBackend':allocator?'activeContext':null,
      generator:allocator?._elementIdGen?{gen:String(allocator._elementIdGen.gen),release:String(allocator._elementIdGen.release)}:null,
      genMethod:allocator?._genElementId?String(allocator._genElementId):null,
      legacyAllocator:a.getVirtualDOM()?.getRootNode?.(id)?.__treeManager__?.nodeId?.allocNodeId?.toString()??null};})()`,
  { contextId: candidates[0].id });
  const nativeView = await evaluate(view.id, `({framework:globalThis.__componentFramework__??null,
    adapterKeys:Object.keys(globalThis.__glassEaselAdapter__??{}),rows:document.querySelectorAll('.window-row').length})`);
  assert.equal(logical.route, current.route);
  return { current, app, ui, view, context: candidates[0], contextSubscriptionDisposed: true, logical, nativeView };
}
