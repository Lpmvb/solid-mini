import assert from 'node:assert/strict';

// Runs in the view context. Borrow methods without constructing another SDK service.
export function installInspectorInputBinding(replayer, modules, candidate, key) {
  const need = (value, message) => { if (!value) throw Error(message); };
  const recorder = this;
  need(!Object.hasOwn(globalThis, key), 'Input binding owner already exists');
  need(!recorder.originEventDispatch && recorder.isStop === false && !recorder.assertMode,
    'Input binding requires a fresh idle recorder');
  need(Function.prototype.toString.call(recorder.constructor) === candidate.originalRecorder,
    'Recorder constructor identity changed');
  need(Function.prototype.toString.call(replayer.constructor) === candidate.originalReplayer,
    'Replayer constructor identity changed');
  need(modules.recorderR.domFinder && modules.recorderS.inputTagNames && modules.recorderH.EPageframeCMD
    && modules.replayerR.getElement && modules.replayerI.inputTagNames, 'SDK closure modules are incomplete');
  const slots = [[recorder, 'recordEvent'], [recorder, 'formatInput'], [replayer, 'replayCommand']]
    .map(([object, name]) => ({ object, name, descriptor: Object.getOwnPropertyDescriptor(object, name),
      original: object[name], prototype: Object.getPrototypeOf(object) }));
  need(slots.every(s => typeof s.original === 'function' && (!s.descriptor || s.descriptor.configurable)),
    'SDK method descriptors cannot be restored');
  const errors = [];
  let active = 0, timers = 0, restored = false;
  const counts = { recordEvent: 0, formatInput: 0, replayCommand: 0, delayedCallbacks: 0 };
  const later = (fn, delay, ...args) => {
    timers++;
    try {
      return setTimeout(() => {
        try { counts.delayedCallbacks++; return fn(...args); }
        catch (error) { errors.push(String(error)); throw error; }
        finally { timers--; }
      }, delay);
    } catch (error) { timers--; throw error; }
  };
  const recorderPrototype = Function('r', 's', 'h', 'return (' + candidate.recorder + ').prototype')(
    modules.recorderR, modules.recorderS, modules.recorderH);
  const replayerPrototype = Function('r', 'i', 'setTimeout', 'return (' + candidate.replayer + ').prototype')(
    modules.replayerR, modules.replayerI, later);
  for (const slot of slots) {
    const method = (slot.object === recorder ? recorderPrototype : replayerPrototype)[slot.name];
    slot.owned = async function (...args) {
      active++; counts[slot.name]++;
      try { return await method.apply(this, args); }
      catch (error) { errors.push(String(error)); throw error; }
      finally { active--; }
    };
  }
  const same = (a, b) => a === b || !!a && !!b
    && Reflect.ownKeys(a).length === Reflect.ownKeys(b).length
    && Reflect.ownKeys(a).every(field => a[field] === b[field]);
  const state = () => ({ active, timers, errors: [...errors], counts: { ...counts }, restored,
    methodsOwned: slots.every(s => same(Object.getOwnPropertyDescriptor(s.object, s.name), s.installed)),
    originalMethods: slots.every(s => s.object[s.name] === s.original),
    originalDescriptors: slots.every(s => same(Object.getOwnPropertyDescriptor(s.object, s.name), s.descriptor)),
    prototypesOriginal: slots.every(s => Object.getPrototypeOf(s.object) === s.prototype) });
  const restoreSlot = slot => {
    if (slot.descriptor) Object.defineProperty(slot.object, slot.name, slot.descriptor);
    else delete slot.object[slot.name];
  };
  const controller = {
    state,
    restore() {
      need(!restored && globalThis[key] === controller && state().methodsOwned, 'Input binding ownership changed');
      need(active === 0 && timers === 0 && errors.length === 0, 'Input binding still has work or errors');
      need(!recorder.originEventDispatch, 'Stop recorder before restoring input methods');
      for (const slot of slots) restoreSlot(slot);
      need(state().originalMethods && state().originalDescriptors && state().prototypesOriginal,
        'Input binding restoration mismatch');
      restored = true; delete globalThis[key];
      return { ...state(), keyAbsent: !Object.hasOwn(globalThis, key) };
    },
  };
  try {
    for (const slot of slots) {
      Object.defineProperty(slot.object, slot.name, { configurable: true, writable: true, value: slot.owned });
      slot.installed = Object.getOwnPropertyDescriptor(slot.object, slot.name);
    }
    Object.defineProperty(globalThis, key, { configurable: true, value: controller });
    need(state().methodsOwned, 'Input binding installation mismatch');
  } catch (error) {
    for (const slot of slots) if (slot.installed) restoreSlot(slot);
    if (globalThis[key] === controller) delete globalThis[key];
    throw error;
  }
  return state();
}

// Uses read-only CDP scopes; never enables Debugger or pauses a business callback.
export async function bindInspectorInputCandidate(command, candidate, key, group, evidence) {
  const checked = result => { assert(!result.exceptionDetails, JSON.stringify(result.exceptionDetails)); return result.result; };
  const evaluate = expression => command('Runtime.evaluate', { expression, objectGroup: group }).then(checked);
  const properties = async objectId => {
    const result = await command('Runtime.getProperties', { objectId, ownProperties: true });
    assert(!result.exceptionDetails); return result;
  };
  const modules = async expression => {
    const fn = await evaluate(expression);
    assert.equal(fn.type, 'function');
    const scopeId = (await properties(fn.objectId)).internalProperties.find(p => p.name === '[[Scopes]]')?.value.objectId;
    assert(scopeId, 'SDK function scopes unavailable');
    const scopes = (await properties(scopeId)).result.filter(p => /^\d+$/.test(p.name) && p.value.description !== 'Global');
    const entries = [];
    for (const scope of scopes) {
      const fields = (await properties(scope.value.objectId)).result;
      entries.push({ description: scope.value.description, fields });
    }
    evidence.scopes.push({ expression, scopes: entries.map(s => ({ description: s.description,
      fields: s.fields.map(p => ({ name: p.name, type: p.value?.type })) })) });
    return name => {
      const field = entries.flatMap(s => s.fields).find(p => p.name === name);
      assert(field?.value?.objectId, 'SDK closure module missing: ' + expression + '/' + name);
      return field.value.objectId;
    };
  };
  evidence.scopes = [];
  const init = await modules('uiRecorder.initMessager');
  const replayer = checked(await command('Runtime.callFunctionOn', { objectId: init('i'), objectGroup: group,
    functionDeclaration: 'function(){return this.replayer}' }));
  assert(replayer.objectId);
  const record = await modules('uiRecorder.recordEvent'), format = await modules('uiRecorder.formatInput');
  const replayFn = checked(await command('Runtime.callFunctionOn', { objectId: replayer.objectId, objectGroup: group,
    functionDeclaration: 'function(){return this.replayCommand}' }));
  // A temporary reference allows the same scope reader to handle the non-global singleton method.
  const getReplayModules = async () => {
    const scopeId = (await properties(replayFn.objectId)).internalProperties.find(p => p.name === '[[Scopes]]')?.value.objectId;
    assert(scopeId);
    const fields = [];
    for (const scope of (await properties(scopeId)).result.filter(p => /^\d+$/.test(p.name) && p.value.description !== 'Global')) {
      const values = (await properties(scope.value.objectId)).result;
      fields.push(...values);
      evidence.scopes.push({ expression: 'actual replayer.replayCommand', description: scope.value.description,
        fields: values.map(p => ({ name: p.name, type: p.value?.type })) });
    }
    return name => { const field = fields.find(p => p.name === name); assert(field?.value?.objectId); return field.value.objectId; };
  };
  const replay = await getReplayModules();
  const recorder = await evaluate('uiRecorder');
  const ids = [replayer.objectId, format('r'), record('s'), record('h'), replay('r'), replay('i')];
  evidence.installed = checked(await command('Runtime.callFunctionOn', { objectId: recorder.objectId,
    objectGroup: group, returnByValue: true,
    functionDeclaration: `function(replayer,recorderR,recorderS,recorderH,replayerR,replayerI,candidate,key){
      return (${installInspectorInputBinding}).call(this,replayer,{recorderR,recorderS,recorderH,replayerR,replayerI},candidate,key)}`,
    arguments: [...ids.map(objectId => ({ objectId })), { value: candidate }, { value: key }],
  })).value;
  assert(evidence.installed.methodsOwned && !evidence.installed.restored);
  return evidence.installed;
}
