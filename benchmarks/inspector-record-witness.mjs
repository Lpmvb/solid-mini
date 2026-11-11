export function installInspectorRecordWitness(recorder, { observeMessages = true } = {}) {
  const need = (value, message) => { if (!value) throw Error(message); };
  need(recorder && !recorder.assertMode && !recorder.originEventDispatch && recorder.isStop === false,
    'Recorder must be idle, unpatched and never stopped');
  const bus = recorder.messager, descriptor = Object.getOwnPropertyDescriptor(bus, 'send');
  const original = observeMessages ? bus.send : null, dispatch = window.exparser.Event.dispatchEvent;
  const fields = ['isStop', 'originEventDispatch'].map(key => [key, Object.getOwnPropertyDescriptor(recorder, key)]);
  const auto = Object.getOwnPropertyDescriptor(window, '__autotest');
  const messages = [];
  let restored = false;
  function owned(...args) {
    const message = args.at(-1);
    if (message && ['autoTest.command', 'autoTest.callback'].includes(message.command)) {
      need(messages.length < 64, 'Recording witness limit');
      messages.push({ at: performance.now(), args: JSON.parse(JSON.stringify(args)) });
    }
    return original.apply(this, args);
  }
  if (observeMessages) {
    Object.defineProperty(bus, 'send', { configurable: true, writable: true, value: owned });
    if (bus.send !== owned) {
      if (descriptor) Object.defineProperty(bus, 'send', descriptor); else delete bus.send;
      throw Error('Messenger proxy does not expose the installed witness');
    }
  }
  const sameDescriptor = () => {
    const actual = Object.getOwnPropertyDescriptor(bus, 'send');
    return descriptor ? actual && Reflect.ownKeys(descriptor).every(key => actual[key] === descriptor[key]) : !actual;
  };
  const state = () => ({ at: performance.now(), stopped: recorder.isStop,
    patched: !!recorder.originEventDispatch, dispatchOriginal: window.exparser.Event.dispatchEvent === dispatch,
    messages: JSON.parse(JSON.stringify(messages)), restored });
  return {
    state,
    restore() {
      need(!restored && (observeMessages ? bus.send === owned : sameDescriptor()), 'Recording witness ownership changed');
      need(!recorder.originEventDispatch && window.exparser.Event.dispatchEvent === dispatch,
        'Stop recording and restore native dispatch first');
      if (observeMessages) {
        if (descriptor) Object.defineProperty(bus, 'send', descriptor); else delete bus.send;
      }
      for (const [key, value] of fields) {
        if (value) Object.defineProperty(recorder, key, value); else delete recorder[key];
      }
      if (auto) Object.defineProperty(window, '__autotest', auto); else delete window.__autotest;
      need(observeMessages ? bus.send === original : sameDescriptor(), 'Original messenger was not restored');
      for (const [key, value] of fields) {
        const actual = Object.getOwnPropertyDescriptor(recorder, key);
        need(value ? actual && Reflect.ownKeys(value).every(field => actual[field] === value[field]) : !actual,
          'Recorder descriptor was not restored: ' + key);
      }
      restored = true;
      return { ...state(), messengerRestored: sameDescriptor(), autoRestored:
        auto ? Reflect.ownKeys(auto).every(key => Object.getOwnPropertyDescriptor(window, '__autotest')?.[key] === auto[key])
          : !Object.hasOwn(window, '__autotest') };
    },
  };
}

export function installInspectorRecordMessages(service, key) {
  const need = (value, message) => { if (!value) throw Error(message); };
  need(!Object.hasOwn(service, key), 'Record message witness already exists');
  need(service._beforeSendListeners instanceof Map, 'Expected original preload messenger');
  const descriptor = Object.getOwnPropertyDescriptor(service, 'send'), original = service.send;
  const messages = [], errors = [];
  let restored = false;
  function owned(...args) {
    const message = args.at(-1);
    if (['autoTest.command', 'autoTest.callback'].includes(message?.command)) {
      if (messages.length >= 64) { if (!errors.length) errors.push('Recording witness limit'); }
      else {
        try { messages.push({ at: performance.now(), args: JSON.parse(JSON.stringify(args)) }); }
        catch (error) { if (!errors.length) errors.push(String(error)); }
      }
    }
    return original.apply(this, args);
  }
  Object.defineProperty(service, 'send', { configurable: true, writable: true, value: owned });
  if (service.send !== owned) {
    if (descriptor) Object.defineProperty(service, 'send', descriptor); else delete service.send;
    throw Error('Expected original preload send, received a proxy');
  }
  const state = () => ({ messages: JSON.parse(JSON.stringify(messages)), errors: [...errors], restored });
  const witness = {
    state,
    restore() {
      need(!restored && service[key] === witness && service.send === owned,
        'Record message witness ownership changed');
      if (descriptor) Object.defineProperty(service, 'send', descriptor); else delete service.send;
      need(service.send === original, 'Original preload send was not restored');
      restored = true;
      delete service[key];
      return { ...state(), sendRestored: true, keyAbsent: !Object.hasOwn(service, key) };
    },
  };
  service[key] = witness;
  return state();
}
