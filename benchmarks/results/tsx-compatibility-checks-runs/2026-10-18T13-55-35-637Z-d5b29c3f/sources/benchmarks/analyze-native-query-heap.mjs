import assert from 'node:assert/strict';
import { createReadStream } from 'node:fs';
import { readFile, writeFile, open } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { StringDecoder } from 'node:string_decoder';
import path from 'node:path';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), source = process.argv[2];
assert(source, 'Pass the native-query-heap capture.json');
const capture = JSON.parse(await readFile(source)); assert.equal(capture.state, 'complete');
const run = runPaths(root, 'native-query-heap-analysis'); await reserveRun(run);
const result = { state: 'running', source,
  scope: 'Stream the private heap without materializing its JSON numeric arrays. Emit only code field names, graph IDs, counts and types. No heap strings or captured request/configuration values are copied into repository evidence.' };
try {
  result.inputs = await hashFiles(root, ['benchmarks/analyze-native-query-heap.mjs', source, 'benchmarks/shared/evidence.mjs']);
  const handle = await open(capture.rawPath), prefix = Buffer.alloc(4096);
  await handle.read(prefix); await handle.close();
  const header = prefix.toString().split('"nodes":')[0].trim().replace(/,$/, '') + '}';
  const snapshot = JSON.parse(header).snapshot, meta = snapshot.meta;
  const nodes = new Uint32Array(snapshot.node_count * meta.node_fields.length);
  const edges = new Uint32Array(snapshot.edge_count * meta.edge_fields.length);
  const strings = [], digest = createHash('sha256');
  let mode = 'header', tail = '', array = nodes, count = 0, number = 0, digits = false;
  const decoder = new StringDecoder('utf8');
  let stringOpen = false, stringEscaped = false, stringPartial = '';
  for await (const chunk of createReadStream(capture.rawPath, { highWaterMark: 4 * 1024 * 1024 })) {
    digest.update(chunk);
    let text = decoder.write(chunk), offset = 0;
    if (mode === 'header' || mode === 'find-edges' || mode === 'find-strings') {
      text = tail + text;
      const token = mode === 'header' ? '"nodes":[' : mode === 'find-edges' ? '"edges":[' : '"strings":[';
      const start = text.indexOf(token);
      if (start < 0) { tail = text.slice(-100); continue; }
      offset = start + token.length; tail = '';
      mode = mode === 'find-strings' ? 'strings' : 'numbers';
    }
    while (mode === 'numbers' && offset < text.length) {
      const c = text.charCodeAt(offset++);
      if (c >= 48 && c <= 57) { number = number * 10 + c - 48; digits = true; continue; }
      if (digits) { assert(count < array.length); array[count++] = number; number = 0; digits = false; }
      if (c !== 93) continue;
      assert.equal(count, array.length);
      if (array === nodes) {
        array = edges; count = 0; mode = 'find-edges';
        const start = text.indexOf('"edges":[', offset);
        if (start < 0) { tail = text.slice(-100); break; }
        offset = start + '"edges":['.length; mode = 'numbers';
      } else {
        mode = 'find-strings';
        const start = text.indexOf('"strings":[', offset);
        if (start < 0) { tail = text.slice(-100); break; }
        offset = start + '"strings":['.length; mode = 'strings';
      }
    }
    if (mode === 'strings') {
      let start = stringOpen ? offset : -1;
      for (let i = offset; i < text.length; i++) {
        const c = text[i];
        if (!stringOpen) {
          if (c === '"') { stringOpen = true; start = i; }
          else if (c === ']') { mode = 'done'; break; }
          else assert(/[\s,]/.test(c), 'Unexpected string-table separator');
        } else if (stringEscaped) stringEscaped = false;
        else if (c === '\\') stringEscaped = true;
        else if (c === '"') {
          strings.push(JSON.parse(stringPartial + text.slice(start, i + 1)));
          stringOpen = false; stringPartial = ''; start = -1;
        }
      }
      if (stringOpen) stringPartial += text.slice(start);
    }
  }
  assert.equal(digest.digest('hex'), capture.sha256);
  assert.equal(decoder.end(), ''); assert.equal(mode, 'done'); assert(!stringOpen); assert(strings.length > 1000);
  const nw = meta.node_fields.length, ew = meta.edge_fields.length;
  const ni = Object.fromEntries(meta.node_fields.map((name, index) => [name, index]));
  const ei = Object.fromEntries(meta.edge_fields.map((name, index) => [name, index]));
  const starts = new Uint32Array(snapshot.node_count + 1);
  for (let i = 0; i < snapshot.node_count; i++) starts[i + 1] = starts[i] + nodes[i * nw + ni.edge_count] * ew;
  assert.equal(starts.at(-1), edges.length);
  const node = offset => ({ offset, id: nodes[offset + ni.id], type: meta.node_types[0][nodes[offset + ni.type]],
    name: strings[nodes[offset + ni.name]], bytes: nodes[offset + ni.self_size], edgeCount: nodes[offset + ni.edge_count] });
  const outgoing = offset => {
    const values = [], index = offset / nw;
    for (let e = starts[index]; e < starts[index + 1]; e += ew) {
      const type = meta.edge_types[0][edges[e + ei.type]], key = edges[e + ei.name_or_index];
      values.push({ type, name: type === 'element' || type === 'hidden' ? key : strings[key], to: edges[e + ei.to_node] });
    }
    return values;
  };
  const fields = new Set(['_envCmdListeners', '_cmdListeners', '_callbackManager', '_clientWaiters', '_pendingEvents',
    '_callerProxy', '_handlerProxy', 'remoteIdToObjectMap', 'nodeIdMap', 'idNodeMap', '_eventMap', '_callbackMap',
    '_callbacks', '_proxyObjectMap', '_proxyObjMap', '_proxyEventMap', '_callbackInfoMap']);
  const fieldIndexes = new Set(strings.flatMap((s, i) => fields.has(s) ? [i] : []));
  const references = [];
  for (let owner = 0; owner < snapshot.node_count; owner++) {
    for (let e = starts[owner]; e < starts[owner + 1]; e += ew) {
      if (meta.edge_types[0][edges[e + ei.type]] !== 'property' || !fieldIndexes.has(edges[e + ei.name_or_index])) continue;
      const field = strings[edges[e + ei.name_or_index]], target = edges[e + ei.to_node];
      const data = outgoing(target), table = data.find(e => e.type === 'internal' && e.name === 'table');
      const types = {}, classes = {};
      if (table) for (const entry of outgoing(table.to)) {
        const n = node(entry.to); types[n.type] = (types[n.type] ?? 0) + 1;
        if (['array', 'closure', 'object'].includes(n.type)) classes[n.name] = (classes[n.name] ?? 0) + 1;
      }
      // Class and field names come from code; payload strings are excluded.
      references.push({ field, owner: node(owner * nw), target: node(target),
        table: table ? node(table.to) : null, tableTypes: types, tableClasses: classes });
    }
  }
  result.snapshot = { sha256: capture.sha256, bytes: capture.bytes, nodes: snapshot.node_count,
    edges: snapshot.edge_count, strings: strings.length, nodeFields: meta.node_fields, edgeFields: meta.edge_fields };
  result.references = references;
  // Private numeric caches support focused graph follow-ups without reparsing 896 MB.
  const cache = path.dirname(capture.rawPath);
  await writeFile(path.join(cache, 'nodes.uint32'), new Uint8Array(nodes.buffer));
  await writeFile(path.join(cache, 'edges.uint32'), new Uint8Array(edges.buffer));
  await writeFile(path.join(cache, 'strings.json'), JSON.stringify(strings));
  await writeFile(path.join(cache, 'meta.json'), JSON.stringify(snapshot));
  await verifyHashes(root, result.inputs);
  result.state = 'complete';
} catch (error) { result.state = 'failed'; result.error = error.stack; }
await writeFile(path.join(run.results, 'analysis.json'), JSON.stringify(result, null, 2) + '\n');
if (result.state === 'complete') completeRun(run); else failRun(run, new Error(result.error));
console.log(JSON.stringify({ directory: run.results, state: result.state, snapshot: result.snapshot,
  references: result.references?.filter(entry => entry.table?.edgeCount > 1000), error: result.error }));
if (result.state !== 'complete') process.exitCode = 1;
