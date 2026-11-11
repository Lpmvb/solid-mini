import assert from 'node:assert/strict';
import { bounded } from '../wechat-appservice.mjs';

async function evaluate(mini, engine, target, expression) {
  const response = JSON.parse(await bounded(mini.evaluate(async (id, contextId, expression) =>
    JSON.stringify(await top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', 'IWebviewManagerServiceMain',
      'sendDebuggerCommand', id, 'Runtime.evaluate', { expression, returnByValue: true,
        ...(contextId ? { contextId } : {}) })),
  engine[target].id, target === 'app' ? engine.context.id : null, expression), 'Read TSX native identity'));
  assert(!response.exceptionDetails, JSON.stringify(response.exceptionDetails));
  return response.result.value;
}

export function verifyTsxNativeSnapshot(captured, expected) {
  const { logical, view } = captured;
  assert.equal(logical.build, expected.buildId);
  assert.equal(logical.route, expected.route);
  assert.equal(view.framework, 'glass-easel');
  const page = logical.pages.find(p => p.route === expected.route); assert(page, 'Current logical page exists');
  assert.equal(page.hosts.length, expected.hosts.length, 'Exact logical host coverage');
  assert.equal(view.hosts.length, expected.hosts.length, 'Exact native host coverage');
  assert(expected.hosts.length > 0, 'This fixture never accepts zero host coverage');
  for (const rows of [page.hosts, view.hosts]) {
    assert.equal(new Set(rows.map(h => h.nativeId)).size, rows.length, 'Unique simultaneous native IDs');
    assert.equal(new Set(rows.map(h => h.id)).size, rows.length, 'Unique public component IDs');
    assert(rows.every(h => Number.isInteger(h.nativeId) && h.nativeId > 0 && h.reverseMatches));
  }
  assert.equal(new Set(logical.pages.flatMap(p => p.hosts.map(h => h.instance))).size,
    logical.pages.reduce((n, p) => n + p.hosts.length, 0), 'Distinct live logical instances across the page stack');
  const pairs = [];
  for (const wanted of expected.hosts) {
    const l = page.hosts.find(h => h.id === wanted.id), v = view.hosts.find(h => h.id === wanted.id);
    assert(l && v, `Missing ${wanted.id}`);
    assert.equal(l.nativeId, l.backendId); assert.equal(l.nativeId, v.nativeId);
    assert(Number.isInteger(l.instance) && l.instance > 0 && l.attached);
    pairs.push({ wanted, l, v });
  }
  // Identity failures must never be hidden by waiting for a delayed render.
  for (const { wanted, l, v } of pairs) {
    try {
    assert.equal(l.value, wanted.value); assert.equal(l.step, wanted.step);
    assert.equal(v.value, wanted.value); assert.equal(v.valueText, String(wanted.value));
    assert.equal(v.local, wanted.local); assert.equal(Number(v.localText.trim().split(/\s+/).at(-1)), wanted.local);
    assert(v.buttonText.endsWith('+' + wanted.step));
    } catch (error) { error.pendingNative = true; throw error; }
    assert.equal(v.backgroundColor, 'rgb(255, 255, 255)', 'Actual isolated component style');
    assert(v.width > 0 && v.height > 0);
  }
  if (expected.slots) {
    const primary = view.hosts.find(h => h.id === 'primary');
    assert(primary.namedSlot && primary.defaultSlot, 'Both slots project into primary');
    assert(primary.namedBeforeValue && primary.defaultAfterButton, 'Named and default slot positions');
    assert(primary.namedSlot.text.length > 0 && primary.defaultSlot.text.length > 0);
    assert(view.hosts.filter(h => h.id !== 'primary').every(h => !h.namedSlot && !h.defaultSlot));
  }
  return captured;
}

export async function waitForTsxNativeSnapshot(mini, engine, token, expected, {
  attempts = 60, wait = ms => new Promise(resolve => setTimeout(resolve, ms)), onPending = async () => {},
} = {}) {
  assert(Number.isInteger(attempts) && attempts > 0);
  for (let index = 0; index < attempts; index++) {
    try { return await readTsxNativeSnapshot(mini, engine, token, expected); }
    catch (error) {
      if (!error.pendingNative) throw error;
      await onPending({ index, error: error.message, captured: error.nativeCapture });
      if (index === attempts - 1) throw error;
      await wait(50);
    }
  }
}

// The owned WeakMap observes instance continuity without strongly retaining nodes.
// This is a diagnostic witness, outside performance measurement.
export async function readTsxNativeSnapshot(mini, engine, token, expected) {
  assert.equal(engine.logical.framework, 'glass-easel');
  assert.equal(engine.nativeView.framework, 'glass-easel');
  const build = await bounded(mini.evaluate(() => getApp().__benchmarkBuild), 'Verify TSX witness build');
  assert.equal(build, expected.buildId);
  const key = '__solidMiniTsxNative_' + token;
  const logical = await evaluate(mini, engine, 'app', `(()=>{
    const key=${JSON.stringify(key)},build=${JSON.stringify(expected.buildId)};
    let state=globalThis[key];
    if(!state)Object.defineProperty(globalThis,key,{configurable:true,value:state={build,instances:new WeakMap(),next:0}});
    if(state.build!==build)throw new Error('Foreign witness owner');
    const a=__glassEaselAdapter__,e=a.getAppServiceEngine(),pages=e.getCurrentPages();
    return{build,route:pages.slice(-1)[0].route,pages:pages.map(p=>{
      const page=a.getEnv().pages.get(p.__wxWebviewId__),b=page.renderBackend;
      if(e.getComponentFramework(p.__wxWebviewId__)!=='glass-easel')throw new Error('Engine changed');
      return{route:p.route,pageId:p.__wxWebviewId__,hosts:b._elementIdMap.filter(n=>n?.__wxElement?.tagName==='native-counter'&&n.__wxElement._$attached).map(n=>{
        const node=n.__wxElement,c=node.getMethodCaller();
        if(!state.instances.has(node))state.instances.set(node,++state.next);
        return{id:node.id,nativeId:page.getNodeId(node),backendId:n._id,instance:state.instances.get(node),attached:node._$attached,
          value:c.properties.value,step:c.properties.settings.step,
          reverseMatches:b._elementIdMap[n._id]===n&&node.getBackendElement()===n};})};})};})()`);
  const view = await evaluate(mini, engine, 'view', `(()=>{
    const e=__glassEaselAdapter__.getEnv();
    return{framework:globalThis.__componentFramework__,hosts:[...document.querySelectorAll('wx-native-counter')].map(host=>{
      const node=host.__wxElement,id=e.getNodeId(node),all=[...host.querySelectorAll('*')],
        card=all.find(n=>[...n.classList].some(c=>c==='native-card'||c.endsWith('--native-card'))),
        byId=id=>all.find(n=>n.__wxElement?.id===id),
        value=byId('native-value'),local=byId('native-local'),button=byId('native-increment'),
        named=byId('named-slot'),def=byId('default-slot'),rect=card.getBoundingClientRect();
      return{id:host.id,nativeId:id,reverseMatches:e.getNodeById(id)===node,
        value:value.__wxElement.dataset.value,local:local.__wxElement.dataset.value,
        valueText:value.textContent,localText:local.textContent,buttonText:button.textContent,
        backgroundColor:getComputedStyle(card).backgroundColor,width:rect.width,height:rect.height,
        namedSlot:named?{text:named.textContent}:null,defaultSlot:def?{text:def.textContent}:null,
        namedBeforeValue:!!named&&!!(named.compareDocumentPosition(value)&Node.DOCUMENT_POSITION_FOLLOWING),
        defaultAfterButton:!!def&&!!(button.compareDocumentPosition(def)&Node.DOCUMENT_POSITION_FOLLOWING)};})};})()`);
  const captured = { logical, view };
  try { return verifyTsxNativeSnapshot(captured, expected); }
  catch (error) { error.nativeCapture = captured; throw error; }
}

export async function disposeTsxNativeWitness(mini, engine, token, buildId) {
  assert.equal(await bounded(mini.evaluate(() => getApp().__benchmarkBuild), 'Verify TSX disposal build'), buildId);
  return evaluate(mini, engine, 'app', `(()=>{const key=${JSON.stringify('__solidMiniTsxNative_' + token)};
    if(globalThis[key]?.build!==${JSON.stringify(buildId)})throw new Error('Foreign witness owner');
    delete globalThis[key];return{removed:!Object.hasOwn(globalThis,key)};})()`);
}
