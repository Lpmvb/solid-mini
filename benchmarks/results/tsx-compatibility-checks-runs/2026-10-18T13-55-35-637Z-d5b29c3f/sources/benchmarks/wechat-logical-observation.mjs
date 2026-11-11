import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { bounded } from './wechat-appservice.mjs';

// Opt-in simulator control. It neither deletes SDK indexes nor primes a tree.
export function createLogicalObservationControl(mini, engine, buildId, { persist = async () => {} } = {}) {
  const record = { version: 1, state: 'pending', checkpoints: [], target: {
    id: engine.app.id, contextId: engine.context.id, route: engine.current.route, buildId, pageId: engine.logical.pageId,
  } };
  const token = randomUUID(); let owns = false;
  const service = async (method, ...args) => JSON.parse(await bounded(mini.evaluate(async (method, args) =>
    JSON.stringify(await top.__global__.__messager__.invoke('RENDERER_PROJECT', '13',
      'IWebviewManagerServiceMain', method, ...args)), method, args), `Logical observation ${method}`));
  const pid = () => service('getProcessId', record.target.id);
  const evaluate = async expression => {
    if (owns) expression = `(()=>{const o=globalThis.__solidMiniLogicalObservation,
      p=__glassEaselAdapter__.getAppServiceEngine().getCurrentPages().slice(-1)[0];
      if(!o||o.token!==${JSON.stringify(token)}||o.tree!==__inspectee__._inspectee.adapters.DOM.tree||o.page!==p)
        throw Error('Logical observation ownership/page/tree changed');return(${expression});})()`;
    const response = await service('sendDebuggerCommand', record.target.id, 'Runtime.evaluate', {
      expression, contextId: record.target.contextId, returnByValue: true,
    });
    assert(response && !response.exceptionDetails && response.result?.value !== undefined,
      'Logical observation evaluation failed');
    return response.result.value;
  };
  const state = () => evaluate(`(()=>{const a=__inspectee__._inspectee.adapters,t=a.DOM.tree,
    p=__glassEaselAdapter__.getAppServiceEngine().getCurrentPages().slice(-1)[0];
    return{observation:t._enableObservation,dom:a.DOM.enabled,exparser:a.Exparser.enabled,
      shared:t===a.Exparser.tree,mode:t.getMode(),observers:t._rootObservers.length,roots:t.roots.length,
      pageId:p.__wxWebviewId__,route:p.route};})()`);
  const samePage = async () => {
    const current = JSON.parse(await bounded(mini.evaluate(() => JSON.stringify({
      build: getApp().__benchmarkBuild, route: getCurrentPages().slice(-1)[0].route,
    })), 'Logical observation current page'));
    assert.equal(current.build, buildId); assert.equal(current.route, record.target.route);
  };
  const unchangedAdapters = value => {
    for (const key of ['dom', 'exparser', 'shared', 'mode', 'pageId', 'route']) assert.equal(value[key], record.initial[key]);
  };
  const guarded = operation => async (...args) => {
    try { return await operation(...args); }
    catch (error) { record.state = 'deferred'; record.deferredCleanup = String(error); throw error; }
  };
  return {
    record,
    begin: guarded(async () => {
      assert.equal(record.state, 'pending');
      assert.equal(engine.logical.framework, 'glass-easel'); assert.equal(engine.nativeView.framework, 'glass-easel');
      assert.equal(engine.current.build, buildId); assert.equal(engine.nativeView.rows, 0);
      await samePage(); record.target.pid = await pid(); assert(record.target.pid > 0, 'AppService has exited');
      const view = await service('sendDebuggerCommand', engine.view.id, 'Runtime.evaluate', {
        expression: "document.querySelectorAll('.window-row').length", returnByValue: true,
      });
      assert(!view.exceptionDetails); assert.equal(view.result?.value, 0, 'Control must begin on a currently empty view');
      record.initial = await state(); assert.equal(record.initial.shared, true);
      assert.equal(record.initial.pageId, record.target.pageId); assert.equal(record.initial.route, record.target.route);
      assert.equal(typeof record.initial.observation, 'boolean');
      assert.equal(record.initial.observers, record.initial.observation ? record.initial.roots : 0);
      record.state = 'changing';
      await persist();
      await evaluate(`(()=>{if(globalThis.__solidMiniLogicalObservation)throw Error('Logical observation already owned');
        const p=__glassEaselAdapter__.getAppServiceEngine().getCurrentPages().slice(-1)[0];
        if(p.__wxWebviewId__!==${JSON.stringify(record.target.pageId)}||p.route!==${JSON.stringify(record.target.route)})
          throw Error('Logical observation page changed before claim');
        globalThis.__solidMiniLogicalObservation={token:${JSON.stringify(token)},page:p,
          tree:__inspectee__._inspectee.adapters.DOM.tree};return true;})()`);
      owns = true;
      await evaluate('(()=>{__inspectee__._inspectee.adapters.DOM.tree.disableObservation();return true;})()');
      record.disabled = await state(); unchangedAdapters(record.disabled);
      assert.equal(record.disabled.observation, false); assert.equal(record.disabled.observers, 0);
      record.state = 'active'; return record;
    }),
    checkpoint: guarded(async label => {
      assert.equal(record.state, 'active'); await samePage(); assert.equal(await pid(), record.target.pid);
      const value = await state(); unchangedAdapters(value);
      assert.equal(value.observation, false); assert.equal(value.observers, 0);
      const entry = { label, value }; record.checkpoints.push(entry); return entry;
    }),
    restore: guarded(async ({ settled } = {}) => {
      assert.equal(settled, true, 'Restoration requires all owned business/witness jobs to have returned');
      assert.equal(record.state, 'active'); await samePage(); assert.equal(await pid(), record.target.pid);
      const current = await state(); unchangedAdapters(current);
      assert.equal(current.observation, false); assert.equal(current.observers, 0);
      record.state = 'restoring';
      await persist();
      await evaluate(`(()=>{__inspectee__._inspectee.adapters.DOM.tree.${record.initial.observation
        ? 'enableObservation' : 'disableObservation'}();return true;})()`);
      record.restored = await state(); unchangedAdapters(record.restored);
      assert.equal(record.restored.observation, record.initial.observation);
      assert.equal(record.restored.observers, record.initial.observation ? record.restored.roots : 0);
      await evaluate('(()=>{delete globalThis.__solidMiniLogicalObservation;return true;})()'); owns = false;
      record.state = 'restored'; return record;
    }),
    defer(reason) {
      // Host bookkeeping only: never contact a failed or unsettled target.
      record.state = 'deferred'; record.deferredCleanup = String(reason);
    },
  };
}
