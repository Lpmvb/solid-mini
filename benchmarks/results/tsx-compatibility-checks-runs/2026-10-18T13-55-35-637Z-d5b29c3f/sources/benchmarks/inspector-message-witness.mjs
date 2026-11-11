// Diagnostic oracle only: flatten the actual logical children independently of
// the candidate, then compare the messages emitted by the real SDK formatter.
export function installInspectorMessageWitness(tree, getChildren) {
  const original = tree._getCDPNode, descriptor = Object.getOwnPropertyDescriptor(tree, '_getCDPNode');
  const active = [], expected = new Map();
  let events = [], verified = 0, errors = 0;
  const enqueue = (key, value) => {
    if (!expected.has(key)) expected.set(key, []);
    expected.get(key).push(value);
  };
  const pending = () => [...expected.values()].reduce((sum, queue) => sum + queue.length, 0);
  const formatter = function(node, parentId, depth) {
    const context = active.at(-1), next = context?.added[context.index];
    let previousNodeId;
    const direct = context && context.parentId === parentId && next?.node === node;
    if (direct) {
      previousNodeId = next.previous ? tree.nodeIdMap.get(next.previous) : 0;
      context.index++;
    }
    const promise = original.call(this, node, parentId, depth);
    if (direct) enqueue(`childNodeInserted:${parentId}:${tree.nodeIdMap.get(node)}`, {
      parentNodeId: parentId, previousNodeId, nodeId: tree.nodeIdMap.get(node),
    });
    return promise;
  };
  const listener = (name, value) => {
    if (!['childNodeInserted', 'childNodeRemoved', 'childNodeCountUpdated'].includes(name)) return;
    const actual = name === 'childNodeInserted'
      ? { parentNodeId: value.parentNodeId, previousNodeId: value.previousNodeId, nodeId: value.node.nodeId }
      : name === 'childNodeRemoved' ? { parentNodeId: value.parentNodeId, nodeId: value.nodeId }
        : { nodeId: value.nodeId, childNodeCount: value.childNodeCount };
    const key = name === 'childNodeCountUpdated' ? `${name}:${value.nodeId}`
      : `${name}:${value.parentNodeId}:${actual.nodeId}`;
    const queue = expected.get(key), wanted = queue?.shift();
    if (queue?.length === 0) expected.delete(key);
    const matches = !!wanted && Object.keys(wanted).every(key => wanted[key] === actual[key]);
    if (matches) verified++; else errors++;
    events.push({ name, actual, expected: wanted ?? null, matches });
  };
  Object.defineProperty(tree, '_getCDPNode', { configurable: true, writable: true, value: formatter });
  tree.addEventListener(listener);
  return {
    wrap(changed) {
      return (parent, added, removed) => {
        const parentId = tree.nodeIdMap.get(parent), mode = tree.getMode();
        if (!parentId || !tree.isAlreadySent(parentId)) return changed(parent, added, removed);
        const expanded = tree.isChildNodeAlreadySent(parentId);
        const children = getChildren.call(tree.treeViewer, parent, mode);
        if (!expanded) enqueue(`childNodeCountUpdated:${parentId}`, { nodeId: parentId, childNodeCount: children.length });
        else removed?.forEach(node => {
          const nodeId = tree.nodeIdMap.get(node);
          if (nodeId && tree.isAlreadySent(nodeId)) enqueue(`childNodeRemoved:${parentId}:${nodeId}`, { parentNodeId: parentId, nodeId });
        });
        const context = { parentId, index: 0, added: expanded ? (added ?? []).map(node => {
          const index = children.indexOf(node);
          return { node, previous: index > 0 ? children[index - 1] : null };
        }) : [] };
        active.push(context);
        try { return changed(parent, added, removed); }
        finally {
          active.pop();
          if (context.index !== context.added.length) {
            errors++; events.push({ name: 'missingFormatter', matches: false,
              expected: context.added.length, actual: context.index });
          }
        }
      };
    },
    state() { return { verified, errors, pending: pending(), owned: tree._getCDPNode === formatter }; },
    takeEvents() { const output = events; events = []; return output; },
    restore() {
      if (tree._getCDPNode !== formatter || active.length || pending() || errors) throw Error('Inspector message witness ownership or validation failed');
      if (descriptor) Object.defineProperty(tree, '_getCDPNode', descriptor); else delete tree._getCDPNode;
      tree.removeEventListener(listener);
      if (tree._getCDPNode !== original) throw Error('Inspector formatter restoration failed');
      return { restored: true, verified, errors, pending: pending() };
    },
  };
}
