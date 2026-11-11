import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), source = process.argv[2];
assert(source, 'Pass the completed native-query-heap analysis.json');
const analysis = JSON.parse(await readFile(source)), capture = JSON.parse(await readFile(analysis.source));
assert.equal(analysis.state, 'complete');
const cache = path.dirname(capture.rawPath);
const run = runPaths(root, 'native-query-retainers'); await reserveRun(run);
const result = { state: 'running', source,
  scope: 'Find shortest paths from snapshot roots excluding explicit weak edges. Paths are diagnostic leads, not a dominator or retained-byte proof. String values and non-code edge names are redacted.' };
try {
  result.inputs = await hashFiles(root, ['benchmarks/analyze-native-query-retainers.mjs', source, analysis.source, 'benchmarks/shared/evidence.mjs']);
  const buffers = await Promise.all(['nodes.uint32', 'edges.uint32', 'strings.json', 'meta.json'].map(file => readFile(path.join(cache, file))));
  const nodes = new Uint32Array(buffers[0].buffer, buffers[0].byteOffset, buffers[0].length / 4);
  const edges = new Uint32Array(buffers[1].buffer, buffers[1].byteOffset, buffers[1].length / 4);
  const strings = JSON.parse(buffers[2]), snapshot = JSON.parse(buffers[3]);
  const nw = snapshot.meta.node_fields.length, ew = snapshot.meta.edge_fields.length, count = snapshot.node_count;
  const starts = new Uint32Array(count + 1), parents = new Uint32Array(count), parentEdges = new Uint32Array(count);
  const queue = new Uint32Array(count), weak = snapshot.meta.edge_types[0].indexOf('weak');
  for (let i = 0; i < count; i++) starts[i + 1] = starts[i] + nodes[i * nw + 4] * ew;
  assert.equal(starts.at(-1), edges.length);
  parents.fill(0xffffffff); parents[0] = 0; queue[0] = 0;
  let head = 0, end = 1;
  while (head < end) {
    const from = queue[head++];
    for (let e = starts[from]; e < starts[from + 1]; e += ew) {
      if (edges[e] === weak) continue;
      const target = edges[e + 2] / nw;
      if (parents[target] !== 0xffffffff) continue;
      parents[target] = from; parentEdges[target] = e; queue[end++] = target;
    }
  }
  const node = index => {
    const offset = index * nw, type = snapshot.meta.node_types[0][nodes[offset]];
    return { index, id: nodes[offset + 2], type, bytes: nodes[offset + 3],
      name: type.includes('string') ? '<string value omitted>' : strings[nodes[offset + 1]] };
  };
  const edge = e => {
    const type = snapshot.meta.edge_types[0][edges[e]], raw = strings[edges[e + 1]];
    const name = ['hidden', 'element'].includes(type) ? edges[e + 1]
      : /^[A-Za-z_$][\w$]*$/.test(raw) || /^\d+ \/ DevTools console$/.test(raw)
        || ['(GC roots)', '__proto__', 'map', 'table', 'elements', 'context', 'value', 'properties', 'native_context'].includes(raw)
        ? raw : '<non-code edge omitted>';
    return { type, name };
  };
  const fromName = strings.indexOf('from'), shortName = strings.indexOf('fromShortName');
  const property = snapshot.meta.edge_types[0].indexOf('property'), candidates = [];
  for (let index = 0; index < count; index++) {
    if (snapshot.meta.node_types[0][nodes[index * nw]] !== 'object') continue;
    let from = false, short = false;
    for (let e = starts[index]; e < starts[index + 1]; e += ew) if (edges[e] === property) {
      if (edges[e + 1] === fromName) from = true;
      if (edges[e + 1] === shortName) short = true;
    }
    if (from && short) candidates.push(index);
  }
  result.reachableNodes = end; result.dispatchMetadataObjects = candidates.length;
  const describePath = index => {
    const path = [], visited = new Set(); let cursor = index;
    if (parents[cursor] === 0xffffffff) return { target: node(index), reachable: false };
    while (cursor !== 0) {
      assert(!visited.has(cursor)); visited.add(cursor);
      path.push({ node: node(cursor), via: edge(parentEdges[cursor]) }); cursor = parents[cursor];
    }
    path.push({ node: node(0) });
    return { target: node(index), reachable: true, path: path.reverse() };
  };
  result.paths = [...new Set([...candidates.slice(0, 3), ...candidates.slice(-3)])].map(describePath);
  const containers = [];
  let astNodes = 0;
  const astFields = new Set(['type', 'start', 'end'].map(name => strings.indexOf(name)));
  for (let index = 0; index < count; index++) {
    const type = snapshot.meta.node_types[0][nodes[index * nw]], bytes = nodes[index * nw + 3];
    if (type === 'array' && bytes > 100000) containers.push(index);
    if (type !== 'object') continue;
    let found = 0;
    for (let e = starts[index]; e < starts[index + 1]; e += ew)
      if (edges[e] === property && astFields.has(edges[e + 1])) found++;
    if (found === 3) astNodes++;
  }
  result.astLikeObjects = astNodes;
  result.largeContainers = containers.sort((a, b) => nodes[b * nw + 3] - nodes[a * nw + 3]).slice(0, 12).map(describePath);
  assert(candidates.length > 0);
  await writeFile(path.join(cache, 'parents.uint32'), new Uint8Array(parents.buffer));
  await writeFile(path.join(cache, 'parent-edges.uint32'), new Uint8Array(parentEdges.buffer));
  await verifyHashes(root, result.inputs);
  result.state = 'complete';
} catch (error) { result.state = 'failed'; result.error = error.stack; }
await writeFile(path.join(run.results, 'analysis.json'), JSON.stringify(result, null, 2) + '\n');
if (result.state === 'complete') completeRun(run); else failRun(run, new Error(result.error));
console.log(JSON.stringify({ directory: run.results, state: result.state, reachableNodes: result.reachableNodes,
  dispatchMetadataObjects: result.dispatchMetadataObjects, astLikeObjects: result.astLikeObjects,
  largeContainers: result.largeContainers, error: result.error }));
if (result.state !== 'complete') process.exitCode = 1;
