import assert from 'node:assert/strict';
import test from 'node:test';
import { inspectInspectorIndexes } from '../inspector-detached-index.mjs';

function fixture() {
  const root = {}, tree = { roots:[root], nodeIdMap:new Map(), pseudoNodeIdMap:new Map(), idNodeMap:new Map(),
    treeViewer:{ isShadowRoot:n => n.shadow === true, getParent() { throw Error('Display parent must not be used'); } },
    deleteNode(node) {
      this.idNodeMap.delete(this.nodeIdMap.get(node)); this.nodeIdMap.delete(node);
      for (const id of Object.values(this.pseudoNodeIdMap.get(node) ?? {})) this.idNodeMap.delete(id);
      this.pseudoNodeIdMap.delete(node);
    } };
  const add = (node,id,type) => { tree.idNodeMap.set(id,{ node,pseudoType:type });
    if (type) tree.pseudoNodeIdMap.set(node,{ ...(tree.pseudoNodeIdMap.get(node) ?? {}),[type]:id }); else tree.nodeIdMap.set(node,id); };
  add(root,1); return { root,tree,add };
}

test('physical component and shadow ancestry retain live nodes even if display parent is hidden', () => {
  const { root,tree,add } = fixture(), host = { parentNode:root }, shadow = { shadow:true,getHostNode:() => host }, child = { parentNode:shadow };
  add(host,2); add(shadow,3); add(child,4); add(child,5,'before');
  const entry = tree.idNodeMap.get(4), pseudo = tree.pseudoNodeIdMap.get(child);
  const r = inspectInspectorIndexes(tree,true);
  assert.equal(r.counts.detached,0); assert.deepEqual(r.connectedIds,[1,2,3,4]);
  assert.equal(tree.idNodeMap.get(4),entry); assert.equal(tree.pseudoNodeIdMap.get(child),pseudo);
});

test('a detached subtree retaining its owner root is removed while live and pseudo identities survive', () => {
  const { root,tree,add } = fixture(), dead = { ownerShadowRoot:root }, leaf = { parentNode:dead };
  add(dead,2); add(leaf,3); add(leaf,4,'after'); add(root,5,'before');
  const before = inspectInspectorIndexes(tree);
  assert.equal(before.counts.detached,2); assert.equal(tree.idNodeMap.size,5);
  const r = inspectInspectorIndexes(tree,true);
  assert.equal(r.counts.reverseRemoved,3); assert.deepEqual(r.after,{ nodes:1,reverse:2,pseudoNodes:1 });
  assert.equal(leaf.parentNode,dead); assert.equal(dead.ownerShadowRoot,root);
  assert.deepEqual(inspectInspectorIndexes(tree).counts,{ attached:1,detached:0,attachedPseudo:1,detachedPseudo:0,reverseRemoved:0 });
});

test('cycles and inconsistent reverse entries fail before deleting any nodes', () => {
  for (const kind of ['cycle','node','pseudo','orphan']) {
    const { tree,add } = fixture(), dead = {}; add(dead,2);
    if (kind === 'cycle') dead.parentNode = dead;
    if (kind === 'node') tree.idNodeMap.get(2).node = {};
    if (kind === 'pseudo') { add(dead,3,'before'); tree.idNodeMap.get(3).pseudoType = 'after'; }
    if (kind === 'orphan') tree.idNodeMap.set(3,{ node:dead });
    assert.throws(() => inspectInspectorIndexes(tree,true), /cycle|index mismatch/);
    assert.equal(tree.nodeIdMap.get(dead),2); assert(tree.idNodeMap.has(2));
  }
});

test('pseudo-only detached records are counted and released and unknown shadow roots fail closed', () => {
  const { tree,add } = fixture(), dead = {}; add(dead,2,'before');
  assert.equal(inspectInspectorIndexes(tree,true).counts.detachedPseudo,1);
  add({ shadow:true },3); assert.throws(() => inspectInspectorIndexes(tree,true), /shadow-root host/);
  assert(tree.idNodeMap.has(3));
});
