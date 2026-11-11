// This observer stays in the UI renderer while the view briefly pauses.
export async function observeInspectorListenerBindings(config) {
  const b = '/Applications/wechatwebdevtools.app/Contents/Resources/app.asar/js/';
  const get = require(b + '9eee66f818065fa6881814a83bcfe0cf.js').default;
  const s = get(require(b + '4e21599cebc2825cfb5c6be748ef7f74.js').IWebviewManagerServiceMain);
  const command = (method, params = {}) => s.sendDebuggerCommand(config.viewId, method, params);
  const checked = response => {
    if (response.exceptionDetails) throw Error(JSON.stringify(response.exceptionDetails));
    return response.result;
  };
  if (Object.hasOwn(globalThis, config.key)) throw Error('UI binding owner exists');
  const out = { events: [], errors: [], breakpoints: [], cleanup: {} };
  const pageKey = JSON.stringify(config.key), owner = JSON.stringify(config.owner);
  let owned = false, subscription, pageOwned = false;
  async function stop() {
    for (const entry of out.breakpoints) if (!entry.removed) try {
      await command('Debugger.removeBreakpoint', { breakpointId: entry.breakpointId }); entry.removed = true;
    } catch (error) { out.errors.push(String(error)); }
    if (owned) try { await command('Debugger.disable'); owned = false; out.cleanup.debuggerRestoredDisabled = true; }
    catch (error) { out.errors.push(String(error)); }
    if (subscription) try { await subscription.dispose(); subscription = null; out.cleanup.subscriptionDisposed = true; }
    catch (error) { out.errors.push(String(error)); }
    if (pageOwned) try {
      out.cleanup.page = checked(await command('Runtime.evaluate', { returnByValue: true, expression: `(()=>{
        const p=globalThis[${pageKey}];if(p?.owner!==${owner})throw Error('View binding owner changed');
        const seen=p.seen;delete globalThis[${pageKey}];return{keyAbsent:!Object.hasOwn(globalThis,${pageKey}),seen};})()` })).value;
      pageOwned = false;
    } catch (error) { out.errors.push(String(error)); }
    return out;
  }
  try {
    let disabledError;
    try { await command('Debugger.getScriptSource', { scriptId: config.scriptId }); }
    catch (error) { disabledError = String(error); }
    if (!/Debugger agent is not enabled/.test(disabledError ?? '')) throw Error('Debugger is not verified disabled');
    out.initialDebuggerDisabled = true;
    const event = await s.onDynamicEvent(config.viewId, 'debuggerMessage');
    subscription = event(async event => {
      if (event.method !== 'Debugger.paused') return;
      const entry = out.breakpoints.find(b => event.params.hitBreakpoints?.includes(b.breakpointId));
      if (!entry) { out.errors.push('Unowned debugger pause; left untouched'); return; }
      try {
        if (out.events.length >= 6) throw Error('Binding event limit');
        const site = config.sites[entry.callbackIndex], frame = event.params.callFrames[0];
        const guards = Object.entries(site.guards).map(([name, expression]) => JSON.stringify(name) + ':(' + expression + ')').join(',');
        const table = site.tableExpression ? `Object.keys(${site.tableExpression})` : 'null';
        const sdk = checked(await command('Debugger.evaluateOnCallFrame', { callFrameId: frame.callFrameId, returnByValue: true,
          expression: `({at:performance.now(),timeOrigin:performance.timeOrigin,command:${site.commandExpression},guards:{${guards}},tableKeys:${table},tableMatch:${site.tableExpression ? `Boolean(${site.tableExpression}['PC13'])` : 'null'},ibEnabled:${site.callbackIndex === 3 ? `(()=>{const d=Object.getOwnPropertyDescriptor(this,'_enabled');return{own:!!d,data:!!d&&Object.hasOwn(d,'value'),type:typeof d?.value}})()` : 'null'}})` })).value;
        const caller = event.params.callFrames.find(f => f.functionName === 'solidMiniListenerSlotProbe');
        const wrapper = caller ? checked(await command('Debugger.evaluateOnCallFrame', { callFrameId: caller.callFrameId, returnByValue: true,
          expression: '({id:event.id,slot,owner,command:args[0]?.command,timeOrigin:performance.timeOrigin})' })).value : null;
        out.events.push({ callbackIndex: entry.callbackIndex, location: frame.location, functionName: frame.functionName,
          sdk, wrapper, stack: event.params.callFrames.slice(0, 12).map(f => ({ functionName: f.functionName, location: f.location })) });
      } catch (error) { out.errors.push(String(error)); }
      finally { try { await command('Debugger.resume'); } catch (error) { out.errors.push(String(error)); } }
    });
    await command('Debugger.enable'); owned = true;
    if ((await command('Debugger.getScriptSource', { scriptId: config.scriptId })).scriptSource !== config.source)
      throw Error('SDK source changed');
    out.sourceMatched = true;
    out.page = checked(await command('Runtime.evaluate', { returnByValue: true, expression: `(()=>{
      if(Object.hasOwn(globalThis,${pageKey}))throw Error('View binding owner exists');
      Object.defineProperty(globalThis,${pageKey},{configurable:true,value:{owner:${owner},seen:Array(6).fill(false)}});
      return{timeOrigin:performance.timeOrigin};})()` })).value;
    pageOwned = true;
    for (const site of config.sites) {
      const bp = await command('Debugger.setBreakpoint', { location: { scriptId: config.scriptId, ...site.location },
        condition: `globalThis[${pageKey}]?.owner===${owner}&&${site.commandExpression}==='PC13'&&!globalThis[${pageKey}].seen[${site.callbackIndex}]&&(globalThis[${pageKey}].seen[${site.callbackIndex}]=true)` });
      const entry = { callbackIndex: site.callbackIndex, ...bp }; out.breakpoints.push(entry);
      if (bp.actualLocation.scriptId !== config.scriptId || bp.actualLocation.lineNumber !== site.location.lineNumber ||
          bp.actualLocation.columnNumber < site.location.columnNumber || bp.actualLocation.columnNumber >= site.end.columnNumber)
        throw Error('Breakpoint resolved outside callback body');
    }
    Object.defineProperty(globalThis, config.key, { configurable: true, value: { stop } });
    return { started: true, initialDebuggerDisabled: out.initialDebuggerDisabled, sourceMatched: out.sourceMatched,
      breakpoints: out.breakpoints, page: out.page };
  } catch (error) {
    out.errors.push(String(error)); await stop(); return { started: false, ...out };
  }
}
