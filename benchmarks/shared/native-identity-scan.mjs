// Self-contained: automator serializes this function into AppService.
export function installNativeIdentityScan(page = getCurrentPages().slice(-1)[0]) {
  page.__nativeIdentityScan = async () => {
    if (page.__nativeIdentityState?.active) throw new Error('Identity scan already active');
    const proto = Object.getPrototypeOf(page.createSelectorQuery());
    const descriptor = Object.getOwnPropertyDescriptor(proto, 'in');
    if (!descriptor || typeof descriptor.value !== 'function') throw new Error('Query.in descriptor missing');
    const members = [...page.__componentInstances];
    const state = page.__nativeIdentityState = { active: true, cancelled: false,
      completed: 0, rows: Array(members.length).fill(null), hosts: [], errors: [] };
    let rejectCancelled;
    const cancelled = new Promise((_, reject) => { rejectCancelled = reject; });
    let restored = false;
    const capture = () => ({ ...state, props: page.data.componentRows, pending: page.__componentStats().pending });
    const restore = () => {
      if (restored) return;
      Object.defineProperty(proto, 'in', descriptor);
      restored = true; state.active = false;
    };
    // Host RPC timeout cannot unwind an AppService promise whose callback is lost.
    page.__nativeIdentityCancel = () => {
      if (state.active) {
        state.cancelled = true;
        restore();
        rejectCancelled(new Error('Identity scan cancelled after host timeout'));
      }
      return capture();
    };
    Object.defineProperty(proto, 'in', { ...descriptor, value: function(host) {
      state.hosts.push({ nativeId: host.__wxExparserNodeId__,
        expectedId: (host.properties.row ?? host.properties.meta ?? host.properties.hot)?.id,
        valueId: host.data.value?.id });
      return descriptor.value.call(this, host);
    } });
    try {
      await Promise.race([cancelled, Promise.all(members.map((member, index) => Promise.resolve().then(() => member.witness()).then(row => {
        if (!state.cancelled) { state.rows[index] = row; state.completed++; }
      }, error => {
        if (!state.cancelled) state.errors.push({ index, error: String(error.stack ?? error) });
        throw error;
      })))]);
      if (state.cancelled) throw new Error('Identity scan cancelled after host timeout');
      if (state.hosts.length !== members.length) throw new Error('Identity host capture count mismatch');
      restore();
      return capture();
    } finally { restore(); }
  };
}
