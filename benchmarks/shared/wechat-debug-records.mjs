import assert from 'node:assert/strict';
import { bounded } from '../wechat-appservice.mjs';

// This opt-in changes simulator instrumentation, never application semantics.
// Start before mounting rows and restore observation before leaving the page.
export function createWeChatDebugRecordControl(mini, buildId) {
  const record = { state: 'pending', discards: 0, releases: [], checkpoints: [] };
  let view, originalEnabled;
  const invoke = (service, method, ...args) => bounded(mini.evaluate((service, method, args) =>
    top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', service, method, ...args), service, method, args),
  `Debug records ${method}`);
  const command = (method, params = {}) => invoke('IWebviewManagerServiceMain', 'sendDebuggerCommand', view.id, method, params);
  const evaluate = async expression => {
    const response = await command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    assert(response && !response.exceptionDetails && response.result?.value !== undefined,
      response?.exceptionDetails?.exception?.description ?? 'View debugger evaluation failed');
    return response.result.value;
  };
  const state = () => evaluate(`(()=>{const d=globalThis.__inspectee__?._inspectee?.adapters?.DOM;
    if(!d||typeof d.enabled!=='boolean')throw new Error('DOM inspector unavailable');
    return{enabled:d.enabled,nodeIds:d.tree.nodeIdMap.size,reverseIds:d.tree.idNodeMap.size,
      rows:document.querySelectorAll('.window-row').length};})()`);
  // Queries may register nodes even with observation disabled. Release only
  // debug indexes disconnected from all inspector roots, outside workload time.
  const census = `const d=globalThis.__inspectee__._inspectee.adapters.DOM,t=d.tree;
    const cache=new Map(t.roots.map(node=>[node,true]));
    const attached=node=>{if(!node)return false;if(cache.has(node))return cache.get(node);
      cache.set(node,false);const value=attached(t.treeViewer.getParent(node,t.getMode()));cache.set(node,value);return value;};
    const nodes=new Set([...t.nodeIdMap.keys(),...t.pseudoNodeIdMap.keys()]);
    const detached=[...nodes].filter(node=>!attached(node));
    let expected=t.nodeIdMap.size;
    for(const [node,id]of t.nodeIdMap)if(t.idNodeMap.get(id)?.node!==node)throw new Error('Inspector index mismatch');
    for(const [node,pseudos]of t.pseudoNodeIdMap)for(const id of Object.values(pseudos)){
      expected++;if(t.idNodeMap.get(id)?.node!==node)throw new Error('Inspector pseudo index mismatch');}
    if(expected!==t.idNodeMap.size)throw new Error('Inspector reverse index mismatch');`;
  const discard = async () => {
    assert.equal(record.state, 'active', 'Debug control must be active');
    const ack = await command('Runtime.discardConsoleEntries');
    assert(ack && typeof ack === 'object', 'Console disposal was not acknowledged');
    record.discards++;
    const released = await evaluate(`(()=>{${census}
      const before=t.nodeIdMap.size,reverseBefore=t.idNodeMap.size;
      const connected=[...t.nodeIdMap].filter(([node])=>attached(node));
      const connectedReverse=[...t.idNodeMap].filter(([,entry])=>attached(entry.node));
      const connectedPseudo=[...t.pseudoNodeIdMap].filter(([node])=>attached(node));
      const removed=detached.filter(node=>t.nodeIdMap.has(node)).length;
      const reverseRemoved=detached.reduce((count,node)=>count+Number(t.nodeIdMap.has(node))
        +Object.keys(t.pseudoNodeIdMap.get(node)??{}).length,0);
      for(const node of detached)t.deleteNode(node);
      for(const [node,id]of connected)if(t.nodeIdMap.get(node)!==id)
        throw new Error('Connected inspector index changed');
      for(const [id,entry]of connectedReverse)if(t.idNodeMap.get(id)!==entry)
        throw new Error('Connected reverse inspector index changed');
      for(const [node,entry]of connectedPseudo)if(t.pseudoNodeIdMap.get(node)!==entry)
        throw new Error('Connected pseudo inspector index changed');
      return{before,removed,removedNodes:detached.length,after:t.nodeIdMap.size,reverseBefore,reverseRemoved,
        reverseIds:t.idNodeMap.size,connected:connected.length};})()`);
    record.releases.push(released);
    assert.equal(released.after, released.before - released.removed, 'Detached debug disposal was incomplete');
    assert.equal(released.reverseIds, released.reverseBefore - released.reverseRemoved, 'Reverse debug disposal was incomplete');
  };
  return {
    record,
    async begin() {
      assert.equal(record.state, 'pending');
      record.context = await bounded(mini.evaluate(() => ({ origin: location.origin,
        build: getApp().__benchmarkBuild, route: getCurrentPages().slice(-1)[0].route })), 'Debug control current project');
      assert.equal(record.context.build, buildId, 'Debug control project mismatch');
      const url = `${record.context.origin}/__pageframe__/${record.context.route}`;
      const views = await invoke('IProxyService', 'getWebContentsSnapshot');
      const matches = views.filter(candidate => candidate.url === url);
      assert.equal(matches.length, 1, 'Exactly one current page view is required');
      view = matches[0]; record.view = { id: view.id, url: view.url,
        pid: await invoke('IWebviewManagerServiceMain', 'getProcessId', view.id) };
      assert(record.view.pid > 0, 'Current view renderer has exited');
      await invoke('IWebviewManagerServiceMain', 'attachDebugger', view.id);
      record.initial = await state();
      assert.equal(record.initial.rows, 0, 'Debug control must start on an empty page, before mounting rows');
      originalEnabled = record.initial.enabled;
      await evaluate(`(async()=>{const d=globalThis.__inspectee__._inspectee.adapters.DOM;
        await d.disable();return d.enabled;})()`);
      record.state = 'active';
      const disabled = await state(); assert.equal(disabled.enabled, false);
      await discard();
      return record;
    },
    discard,
    async checkpoint(label) {
      assert.equal(record.state, 'active');
      const inspector = await state();
      assert.equal(inspector.enabled, false, 'DOM observation resumed during this page');
      const indexes = await evaluate(`(()=>{${census}return{detached:detached.length,
        connected:nodes.size-detached.length};})()`);
      assert.equal(indexes.detached, 0, 'DOM inspector retained disconnected nodes');
      const entry = { label, at: new Date().toISOString(), inspector,
        indexes, heap: await command('Runtime.getHeapUsage'), dom: await command('Memory.getDOMCounters') };
      record.checkpoints.push(entry); return entry;
    },
    async restore() {
      if (typeof originalEnabled !== 'boolean' || record.state === 'restored') return;
      record.restored = await evaluate(`(async()=>{const d=globalThis.__inspectee__._inspectee.adapters.DOM;
        await d.${originalEnabled ? 'enable' : 'disable'}();
        ${originalEnabled ? 'await d.getDocument({depth:-1});' : ''}
        return{enabled:d.enabled,nodeIds:d.tree.nodeIdMap.size,reverseIds:d.tree.idNodeMap.size};})()`);
      assert.equal(record.restored.enabled, originalEnabled, 'DOM observation restoration failed');
      record.state = 'restored';
    },
  };
}
