// Explicit-write column experiment; bundle before use, never export from src/index.ts.
import { getOwner, onCleanup } from '@solidjs/signals';
import { createBridge } from '../../src/bridge.ts';
import { checkKey, snapshot } from '../../src/json.ts';
import { utf8Bytes } from '../shared/text-bytes.mjs';

const plain = value => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === null || prototype === Object.prototype;
};
const validKey = value => typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value));
export const STRATEGIES = ['sparse', 'columns', 'whole'];
export function selectByEstimate(info) {
  return [['sparse', info.sparseMs], ['columns', info.columnMs], ['whole', info.wholeMs]]
    .sort((a, b) => a[1] - b[1])[0][0];
}

/** Own key/index/column consistency. Metadata and hot fields both accept strict JSON. */
export function createColumnList(host, declaration, options = {}) {
  if (!host || typeof host.setData !== 'function') throw new TypeError('Column list needs a host with setData');
  const { rows, key = 'id', columns, metadata = [], name = 'listData' } = declaration ?? {};
  for (const binding of [name, key]) {
    if (typeof binding !== 'string') throw new TypeError('Invalid list binding name');
    checkKey(binding);
  }
  if (!Array.isArray(columns) || !columns.length) throw new TypeError('Column list needs declared columns');
  if (!Array.isArray(metadata)) throw new TypeError('Column list metadata fields must be an array');
  for (const field of [...columns, ...metadata]) {
    if (typeof field !== 'string') throw new TypeError('Invalid column field');
    checkKey(field);
  }
  const hot = [...new Set(columns)];
  const meta = [...new Set(metadata)].filter(field => field !== key);
  const hotSet = new Set(hot);
  for (const field of hot) {
    if (meta.includes(field) || field === key) throw new TypeError(`Field ${field} cannot be both a column and row metadata`);
  }
  const declared = new Set([key, ...meta, ...hot]);
  const properties = new Map(hot.map(field => [field, name + field[0].toUpperCase() + field.slice(1)]));
  if (new Set(properties.values()).size !== hot.length) throw new TypeError('Column property names must be distinct');
  if (options.strategy !== undefined && !STRATEGIES.includes(options.strategy)) throw new TypeError('Unknown column strategy');
  const costs = options.costs ? { ...options.costs } : undefined;
  if (costs && ['rowMs', 'byteMs', ...(costs.scanMs === undefined ? [] : ['scanMs'])]
    .some(field => !Number.isFinite(costs[field]) || costs[field] < 0)) throw new TypeError('Costs must be finite nonnegative');
  const decide = options.decide ?? (options.strategy ? () => options.strategy : costs ? selectByEstimate : () => 'sparse');
  const report = options.report ?? (error => { throw error; });
  if (typeof decide !== 'function' || typeof report !== 'function') throw new TypeError('Invalid column callbacks');
  const bridge = options.bridge ?? createBridge(host, report);
  const ownsBridge = !options.bridge;
  let active = true;
  let version = 0;
  let acknowledgedVersion = -1;
  let initialized = false;
  let failed = false;
  let keys = [];
  let positions = new Map();
  let metas = [];
  let ackMeta = [];
  const values = new Map(hot.map(field => [field, []]));
  const ackValues = new Map(hot.map(field => [field, []]));
  let dirty = new Map();
  const fingerprints = new WeakMap();
  const metrics = { installs: 0, structures: 0, repairs: 0, calls: 0, bytes: 0,
    decisions: [], strategies: { sparse: 0, columns: 0, whole: 0 }, sparseRowsVisited: 0,
    sparseFieldReads: 0, sparseColumnReads: 0, columnFieldReads: 0, tableFieldReads: 0,
    inputFieldWrites: 0, failedSubmissions: 0 };
  function encoded(value) {
    if (value && typeof value === 'object') {
      if (!fingerprints.has(value)) fingerprints.set(value, JSON.stringify(value));
      return fingerprints.get(value);
    }
    return JSON.stringify(value);
  }
  function equal(left, right) { return left === right || encoded(left) === encoded(right); }
  function row(index) {
    return { ...metas[index], ...Object.fromEntries(hot.map(field => [field, values.get(field)[index]])) };
  }
  function checkRows(input, existing = new Set()) {
    if (!Array.isArray(input)) throw new TypeError('Column list rows must be an array');
    return Array.from(input, value => {
      if (!plain(value)) throw new TypeError('List rows must be plain objects');
      const copy = snapshot(value);
      const id = copy[key];
      if (!validKey(id)) throw new TypeError(`List key ${key} must be a string or finite number`);
      if (existing.has(id)) throw new TypeError(`Duplicate list key: ${String(id)}`);
      existing.add(id);
      for (const field of Object.keys(copy)) if (!declared.has(field)) throw new TypeError(`Column list cannot hold field ${field}`);
      return { id, meta: Object.fromEntries([key, ...meta].map(field => [field, snapshot(copy[field])])),
        hot: new Map(hot.map(field => [field, snapshot(copy[field])])) };
    });
  }
  function adopt(checked) {
    keys = checked.map(entry => entry.id);
    positions = new Map(keys.map((id, index) => [id, index]));
    metas = checked.map(entry => entry.meta);
    for (const field of hot) values.set(field, checked.map(entry => entry.hot.get(field)));
    version++;
    dirty.clear();
    bridge.submit(channel);
  }
  function estimate() {
    const changedColumns = new Set(), changedMetadata = new Set();
    for (const fields of dirty.values()) for (const field of fields) (hotSet.has(field) ? changedColumns : changedMetadata).add(field);
    // Synthetic estimates from write metadata only, never a calibrated density rule.
    const sparseBytes = dirty.size * (changedColumns.size + changedMetadata.size) * (name.length + String(keys.length).length + 16) + 2;
    const columnBytes = changedColumns.size * keys.length * 6 + dirty.size * changedMetadata.size * (name.length + 20) + 2;
    const wholeBytes = keys.length * (hot.length + meta.length + 1) * 16 + 2;
    const scan = costs?.scanMs ?? costs?.rowMs;
    return { rows: keys.length, touched: dirty.size, changedColumns: changedColumns.size, changedMetadata: changedMetadata.size,
      sparseBytes, columnBytes, wholeBytes,
      sparseMs: costs ? dirty.size * costs.rowMs + sparseBytes * costs.byteMs : null,
      columnMs: costs ? changedColumns.size * keys.length * scan + columnBytes * costs.byteMs : null,
      wholeMs: costs ? keys.length * (meta.length + hot.length + 1) * scan + wholeBytes * costs.byteMs : null };
  }
  const channel = {
    prepare() {
      if (!active) return;
      const boot = !initialized, repair = failed, structural = acknowledgedVersion !== version;
      if (!structural && !repair && !dirty.size) return;
      let strategy;
      if (structural || repair) strategy = 'whole';
      else {
        const info = estimate();
        strategy = decide(Object.freeze(info));
        if (!STRATEGIES.includes(strategy)) throw new TypeError('Unknown column strategy');
        metrics.decisions.push(info);
        if (metrics.decisions.length > 32) metrics.decisions.shift();
      }
      const patch = Object.create(null), sentPaths = [], sentColumns = new Map();
      let sentMeta;
      const sentVersion = version;
      if (strategy === 'whole') {
        sentMeta = metas.slice();
        patch[name] = snapshot(sentMeta);
        for (const field of hot) {
          const sent = values.get(field).slice();
          sentColumns.set(field, sent);
          patch[properties.get(field)] = snapshot(sent);
        }
        if (!boot) metrics.tableFieldReads += keys.length * (meta.length + hot.length + 1);
      } else {
        const changed = new Map();
        for (const [id, fields] of dirty) {
          const index = positions.get(id);
          if (index === undefined) continue;
          metrics.sparseRowsVisited++;
          for (const field of fields) {
            const column = hotSet.has(field);
            // A replaced column is read as one whole array; only paths count as
            // sparse slot reads.
            if (column && strategy === 'columns') { changed.set(field, true); continue; }
            if (column) metrics.sparseColumnReads++; else metrics.sparseFieldReads++;
            const current = column ? values.get(field)[index] : metas[index][field];
            const before = column ? ackValues.get(field)[index] : ackMeta[index]?.[field];
            if (equal(current, before)) continue;
            patch[column ? `${properties.get(field)}[${index}]` : `${name}[${index}].${field}`] = snapshot(current);
            sentPaths.push({ index, field, column, value: current });
          }
        }
        for (const field of changed.keys()) {
          const sent = values.get(field).slice();
          metrics.columnFieldReads += keys.length;
          sentColumns.set(field, sent);
          patch[properties.get(field)] = snapshot(sent);
        }
      }
      dirty.clear();
      if (!Object.keys(patch).length) return;
      if (boot) metrics.installs++;
      else {
        metrics.calls++;
        metrics.bytes += utf8Bytes(JSON.stringify(patch));
        if (repair) metrics.repairs++;
        else if (structural) metrics.structures++;
        else metrics.strategies[strategy]++;
      }
      return {
        patch,
        acknowledge() {
          if (!active) return;
          if (sentMeta) ackMeta = sentMeta;
          for (const [field, sent] of sentColumns) ackValues.set(field, sent);
          for (const path of sentPaths) {
            if (path.column) ackValues.get(path.field)[path.index] = path.value;
            else ackMeta[path.index] = { ...ackMeta[path.index], [path.field]: path.value };
          }
          acknowledgedVersion = sentVersion;
          initialized = true;
          failed = false;
        },
        failed() { if (active) { failed = true; metrics.failedSubmissions++; } },
      };
    },
  };
  function write(entries) {
    if (!active) return;
    if (!Array.isArray(entries)) throw new TypeError('Column entries must be an array');
    const drafts = new Map();
    let writes = 0;
    for (const entry of entries) {
      if (!plain(entry) || !validKey(entry.key)) throw new TypeError('Column entry needs a key');
      const index = positions.get(entry.key);
      if (index === undefined) throw new TypeError(`Unknown list key: ${String(entry.key)}`);
      const prior = drafts.get(entry.key);
      const current = { ...row(index), ...(prior ? Object.fromEntries(prior) : {}) };
      const delta = typeof entry.patch === 'function' ? entry.patch(snapshot(current)) : entry.patch;
      if (!plain(delta)) throw new TypeError('Column patch must be an object');
      const copy = snapshot(delta);
      const next = new Map(prior);
      for (const [field, value] of Object.entries(copy)) {
        if (!declared.has(field)) throw new TypeError(`Column patch cannot write ${field}`);
        if (field === key) {
          if (value !== entry.key) throw new TypeError('Column patch cannot change its key');
          continue;
        }
        next.set(field, value);
        writes++;
      }
      drafts.set(entry.key, next);
    }
    metrics.inputFieldWrites += writes;
    for (const [id, fields] of drafts) {
      const index = positions.get(id);
      if (!fields.size) continue;
      const nextDirty = dirty.get(id) ?? new Set();
      let nextMeta = metas[index];
      for (const [field, value] of fields) {
        if (hotSet.has(field)) values.get(field)[index] = value;
        else nextMeta = { ...nextMeta, [field]: value };
        nextDirty.add(field);
      }
      metas[index] = nextMeta;
      dirty.set(id, nextDirty);
    }
    if (dirty.size || failed) bridge.submit(channel);
  }
  function dispose() {
    if (!active) return;
    active = false;
    if (ownsBridge) bridge.stop();
    keys = []; metas = []; ackMeta = [];
    positions.clear(); dirty.clear();
    for (const field of hot) { values.set(field, []); ackValues.set(field, []); }
  }
  if (getOwner()) onCleanup(dispose);
  adopt(checkRows(rows));
  return {
    update(id, patch) { write([{ key: id, patch }]); },
    batch: write,
    replace(input) { if (active) adopt(checkRows(input)); },
    append(...input) {
      if (!active || !input.length) return;
      const checked = checkRows(input, new Set(keys));
      for (const entry of checked) {
        positions.set(entry.id, keys.length); keys.push(entry.id); metas.push(entry.meta);
        for (const field of hot) values.get(field).push(entry.hot.get(field));
      }
      version++; dirty.clear(); bridge.submit(channel);
    },
    remove(id) {
      if (!active || !positions.has(id)) return false;
      const at = positions.get(id);
      keys.splice(at, 1); metas.splice(at, 1);
      for (const field of hot) values.get(field).splice(at, 1);
      positions = new Map(keys.map((key, index) => [key, index]));
      version++; dirty.clear(); bridge.submit(channel);
      return true;
    },
    clear() { if (active && keys.length) adopt([]); },
    move(id, to) {
      if (!active || !positions.has(id)) return false;
      if (!Number.isInteger(to) || to < 0 || to >= keys.length) throw new TypeError('Column move target is out of range');
      const from = positions.get(id);
      if (from === to) return true;
      const move = array => { array.splice(to, 0, array.splice(from, 1)[0]); };
      move(keys); move(metas); for (const field of hot) move(values.get(field));
      positions = new Map(keys.map((key, index) => [key, index]));
      version++; dirty.clear(); bridge.submit(channel);
      return true;
    },
    rows() { if (!active) throw new TypeError('Column list is disposed'); return keys.map((_, index) => snapshot(row(index))); },
    keys() { if (!active) throw new TypeError('Column list is disposed'); return keys.slice(); },
    values(field) {
      if (!active) throw new TypeError('Column list is disposed');
      if (!hotSet.has(field)) throw new TypeError('Unknown column');
      return snapshot(values.get(field));
    },
    stats() { return { ...metrics, strategies: { ...metrics.strategies }, decisions: metrics.decisions.map(info => ({ ...info })) }; },
    dispose,
  };
}
