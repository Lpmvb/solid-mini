import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { runPaths, reserveRun, hashFiles, verifyHashes, completeRun, failRun } from './shared/evidence.mjs';

const root = process.cwd(), source = process.argv[2];
const prior = JSON.parse(await readFile(source)); assert.equal(prior.state, 'complete');
const analysis = JSON.parse(await readFile(prior.source)); assert.equal(analysis.state, 'complete');
const capture = JSON.parse(await readFile(analysis.source)); assert.equal(capture.state, 'complete');
const run = runPaths(root, 'appservice-heap-shapes'); await reserveRun(run);
const result = { state: 'running', source,
  scope: 'Read the completed snapshot caches. Group plain objects by allowlisted code fields and inspect representative root paths, excluding explicit weak edges. Counts and self bytes are not dominator retained bytes. Values and arbitrary field/class names stay private.' };
try {
  result.inputs = await hashFiles(root, ['benchmarks/analyze-appservice-heap-shapes.mjs', source, prior.source, analysis.source]);
  const files = ['nodes.uint32', 'edges.uint32', 'strings.json', 'meta.json', 'parents.uint32', 'parent-edges.uint32'];
  const buffers = await Promise.all(files.map(f => readFile(path.join(path.dirname(capture.rawPath), f))));
  result.cacheHashes = Object.fromEntries(files.map((f, i) => [f, createHash('sha256').update(buffers[i]).digest('hex')]));
  const uint = b => new Uint32Array(b.buffer, b.byteOffset, b.length / 4);
  const nodes = uint(buffers[0]), edges = uint(buffers[1]), strings = JSON.parse(buffers[2]), snapshot = JSON.parse(buffers[3]);
  const parents = uint(buffers[4]), parentEdges = uint(buffers[5]);
  const nw = snapshot.meta.node_fields.length, ew = snapshot.meta.edge_fields.length, count = snapshot.node_count;
  assert.equal(nw, 6); assert.equal(ew, 3); assert.equal(nodes.length, count * nw);
  assert.equal(edges.length, snapshot.edge_count * ew); assert.equal(parents.length, count);
  const types = snapshot.meta.node_types[0], edgeTypes = snapshot.meta.edge_types[0];
  const fields = new Set(['id', 'city', 'amount', 'selected', 'dataset', 'width', 'height', 'left', 'top', 'right', 'bottom',
    'value', 'type', 'name', 'startTime', 'endTime', 'platform', 'status', 'data', 'model', 'view', 'rows', 'rendered', 'measured',
    'high', 'low', 'summary', 'stats', 'pending', 'boundRows', 'componentRows', 'componentInstances', 'listData', 'listDataAmount',
    'properties', 'property', 'descriptor', 'enumerable', 'configurable', 'writable', 'get', 'set', 'key', 'object', 'result',
    'argument', 'arguments', 'args', 'callback', 'command', 'params', 'method', 'json', 'length', 'index', 'success', 'fail',
    '__proto__', 'table', 'elements', 'map', 'context', 'previous', 'native_context', '__inspectee__', '_inspectee',
    'adapters', 'Runtime', '_contextManager', 'remoteIdToObjectMap', 'remoteIdToContextMap', 'objectToRemoteIdMap',
    '__benchmarkLongCalls', 'windowSnapshot', 'windowMeasure', 'getApp', 'getCurrentPages']);
  const keyName = k => fields.has(strings[k]) ? strings[k] : '<other-field>';
  const node = i => ({ index: i, id: nodes[i * nw + 2], type: types[nodes[i * nw]], bytes: nodes[i * nw + 3] });
  const describe = index => {
    const chain = [], seen = new Set(); let cursor = index;
    if (parents[cursor] === 0xffffffff) return { target: node(index), reachable: false };
    while (cursor !== 0) {
      assert(!seen.has(cursor)); seen.add(cursor);
      const e = parentEdges[cursor], type = edgeTypes[edges[e]];
      chain.push({ node: node(cursor), via: { type, name: ['element', 'hidden'].includes(type) ? edges[e + 1] : keyName(edges[e + 1]) } });
      cursor = parents[cursor];
    }
    chain.push({ node: node(0) }); return { target: node(index), reachable: true, path: chain.reverse() };
  };
  const totals = new Map(), shapes = new Map(); let edgeStart = 0;
  for (let i = 0; i < count; i++) {
    const type = types[nodes[i * nw]], bytes = nodes[i * nw + 3], end = edgeStart + nodes[i * nw + 4] * ew;
    let total = totals.get(type); if (!total) totals.set(type, total = { type, count: 0, bytes: 0 });
    total.count++; total.bytes += bytes;
    if (type === 'object' && strings[nodes[i * nw + 1]] === 'Object') {
      const keys = [];
      for (let e = edgeStart; e < end; e += ew) if (edgeTypes[edges[e]] === 'property') keys.push(keyName(edges[e + 1]));
      const shape = keys.sort().join(','); let group = shapes.get(shape);
      if (!group) shapes.set(shape, group = { fields: keys, count: 0, bytes: 0, first: i, last: i });
      group.count++; group.bytes += bytes; group.last = i;
    }
    edgeStart = end;
  }
  assert.equal(edgeStart, edges.length);
  result.snapshot = analysis.snapshot;
  result.totals = [...totals.values()].sort((a, b) => b.bytes - a.bytes);
  result.shapes = [...shapes.values()].sort((a, b) => b.bytes - a.bytes).slice(0, 15).map(g => ({
    ...g, first: describe(g.first), last: describe(g.last),
  }));
  await verifyHashes(root, result.inputs); result.state = 'complete';
} catch (error) { result.state = 'failed'; result.error = error.stack ?? String(error); }
await writeFile(path.join(run.results, 'analysis.json'), JSON.stringify(result, null, 2) + '\n');
if (result.state === 'complete') completeRun(run); else failRun(run, new Error(result.error));
console.log(JSON.stringify({ directory: path.relative(root, run.results), state: result.state,
  totals: result.totals, shapes: result.shapes?.map(({ fields, count, bytes, first }) => ({ fields, count, bytes, path: first.path })), error: result.error }));
if (result.state !== 'complete') process.exitCode = 1;
