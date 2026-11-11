// Opt-in SDK candidate. Cache keys are actual SDK nodes, never reusable IDs.
// Unknown nodes/payloads always retain the original message dispatch.
export function installInspectorAttributeCache(tree, options = {}) {
  const names = ['emitCDPMessage', 'getDocument', '_reset'];
  const originals = Object.fromEntries(names.map(name => [name, tree[name]]));
  const descriptors = Object.fromEntries(names.map(name => [name, Object.getOwnPropertyDescriptor(tree, name)]));
  if (names.some(name => typeof originals[name] !== 'function') || typeof tree.getNodeById !== 'function' ||
    typeof tree.getMode !== 'function' || typeof WeakRef !== 'function')
    throw Error('Unsupported inspector cache target');
  if (names.some(name => descriptors[name] ? !descriptors[name].configurable : !Object.isExtensible(tree)))
    throw Error('Unsupported inspector cache descriptors');
  let cache = new WeakMap(), identities = new WeakMap(), nextIdentity = 0;
  const owners = new Map();
  let generation = 0, upperBound = 0, pendingDocuments = 0, mutations = 0, active = true;
  let mode = tree.getMode(), resets = 0, forgotten = 0;
  const notify = event => options.onEvent?.({ ...event, generation });
  const resolve = id => {
    const node = tree.getNodeById(id);
    if (owners.has(id) && owners.get(id).deref() !== node) forget(id);
    if (!node || (typeof node !== 'object' && typeof node !== 'function')) return null;
    if (!identities.has(node)) identities.set(node, ++nextIdentity);
    return { node, identity: identities.get(node) };
  };
  const invalidate = reason => {
    cache = new WeakMap(); owners.clear(); upperBound = 0; generation++; resets++; mode = tree.getMode();
    notify({ type: 'cacheReset', reason });
    return generation;
  };
  const ensureMode = () => { if (tree.getMode() !== mode) invalidate('mode-changed'); };
  const seed = payload => {
    if (!active || !payload) return;
    ensureMode();
    if (Number.isInteger(payload.nodeId)) {
      const resolved = resolve(payload.nodeId), attributes = payload.attributes ?? [];
      const valid = Array.isArray(attributes) && attributes.length % 2 === 0 && attributes.every(value => typeof value === 'string');
      const childIds = ['children', 'shadowRoots', 'pseudoElements'].flatMap(key => (payload[key] ?? []).map(child => child.nodeId));
      if (payload.contentDocument) childIds.push(payload.contentDocument.nodeId);
      if (resolved && valid) {
        const previous = cache.get(resolved.node);
        if (previous && previous.id !== payload.nodeId) forget(previous.id);
        if (!cache.has(resolved.node)) upperBound++;
        const values = new Map();
        for (let i = 0; i < attributes.length; i += 2) values.set(attributes[i], attributes[i + 1]);
        cache.set(resolved.node, { id: payload.nodeId, values, children: new Set(childIds) });
        owners.set(payload.nodeId, new WeakRef(resolved.node));
      } else forget(payload.nodeId);
      notify({ type: 'nodeSeed', nodeId: payload.nodeId, identity: resolved?.identity ?? null,
        cacheable: !!resolved && valid, attributes: Array.isArray(attributes) ? [...attributes] : [] });
    }
    if (payload.root) seed(payload.root);
    for (const key of ['children', 'shadowRoots', 'pseudoElements']) for (const child of payload[key] ?? []) seed(child);
    if (payload.contentDocument) seed(payload.contentDocument);
  };
  const entry = id => {
    const resolved = resolve(id), value = resolved && cache.get(resolved.node);
    return { resolved, value: value?.id === id ? value : null };
  };
  const forget = (id, seen = new Set()) => {
    if (seen.has(id)) return;
    seen.add(id);
    const node = owners.get(id)?.deref(), value = node && cache.get(node);
    if (!owners.delete(id)) return;
    upperBound--;
    if (!value || value.id !== id) return;
    cache.delete(node); forgotten++;
    notify({ type: 'cacheForget', nodeId: id, identity: identities.get(node) });
    for (const child of value.children) forget(child, seen);
  };
  const wrappers = {
    emitCDPMessage: function(name, value) {
      options.onMessage?.(name);
      ensureMode();
      if (name === 'documentUpdated') invalidate('document-updated');
      if (name === 'attributeModified' || name === 'attributeRemoved') {
        mutations++;
        const { resolved, value: record } = entry(value.nodeId);
        const values = record?.values, present = values?.has(value.name) ?? false;
        const previous = present ? values.get(value.name) : null;
        const classification = !values ? 'unknown' : name === 'attributeRemoved'
          ? present ? 'changed' : 'unchanged' : present && previous === value.value ? 'unchanged' : 'changed';
        const suppressed = !!options.filter && classification === 'unchanged';
        notify({ type: name, nodeId: value.nodeId, identity: resolved?.identity ?? null, name: value.name,
          value: name === 'attributeModified' ? value.value : null,
          known: !!values, present, previous, classification, suppressed });
        if (values) {
          if (name === 'attributeRemoved') values.delete(value.name); else values.set(value.name, value.value);
        }
        if (suppressed) return;
      } else if (name === 'childNodeInserted') {
        mutations++; seed(value.node);
        entry(value.parentNodeId).value?.children.add(value.node.nodeId);
      } else if (name === 'childNodeRemoved') {
        mutations++; forget(value.nodeId);
        entry(value.parentNodeId).value?.children.delete(value.nodeId);
      } else if (name === 'setChildNodes') {
        mutations++;
        // A partial child refresh can replace IDs; forget the former known
        // subtree before trusting the newly delivered payloads.
        const parent = entry(value.parentId).value;
        for (const child of parent?.children ?? []) forget(child);
        if (parent) parent.children = new Set(value.nodes.map(node => node.nodeId));
        for (const node of value.nodes) seed(node);
      }
      try {
        return options.dispatch ? options.dispatch(originals.emitCDPMessage, this, name, value)
          : originals.emitCDPMessage.call(this, name, value);
      } catch (error) {
        // Earlier listeners may have received the event while later ones did
        // not. No cached value is safe to suppress after a partial dispatch.
        invalidate('dispatch-failed'); throw error;
      }
    },
    getDocument: function(...args) {
      const current = invalidate('get-document'), before = mutations, requestedMode = mode;
      pendingDocuments++;
      return (async () => {
        try {
          const document = await originals.getDocument.apply(this, args);
          ensureMode();
          if (active && current === generation && before === mutations && requestedMode === mode) seed(document);
          else if (active) notify({ type: 'documentSeedSkipped', requestedGeneration: current,
            reason: current !== generation ? 'generation-changed' : 'mutation-during-read' });
          return document;
        } finally { pendingDocuments--; }
      })();
    },
    _reset: function(...args) { invalidate('sdk-reset'); return originals._reset.apply(this, args); },
  };
  const owned = () => names.every(name => tree[name] === wrappers[name]);
  for (const name of names) Object.defineProperty(tree, name, { configurable: true, writable: true, value: wrappers[name] });
  return {
    seed,
    state() { return { generation, resets, forgotten, knownUpperBound: upperBound, pendingDocuments, active, owned: owned() }; },
    restore() {
      if (!active || !owned() || pendingDocuments) throw Error('Inspector cache ownership or document request unsettled');
      for (const name of names) {
        if (descriptors[name]) Object.defineProperty(tree, name, descriptors[name]); else delete tree[name];
      }
      active = false; cache = new WeakMap(); identities = new WeakMap(); owners.clear(); upperBound = 0;
      return { restored: names.every(name => tree[name] === originals[name]), knownUpperBound: upperBound, pendingDocuments };
    },
  };
}
