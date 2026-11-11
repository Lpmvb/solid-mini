// Serialized into the isolated preload; routing requires an explicit fresh binding.
export function installInspectorViewListeners(service, owner) {
  'use strict';
  if (owner === undefined) owner = null;
  const list = service._cmdListeners.get('51');
  if (!Array.isArray(list) || list.length !== 6 || list.some(f => String(f) !== 'function () { [native code] }'))
    throw Error('Unexpected page command listeners');
  const originals = list.slice(), commandCount = service._cmdListeners.size;
  let events = [], serial = 0, calls = 0, failures = 0, captured = false, payloadSerial = 0;
  let routeSlot = null, skipped = 0, activation = null;
  let activeCalls = 0;
  const payloadIds = new WeakMap();
  function plainData(value, keys) {
    if (!value || Object.getPrototypeOf(value) !== Object.prototype) return false;
    const own = Reflect.ownKeys(value);
    return own.length === keys.length && keys.every(key => {
      const d = Object.getOwnPropertyDescriptor(value, key);
      return d && Object.hasOwn(d, 'value') && d.enumerable;
    });
  }
  function describe(payload) {
    const arrays = [], nodes = [{ value: payload, path: '$', depth: 0 }];
    for (let i = 0; i < nodes.length && i < 64; i++) {
      const { value, path, depth } = nodes[i];
      if (!value || typeof value !== 'object') continue;
      if (Array.isArray(value)) { arrays.push({ path, length: value.length }); continue; }
      if (depth < 5) for (const key of Object.keys(value).slice(0, 8))
        nodes.push({ value: value[key], path: path + '.' + key, depth: depth + 1 });
    }
    return { command: typeof payload?.command === 'string' ? payload.command : null,
      keys: payload && typeof payload === 'object' ? Object.keys(payload).slice(0, 8) : [], arrays };
  }
  const wrappers = originals.map((original, slot) => function solidMiniListenerSlotProbe(...args) {
    const payload = args[0], event = { id: ++serial, slot, argc: args.length, owner, routeSlot, eligible: false, skipped: false };
    try {
      event.eligible = owned() && failures === 0 && this === undefined && args.length === 2 && plainData(payload, ['command', 'data']) &&
        Object.getOwnPropertyDescriptor(payload, 'command').value === 'PC13' &&
        plainData(args[1], ['from', 'fromShortName']);
      event.skipped = routeSlot !== null && event.eligible && slot !== routeSlot;
      if (payload && typeof payload === 'object') {
        if (!payloadIds.has(payload)) payloadIds.set(payload, ++payloadSerial);
        event.payloadId = payloadIds.get(payload);
      } else event.payloadId = null;
      if (slot === 0) {
        const start = performance.now(); event.shape = describe(payload);
        if (!captured && event.shape.arrays.some(a => a.length >= 100000)) {
          // One real large payload, bounded by serialized size, for offline replay.
          captured = true;
          const json = JSON.stringify(payload);
          if (json.length <= 16 * 1024 * 1024) event.payloadJSON = json;
          else event.payloadCaptureLimit = json.length;
        }
        event.observationMs = performance.now() - start;
      }
    } catch (error) { failures++; event.observationError = String(error); event.eligible = false; event.skipped = false; }
    events.push(event); calls++;
    if (event.skipped) skipped++;
    event.at = performance.now();
    activeCalls++;
    try { if (!event.skipped) return original.apply(this, args); }
    catch (error) { event.threw = true; throw error; }
    finally { event.end = performance.now(); activeCalls--; }
  });
  const owned = () => service._cmdListeners.get('51') === list && list.length === 6 &&
    wrappers.every((f, i) => list[i] === f) && service._cmdListeners.size === commandCount;
  list.splice(0, list.length, ...wrappers);
  const state = () => ({ owned: owned(), calls, failures, pendingEvents: events.length,
    listeners: list.length, commandCount, captured, routeSlot, skipped, originalCalls: calls - skipped, activation, activeCalls });
  return {
    state,
    routePC13(slot) {
      if (!owned() || failures || events.length || activeCalls || routeSlot !== null || !Number.isInteger(slot) || slot < 0 || slot > 5)
        throw Error('Invalid fresh listener route or ownership');
      routeSlot = slot; activation = { calls, at: performance.now(), timeOrigin: performance.timeOrigin };
      return state();
    },
    checkpoint() { if (activeCalls) throw Error('Active listener checkpoint'); return { at: performance.now(), timeOrigin: performance.timeOrigin, state: state() }; },
    takeEvents() { if (activeCalls) throw Error('Active listener drain'); const out = events; events = []; return out; },
    restore() {
      if (!owned() || events.length || failures || activeCalls) throw Error('Listener ownership or unread events changed');
      list.splice(0, list.length, ...originals);
      return { restored: service._cmdListeners.get('51') === list && originals.every((f, i) => list[i] === f),
        listeners: list.length, commandCount: service._cmdListeners.size, calls, failures, captured,
        routeSlot, skipped, originalCalls: calls - skipped, activation, activeCalls };
    },
  };
}

// The debugger observer runs in the UI, outside the briefly paused view.
export async function acquireInspectorViewService(config) {
  const b = '/Applications/wechatwebdevtools.app/Contents/Resources/app.asar/js/';
  const get = require(b + '9eee66f818065fa6881814a83bcfe0cf.js').default;
  const s = get(require(b + '4e21599cebc2825cfb5c6be748ef7f74.js').IWebviewManagerServiceMain);
  const command = (method, params = {}) => s.sendDebuggerCommand(config.viewId, method, params);
  const checked = response => {
    if (response.exceptionDetails) throw Error(JSON.stringify(response.exceptionDetails));
    return response.result;
  };
  const out = { errors: [], cleanup: {} };
  let owned = false, breakpoint, subscription, handle, callback, resolvePause;
  const pausePromise = new Promise(resolve => { resolvePause = resolve; });
  const key = JSON.stringify(config.key), cmd = JSON.stringify(config.cmd);
  try {
    let disabledError;
    try { await command('Debugger.getScriptSource', { scriptId: config.location.scriptId }); }
    catch (error) { disabledError = String(error); }
    if (!/Debugger agent is not enabled/.test(disabledError ?? '')) throw Error('Debugger is not verified disabled');
    out.initialDebuggerDisabled = true;
    const event = await s.onDynamicEvent(config.viewId, 'debuggerMessage');
    subscription = event(async event => {
      if (event.method !== 'Debugger.paused') return;
      try {
        if (!event.params.hitBreakpoints?.includes(breakpoint)) throw Error('Unowned debugger pause');
        const callFrameId = event.params.callFrames[0].callFrameId;
        out.initial = checked(await command('Debugger.evaluateOnCallFrame', { callFrameId, returnByValue: true,
          expression: '({exists:this._cmdListeners.has(e),size:this._cmdListeners.size,cmd:e})' })).value;
        handle = checked(await command('Debugger.evaluateOnCallFrame', { callFrameId, expression: 'this', objectGroup: config.group })).objectId;
      } catch (error) { out.errors.push(String(error)); }
      finally {
        try { await command('Debugger.resume'); } catch (error) { out.errors.push(String(error)); }
        resolvePause();
      }
    });
    await command('Debugger.enable'); owned = true;
    const source = await command('Debugger.getScriptSource', { scriptId: config.location.scriptId });
    if (source.scriptSource !== config.source) throw Error('Runtime preload source changed');
    out.sourceMatched = true;
    breakpoint = (await command('Debugger.setBreakpoint', { location: config.location, condition: `e===${cmd}` })).breakpointId;
    checked(await command('Runtime.evaluate', { returnByValue: true, expression: `(()=>{
      if(Object.hasOwn(globalThis,${key}))throw Error('Diagnostic key exists');
      Object.defineProperty(globalThis,${key},{configurable:true,value:function(){}});
      __global__.__messager__.onMessage(${cmd},globalThis[${key}]);return true})()` }));
    if (!out.initial) throw Error('Owned registration pause not observed');
    await pausePromise;
    if (out.errors.length || out.initial.exists !== false || out.initial.cmd !== config.cmd || !handle)
      throw Error('Fresh service boundary unavailable');
    callback = checked(await command('Runtime.callFunctionOn', { objectId: handle, objectGroup: config.group,
      functionDeclaration: 'function(cmd){const a=this._cmdListeners.get(cmd);if(a?.length!==1)throw Error("Expected one own listener");return a[0]}',
      arguments: [{ value: config.cmd }] })).objectId;
    if (!callback) throw Error('Missing exact callback handle');
    out.handle = handle;
  } catch (error) { out.errors.push(String(error)); }
  finally {
    if (breakpoint) try { await command('Debugger.removeBreakpoint', { breakpointId: breakpoint }); out.cleanup.breakpointRemoved = true; }
    catch (error) { out.errors.push(String(error)); }
    if (owned) try { await command('Debugger.disable'); out.cleanup.debuggerRestoredDisabled = true; }
    catch (error) { out.errors.push(String(error)); }
    if (subscription) try { await subscription.dispose(); out.cleanup.subscriptionDisposed = true; }
    catch (error) { out.errors.push(String(error)); }
    if (callback) try {
      out.cleanup.page = checked(await command('Runtime.evaluate', { returnByValue: true, expression: `(()=>{
        const f=globalThis[${key}];__global__.__messager__.offMessage(${cmd},f);delete globalThis[${key}];
        return{keyAbsent:!Object.hasOwn(globalThis,${key}),rows:document.querySelectorAll('.window-row').length}})()` })).value;
      out.cleanup.service = checked(await command('Runtime.callFunctionOn', { objectId: handle, returnByValue: true,
        functionDeclaration: `function(cmd,callback){const a=this._cmdListeners.get(cmd);
          if(!a||a.length>1||a.length===1&&a[0]!==callback)throw Error('Own callback changed');
          if(a.length)a.splice(0,1);this._cmdListeners.delete(cmd);
          return{keyAbsent:!this._cmdListeners.has(cmd),size:this._cmdListeners.size}}`,
        arguments: [{ value: config.cmd }, { objectId: callback }] })).value;
      if (config.retainCallback) out.callback = callback;
      else { await command('Runtime.releaseObject', { objectId: callback }); out.cleanup.callbackReleased = true; }
    } catch (error) { out.errors.push(String(error)); }
  }
  return out;
}
