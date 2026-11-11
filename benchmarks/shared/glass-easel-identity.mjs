import assert from 'node:assert/strict';
import { bounded } from '../wechat-appservice.mjs';

// The legacy host property is absent in glass-easel. Verify the live logical
// backend map against the view's own ID map and every attached DOM host.
export async function readGlassEaselIdentity(mini, engine, expectedRows, { onStage, onRead } = {}) {
  const evaluate = async (id, contextId, expression) => {
    const encoded = await bounded(mini.evaluate(async (id, contextId, expression) => JSON.stringify(
      await top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', 'IWebviewManagerServiceMain',
        'sendDebuggerCommand', id, 'Runtime.evaluate', {
          ...(contextId ? { contextId } : {}), expression, returnByValue: true,
        })), id, contextId, expression), 'Read glass-easel identity');
    const response = JSON.parse(encoded);
    assert(!response.exceptionDetails, JSON.stringify(response.exceptionDetails));
    return response.result.value;
  };
  await onStage?.('logical');
  const logical = await evaluate(engine.app.id, engine.context.id, `(()=>{
    const a=__glassEaselAdapter__,p=a.getAppServiceEngine().getCurrentPages().slice(-1)[0],
      page=a.getEnv().pages.get(p.__wxWebviewId__),b=page.renderBackend;
    if(a.getAppServiceEngine().getComponentFramework(p.__wxWebviewId__)!=='glass-easel')throw new Error('Engine changed');
    return b._elementIdMap.filter(n=>n?.__wxElement?.tagName==='row-view'&&n.__wxElement._$attached).map(n=>{
      const node=n.__wxElement,props=node.getMethodCaller().properties;
      return {nativeId:page.getNodeId(node),backendId:n._id,expectedId:(props.row??props.meta??props.hot)?.id,
        reverseMatches:b._elementIdMap[n._id]===n&&node.getBackendElement()===n};});})()`);
  await onRead?.('logical', logical);
  await onStage?.('view');
  const view = await evaluate(engine.view.id, null, `(()=>{
    if(globalThis.__componentFramework__!=='glass-easel')throw new Error('View engine changed');
    const e=__glassEaselAdapter__.getEnv();
    return [...document.querySelectorAll('wx-row-view')].map(host=>{
      const node=host.__wxElement,id=e.getNodeId(node),row=host.querySelector('.window-row');
      if(!row)throw new Error('Row DOM missing');const rect=row.getBoundingClientRect();
      return {nativeId:id,reverseMatches:e.getNodeById(id)===node,dataset:row.__wxElement.dataset,
        height:rect.height,width:rect.width};});})()`);
  await onRead?.('view', view);
  await onStage?.('verify');
  assert.equal(logical.length, expectedRows.length, 'Every logical host is mapped');
  assert.equal(view.length, expectedRows.length, 'Every actual view host is mapped');
  const ids = new Map();
  for (const row of logical) {
    assert(Number.isInteger(row.nativeId) && row.nativeId > 0);
    assert.equal(row.backendId, row.nativeId);
    assert.equal(row.reverseMatches, true, 'Logical reverse map points at this host');
    assert(!ids.has(row.nativeId), 'Unique logical native ID');
    ids.set(row.nativeId, row.expectedId);
  }
  assert.equal(new Set(view.map(row => row.nativeId)).size, view.length, 'Unique view native ID');
  for (let i = 0; i < view.length; i++) {
    assert.equal(view[i].reverseMatches, true, 'View reverse map points at this host');
    assert.equal(ids.get(view[i].nativeId), expectedRows[i].id, 'Same native ID identifies the same business row on both sides');
    assert.deepEqual(view[i].dataset, expectedRows[i], 'Actual DOM fields and order');
    assert(view[i].width > 0 && Math.abs(view[i].height - 32) < .1);
  }
  return { logical, view, hosts: view.length, uniqueNativeIds: ids.size };
}
