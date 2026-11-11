import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import ts from 'typescript-compiler';
import { wrapInspectorChildListChanged } from './experimental/inspector-child-list.mjs';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';

const source = process.argv[2];
assert(source, 'Pass the captured inspector capture.json');
const root = process.cwd(), run = runPaths(root, 'inspector-child-work');
await reserveRun(run);
const result = { state: 'running', source, samples: [],
  limits: 'Controlled offline replay of exact captured SDK methods against synthetic append notifications and virtual wrappers. Counts algorithmic work, not simulator duration, real mutation frequency, complete CDP formatting, or a deployed fix. No SDK installation or live target is changed.' };
const digest = text => createHash('sha256').update(text).digest('hex');
try {
  result.inputs = await hashFiles(root, [source, 'benchmarks/probe-inspector-child-work.mjs',
    'benchmarks/shared/evidence.mjs', 'benchmarks/experimental/inspector-child-list.mjs', 'package-lock.json']);
  const captured = JSON.parse(await readFile(source));
  assert.equal(captured.state, 'complete');
  const bytes = await readFile(captured.runtime.file), text = bytes.toString('utf8');
  assert.equal(bytes.length, captured.runtime.bytes);
  assert.equal(digest(bytes), captured.runtime.sha256);
  const ast = ts.createSourceFile('captured-runtime.js', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  assert.equal(ast.parseDiagnostics.length, 0);
  const classes = [];
  const visit = node => { if (ts.isClassDeclaration(node)) classes.push(node); ts.forEachChild(node, visit); };
  visit(ast);
  const select = (name, names) => {
    const matches = classes.filter(node => node.members.some(member => member.name?.getText(ast) === name));
    assert.equal(matches.length, 1, `Unique class for ${name}`);
    return names.map(method => {
      const matchesMethod = matches[0].members.filter(member => member.name?.getText(ast) === method);
      assert.equal(matchesMethod.length, 1);
      const node = matchesMethod[0], code = node.getText(ast);
      result.methods ??= [];
      result.methods.push({ class: matches[0].name.text, method, start: node.getStart(ast), end: node.end,
        sha256: digest(code) });
      return code;
    }).join('\n');
  };
  const observer = select('observeRoots', ['observeRoots']);
  // The runtime contains both old and glass-easel viewers. Bind the latter by
  // its observed glassEasel constructor field, rather than minified class name.
  const viewers = classes.filter(node => node.members.some(member => ts.isConstructorDeclaration(member) &&
    member.getText(ast).includes('this.glassEasel=')) &&
    node.members.some(member => member.name?.getText(ast) === 'iterateChildren'));
  assert.equal(viewers.length, 1);
  const viewer = ['getChildren', 'iterateChildren'].map(method => {
    const node = viewers[0].members.find(member => member.name?.getText(ast) === method);
    assert(node);
    const code = node.getText(ast);
    result.methods.push({ class: viewers[0].name.text, method, start: node.getStart(ast), end: node.end,
      sha256: digest(code) });
    return code;
  }).join('\n');
  const methodsFile = 'captured-methods.js';
  const methods = `({Observer:class{${observer}},Viewer:class{${viewer}}})`;
  await writeFile(path.join(run.results, methodsFile), methods, { flag: 'wx' });
  const { Observer, Viewer } = vm.runInNewContext(methods, {}, { timeout: 1000 });
  result.runtime = { bytes: bytes.length, sha256: digest(bytes), path: captured.runtime.file };
  const baselineEvents = new Map();
  for (const variant of ['original', 'candidate']) for (const n of [100, 1000, 5000]) for (const state of ['unknown', 'count-only', 'expanded']) {
    const counts = { parentEnumerations: 0, returnedChildren: 0, virtualEnumerations: 0,
      siblingComparisons: 0, requestedNodes: 0, childNodeCountUpdated: 0, childNodeInserted: 0 };
    const parent = { childNodes: [] }, viewerInstance = new Viewer();
    let callbacks;
    const originalGetChildren = viewerInstance.getChildren, originalIterateChildren = viewerInstance.iterateChildren;
    Object.assign(viewerInstance, {
      isTextNode: () => false, getInnerComponentName: () => null, isGeneralComponent: () => false,
      shouldSkipVirtual: node => !!node.virtual,
      isShadowRoot: () => false,
      getParent(node) { let parent = node.parentNode; while (parent?.virtual) parent = parent.parentNode; return parent; },
      findLogicalChildren(node, mode) { return node.virtual ? this.getChildren(node, mode) : [node]; },
      *iterateChildren(node, mode) {
        if (node !== parent) counts.virtualEnumerations++;
        yield* originalIterateChildren.call(this, node, mode);
      },
      getChildren(node, mode) {
        const children = originalGetChildren.call(this, node, mode);
        if (node !== parent) return children;
        counts.parentEnumerations++; counts.returnedChildren += children.length;
        return new Proxy(children, { get(target, key, receiver) {
          if (key === 'indexOf') return wanted => {
            for (let i = 0; i < target.length; i++) {
              counts.siblingComparisons++;
              if (target[i] === wanted) return i;
            }
            return -1;
          };
          return Reflect.get(target, key, receiver);
        } });
      },
      observeTree(_root, mode, value) {
        assert.equal(mode, 'shadow-skip-virtual'); callbacks = value;
        return { disconnect() {} };
      },
    });
    const observerInstance = new Observer(), events = [], pending = [];
    const nodeIdMap = new Map([[parent, 1]]);
    Object.assign(observerInstance, { roots: [parent], treeViewer: viewerInstance, nodeIdMap, options: {},
      getMode: () => 'shadow-skip-virtual', isAlreadySent: () => state !== 'unknown',
      isChildNodeAlreadySent: () => state === 'expanded',
      emitCDPMessage(name, value) { assert(name in counts); counts[name]++; events.push({ name, ...value }); },
      _getCDPNode(node, parentId, depth) {
        assert.equal(depth, 0); counts.requestedNodes++;
        const promise = Promise.resolve({ nodeId: nodeIdMap.get(node), parentId });
        pending.push(promise); return promise;
      },
    });
    observerInstance.observeRoots(); assert(callbacks);
    const changed = variant === 'original' ? callbacks.onChildListChanged
      : wrapInspectorChildListChanged(observerInstance, callbacks.onChildListChanged);
    for (let i = 0; i < n; i++) {
      const wrapper = { virtual: true, childNodes: [], parentNode: parent, parentIndex: i };
      const node = { childNodes: [], parentNode: wrapper, parentIndex: 0 };
      nodeIdMap.set(node, i + 10);
      wrapper.childNodes.push(node); parent.childNodes.push(wrapper);
      changed(parent, [node], undefined);
    }
    await Promise.all(pending);
    const triangular = n * (n + 1) / 2, known = state !== 'unknown', expanded = state === 'expanded';
    const optimized = variant === 'candidate' && expanded;
    assert.equal(counts.parentEnumerations, known && !optimized ? n : 0);
    assert.equal(counts.returnedChildren, known && !optimized ? triangular : 0);
    assert.equal(counts.virtualEnumerations, optimized ? n - 1 : known ? triangular : 0);
    assert.equal(counts.siblingComparisons, expanded && !optimized ? triangular : 0);
    assert.equal(counts.requestedNodes, expanded ? n : 0);
    assert.equal(counts.childNodeCountUpdated, state === 'count-only' ? n : 0);
    assert.equal(counts.childNodeInserted, expanded ? n : 0);
    events.forEach((event, i) => {
      if (expanded) assert.deepEqual(JSON.parse(JSON.stringify(event)), { name: 'childNodeInserted',
        parentNodeId: 1, previousNodeId: i ? i + 9 : 0, node: { nodeId: i + 10, parentId: 1 } });
      else assert.deepEqual(JSON.parse(JSON.stringify(event)), { name: 'childNodeCountUpdated', nodeId: 1, childNodeCount: i + 1 });
    });
    const key = `${n}/${state}`;
    if (variant === 'original') baselineEvents.set(key, JSON.stringify(events));
    else assert.equal(JSON.stringify(events), baselineEvents.get(key), 'Exact original/candidate event equality');
    const file = `events-${variant}-${n}-${state}.json`;
    await writeFile(path.join(run.results, file), JSON.stringify(events) + '\n', { flag: 'wx' });
    result.samples.push({ variant, n, state, counts, notifications: n, events: events.length, file });
  }
  for (const file of Object.keys(result.inputs)) {
    const target = path.join(run.results, 'sources', file);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, await readFile(file), { flag: 'wx' });
  }
  result.artifacts = await hashFiles(run.results, [methodsFile, ...result.samples.map(sample => sample.file)]);
  await verifyHashes(root, result.inputs);
  result.state = 'complete'; completeRun(run);
} catch (error) {
  result.state = 'failed'; result.error = error.stack; failRun(run, error); throw error;
} finally {
  await writeFile(path.join(run.results, 'replay.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ directory: run.results, state: result.state, samples: result.samples }));
}
