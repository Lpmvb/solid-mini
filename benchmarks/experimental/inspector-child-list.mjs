// Diagnostic candidate only. This is never imported by the application runtime
// and does not install itself into the SDK or disable inspector observation.
export function wrapInspectorChildListChanged(tree, original) {
  const viewer = tree.treeViewer;
  const predecessor = (parent, node, mode) => {
    if (viewer.getParent(node, mode) !== parent) return { supported: false };
    let cursor = node;
    const seen = new Set();
    while (cursor !== parent) {
      if (seen.has(cursor)) return { supported: false };
      seen.add(cursor);
      if (viewer.isShadowRoot(cursor)) {
        return cursor.getHostNode() === parent ? { supported: true, node: null } : { supported: false };
      }
      const container = cursor.parentNode, index = cursor.parentIndex;
      if (!container || !Array.isArray(container.childNodes) || !Number.isInteger(index) || index < 0 ||
          container.childNodes[index] !== cursor) return { supported: false };
      for (let i = index - 1; i >= 0; i--) {
        const children = viewer.findLogicalChildren(container.childNodes[i], mode);
        if (children.length) return { supported: true, node: children[children.length - 1] };
      }
      if (container === parent) {
        const shadow = viewer.isGeneralComponent(parent) && viewer.getInnerComponentName(parent) === null
          ? parent.getShadowRoot() : null;
        return { supported: true, node: shadow ?? null };
      }
      // Only transparent virtual wrappers may be crossed. Slots, shadow roots,
      // inner components and other modes keep the original SDK implementation.
      if (!viewer.shouldSkipVirtual(container)) return { supported: false };
      cursor = container;
    }
    return { supported: false };
  };
  return (parent, added, removed) => {
    const id = tree.nodeIdMap.get(parent), mode = tree.getMode();
    if (mode !== 'shadow-skip-virtual' || !id || !tree.isAlreadySent(id) || !tree.isChildNodeAlreadySent(id)) {
      return original(parent, added, removed);
    }
    // Resolve the whole batch before emitting anything, so fallback cannot
    // duplicate removals or partially inserted nodes.
    const positions = (added ?? []).map(node => predecessor(parent, node, mode));
    if (positions.some(value => !value.supported)) return original(parent, added, removed);
    removed?.forEach(node => {
      const removedId = tree.nodeIdMap.get(node);
      if (removedId && tree.isAlreadySent(removedId)) {
        tree.emitCDPMessage('childNodeRemoved', { parentNodeId: id, nodeId: removedId });
      } else console.error('unknown removedNode', node);
    });
    added?.forEach((node, index) => {
      const previous = positions[index].node, previousNodeId = previous ? tree.nodeIdMap.get(previous) : 0;
      tree._getCDPNode(node, id, tree.options.childInsertedSendDepth ?? 0).then(value => {
        tree.emitCDPMessage('childNodeInserted', { parentNodeId: id, previousNodeId, node: value });
      });
    });
  };
}
