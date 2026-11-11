// The displayed inspector parent may hide component boundaries. Determine
// reachability through actual parents and shadow-root hosts, never owner roots.
export function inspectInspectorIndexes(tree, release = false) {
  const roots = new Set(tree.roots), seen = new Set(), viewer = tree.treeViewer;
  if (!roots.size || typeof viewer.isShadowRoot !== 'function' || typeof tree.deleteNode !== 'function') throw Error('Unsupported inspector tree');
  const attached = node => {
    seen.clear();
    while (node) {
      if (roots.has(node)) return true;
      if (seen.has(node)) throw Error('Physical parent cycle'); seen.add(node);
      if (node.parentNode) node = node.parentNode;
      else if (viewer.isShadowRoot(node)) {
        if (typeof node.getHostNode !== 'function') throw Error('Unsupported shadow-root host');
        node = node.getHostNode();
      } else node = null;
    }
    return false;
  };
  const connected = [], connectedPseudo = [], before = { nodes: tree.nodeIdMap.size, reverse: tree.idNodeMap.size,
    pseudoNodes: tree.pseudoNodeIdMap.size }, counts = { attached: 0, detached: 0, attachedPseudo: 0, detachedPseudo: 0, reverseRemoved: 0 };
  let expected = 0;
  // Validate every index before permitting any deletion. Keep only live
  // witnesses; retaining an array of all detached nodes would defeat disposal.
  for (const [node,id] of tree.nodeIdMap) {
    const entry = tree.idNodeMap.get(id);
    if (entry?.node !== node || entry.pseudoType !== undefined) throw Error('Inspector node index mismatch');
    expected++;
    if (attached(node)) { counts.attached++; connected.push([node,id,entry]); }
    else { counts.detached++; counts.reverseRemoved++; }
  }
  for (const [node,pseudos] of tree.pseudoNodeIdMap) {
    const live = attached(node), entries = [];
    for (const [type,id] of Object.entries(pseudos)) {
      const entry = tree.idNodeMap.get(id);
      if (entry?.node !== node || entry.pseudoType !== type) throw Error('Inspector pseudo index mismatch');
      expected++; if (live) entries.push([id,entry]); else counts.reverseRemoved++;
    }
    if (live) { counts.attachedPseudo++; connectedPseudo.push([node,pseudos,entries]); }
    else counts.detachedPseudo++;
  }
  if (expected !== before.reverse) throw Error('Inspector reverse index mismatch');
  if (release) {
    for (const node of tree.nodeIdMap.keys()) if (!attached(node)) tree.deleteNode(node);
    for (const node of tree.pseudoNodeIdMap.keys()) if (!attached(node)) tree.deleteNode(node);
    for (const [node,id,entry] of connected) if (tree.nodeIdMap.get(node) !== id || tree.idNodeMap.get(id) !== entry) throw Error('Live node identity changed');
    for (const [node,pseudos,entries] of connectedPseudo) {
      if (tree.pseudoNodeIdMap.get(node) !== pseudos) throw Error('Live pseudo identity changed');
      for (const [id,entry] of entries) if (tree.idNodeMap.get(id) !== entry) throw Error('Live pseudo reverse identity changed');
    }
    if (tree.nodeIdMap.size !== counts.attached || tree.pseudoNodeIdMap.size !== counts.attachedPseudo ||
      tree.idNodeMap.size !== before.reverse - counts.reverseRemoved) throw Error('Detached index disposal incomplete');
  }
  return { release, before, counts, after: { nodes:tree.nodeIdMap.size, reverse:tree.idNodeMap.size, pseudoNodes:tree.pseudoNodeIdMap.size },
    connectedIds:connected.map(([,id]) => id), connectedPseudoIds:connectedPseudo.flatMap(([, ,entries]) => entries.map(([id]) => id)) };
}
