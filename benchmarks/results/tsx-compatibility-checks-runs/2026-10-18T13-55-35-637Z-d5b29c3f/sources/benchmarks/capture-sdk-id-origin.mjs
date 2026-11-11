import assert from 'node:assert/strict';
import { readFile, writeFile, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { bounded } from './wechat-appservice.mjs';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), source = process.argv[2];
const prior = JSON.parse(await readFile(source));
assert.equal(prior.state, 'complete');
const matrix = JSON.parse(await readFile(prior.source));
const run = runPaths(root, 'sdk-id-origin'); await reserveRun(run);
const result = { state: 'running', source,
  scope: 'Read the preserved natural collision in both logical and view trees; bind the running logical allocator to shipped package bytes. No navigation, allocation, row updates, allocator replacement or failure repair. Runtime context event replay toggles only the debugger Runtime domain and disposes its subscription.' };
let mini, relay;
const digest = value => createHash('sha256').update(value).digest('hex');
const save = () => writeFile(path.join(run.results, 'capture.json'), JSON.stringify(result, null, 2) + '\n');
try {
  result.inputs = await hashFiles(root, ['benchmarks/capture-sdk-id-origin.mjs', source, prior.source,
    'benchmarks/wechat-appservice.mjs', 'benchmarks/shared/evidence.mjs']);
  await verifyHashes(matrix.projectEvidence.project, matrix.projectEvidence.projectHashes);
  mini = await bounded(automator.connect({ wsEndpoint: `ws://127.0.0.1:${prior.port}` }), 'Connect preserved collision');
  relay = await bounded(automator.connect({ wsEndpoint: 'ws://127.0.0.1:9518' }), 'Connect origin relay');
  const invoke = (method, ...args) => bounded(relay.evaluate((method, args) =>
    top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', 'IWebviewManagerServiceMain', method, ...args), method, args), method);
  const state = () => mini.evaluate(() => {
    const p = getCurrentPages().slice(-1)[0];
    return JSON.stringify({ build: getApp().__benchmarkBuild, origin: location.origin, route: p.route,
      data: p.data, stats: p.__componentStats(),
      jobs: Object.entries(getApp().__benchmarkLongCalls ?? {}).map(([id, j]) => ({ id, state: j.state, error: j.error })) });
  });
  result.before = JSON.parse(await state()); assert.deepEqual(result.before, prior.after);
  const { ui, app, view } = prior.context;
  const processIds = [...new Set([ui.id, app.id, view.id, ...Object.keys(prior.processesAfter).map(Number)])];
  const processes = () => Promise.all(processIds.map(async id => [id, await invoke('getProcessId', id)]));
  result.processesBefore = await processes();
  for (const target of [ui, app, view]) { assert(result.processesBefore.find(([id]) => id === target.id)[1] > 0); await invoke('attachDebugger', target.id); }
  const evaluate = async (id, expression, extra = {}) => {
    const r = await invoke('sendDebuggerCommand', id, 'Runtime.evaluate', { expression, returnByValue: true, ...extra });
    assert(!r.exceptionDetails, JSON.stringify(r.exceptionDetails)); return r.result.value;
  };
  const contexts = await evaluate(ui.id, `(async()=>{
    const b='/Applications/wechatwebdevtools.app/Contents/Resources/app.asar/js/';
    const get=require(b+'9eee66f818065fa6881814a83bcfe0cf.js').default;
    const service=get(require(b+'4e21599cebc2825cfb5c6be748ef7f74.js').IWebviewManagerServiceMain);
    const contexts=[],event=await service.onDynamicEvent(${app.id},'debuggerMessage');
    const subscription=event(e=>{if(e.method==='Runtime.executionContextCreated')contexts.push(e.params.context)});
    try{await service.sendDebuggerCommand(${app.id},'Runtime.disable',{});
      await service.sendDebuggerCommand(${app.id},'Runtime.enable',{});
      await new Promise(resolve=>setTimeout(resolve,200));
    }finally{await subscription.dispose()}
    return{contexts,disposed:true};})()`, { awaitPromise: true });
  assert(contexts.disposed); result.contextReplay = contexts;
  const candidates = [];
  for (const context of contexts.contexts.filter(c => c.auxData.isDefault)) {
    const candidate = await evaluate(app.id, `({url:location.href,hasAdapter:typeof __glassEaselAdapter__!=='undefined'})`, { contextId: context.id });
    if (candidate.hasAdapter) candidates.push({ ...context, url: candidate.url });
  }
  assert.equal(candidates.length, 1); result.logicalContext = candidates[0];
  const logicalPrefix = `const adapter=__glassEaselAdapter__,api=adapter.getVirtualDOM(),engine=adapter.getAppServiceEngine();
    const page=engine.getCurrentPages().slice(-1)[0],pageId=page.__wxWebviewId__;
    const tree=api.getRootNode(pageId),allocator=tree.__treeManager__.nodeId;`;
  const describeTree = `const seen=new Set,hosts=[];const visit=node=>{if(!node||seen.has(node))return;seen.add(node);
    const id=node.__propData?.meta?.id??node.__propData?.row?.id;
    if(node.tagName==='wx-row-view'&&id!==undefined)hosts.push({id,nativeId:node.__wxTmplId,mapped:allocator.getNodeById(node.__wxTmplId)===node});
    for(const child of node.childNodes??[])visit(child);visit(node.shadowRoot)};visit(tree);
    const groups=new Map;for(const host of hosts)groups.set(host.nativeId,[...(groups.get(host.nativeId)??[]),host]);`;
  result.logical = await evaluate(app.id, `(()=>{${logicalPrefix}${describeTree}
    return{pageId,hostCount:hosts.length,uniqueIds:groups.size,collisions:[...groups].filter(([,g])=>g.length>1),
      allocatorKeys:Object.keys(allocator),allocatorSource:String(allocator.allocNodeId),lookupSource:String(api.getNodeById),
      framework:engine.getComponentFramework(pageId)};})()`, { contextId: candidates[0].id });
  result.view = await evaluate(view.id, `(()=>{const api=__virtualDOM__,tree=api.getRootNode(0),allocator=api.getTreeManagerByPageId(0).nodeId;
    ${describeTree}return{hostCount:hosts.length,uniqueIds:groups.size,collisions:[...groups].filter(([,g])=>g.length>1),allocatorSource:String(allocator.allocNodeId)};})()`);
  assert.equal(result.logical.hostCount, 5000); assert.equal(result.view.hostCount, 5000);
  assert.deepEqual(result.logical.collisions, result.view.collisions);
  assert.equal(result.logical.collisions[0][0], prior.collisions[0][0]);
  const group = 'solid-mini-sdk-origin';
  let location;
  try {
    const fn = await invoke('sendDebuggerCommand', app.id, 'Runtime.evaluate', {
      expression: '__glassEaselAdapter__.getVirtualDOM().getNodeById', contextId: candidates[0].id, objectGroup: group });
    const props = await invoke('sendDebuggerCommand', app.id, 'Runtime.getProperties', { objectId: fn.result.objectId, ownProperties: true });
    location = props.internalProperties.find(p => p.name === '[[FunctionLocation]]').value.value;
  } finally { await invoke('sendDebuggerCommand', app.id, 'Runtime.releaseObjectGroup', { objectGroup: group }); }
  await invoke('sendDebuggerCommand', app.id, 'Debugger.enable', {});
  const runtime = await invoke('sendDebuggerCommand', app.id, 'Debugger.getScriptSource', { scriptId: location.scriptId });
  assert.equal(typeof runtime.scriptSource, 'string');
  const external = await mkdtemp(path.join(tmpdir(), 'solid-mini-sdk-origin-'));
  await writeFile(path.join(external, 'runtime.js'), runtime.scriptSource);
  const packagePath = path.join(process.env.HOME, 'Library/Application Support/微信开发者工具/d1e8765721a6c23d43b14c95b1843e6b/WeappVendor/3.16.2.wxvpkg');
  const bytes = await readFile(packagePath); let at = 18, member;
  for (let i = 0; i < bytes.readUInt32BE(14); i++) {
    const length = bytes.readUInt32BE(at); at += 4;
    const name = bytes.subarray(at, at + length).toString(); at += length;
    const offset = bytes.readUInt32BE(at), size = bytes.readUInt32BE(at + 4); at += 8;
    if (name === '/WASubContext.js') member = { name, offset, size };
  }
  assert(member); const shipped = bytes.subarray(member.offset, member.offset + member.size).toString();
  assert.equal(runtime.scriptSource, shipped, 'Bind runtime code to exact shipped bytes, not requested configuration');
  result.runtime = { location, bytes: Buffer.byteLength(runtime.scriptSource), sha256: digest(runtime.scriptSource), externalPath: path.join(external, 'runtime.js') };
  result.shipped = { packagePath, packageSha256: digest(bytes), ...member, sha256: digest(shipped) };
  const excerpts = [];
  for (const term of ['V=()=>Math.floor(4294967296', 'const Ae=class', 'initiator(){var e=this.__treeManager__,r=e.nodeId.allocNodeId(this,"")', 'e.operationFlow.push([b.FLOW_ALLOC_NODE_ID,r])']) {
    const offset = shipped.indexOf(term); assert(offset >= 0, term);
    excerpts.push({ term, offset, text: shipped.slice(Math.max(0, offset - 80), offset + 650) });
  }
  await writeFile(path.join(run.results, 'excerpts.json'), JSON.stringify(excerpts, null, 2) + '\n', { flag: 'wx' });
  result.after = JSON.parse(await state()); assert.deepEqual(result.after, result.before);
  result.processesAfter = await processes(); assert.deepEqual(result.processesAfter, result.processesBefore);
  await verifyHashes(root, result.inputs); await verifyHashes(matrix.projectEvidence.project, matrix.projectEvidence.projectHashes);
  result.artifacts = await hashFiles(run.results, ['excerpts.json']);
  result.conclusion = 'The data-thread initiator generates the colliding IDs with an unchecked 32-bit random allocator and sends them in FLOW_ALLOC_NODE_ID. Both logical and view maps resolve the same later host. A view-only collision guard cannot repair the upstream identity. The running logical script exactly matches shipped WASubContext.js; the separate glass-easel allocator replay was not this running engine.';
  result.state = 'complete'; await save(); completeRun(run);
  console.log(JSON.stringify({ directory: run.results, logical: result.logical, view: result.view, runtime: result.runtime }));
} catch (error) { result.state = 'failed'; result.error = error.stack; await save(); failRun(run, error); throw error; }
finally { mini?.disconnect(); relay?.disconnect(); }
