// Experimental density-selected batch list; not the public Solid Mini runtime.
//
// The batch entry is the declared write path: callers name the rows and fields that
// changed, and the list picks a strategy from that metadata -- before it projects rows
// or builds child paths. A dense batch therefore never pays the per-row patch-building
// cost that `createList()` pays for every changed row (see docs/performance-frontier.md
// item 3): it sends one whole-table payload instead of a path per changed field.
// Validating the named fields still reads exactly those fields; the decision itself
// reads no row data.
import { onSettled, runWithOwner } from '@solidjs/signals';

const unsafeNames = new Set(['__proto__', 'prototype', 'constructor']);
const isName = name => typeof name === 'string' && /^[A-Za-z_$][\w$]*$/.test(name) && !unsafeNames.has(name);
const isKey = value => typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value));
const encode = value => JSON.stringify(value);
export const DEFAULT_NAME = 'listData';

// No Node Buffer dependency: this prototype can also be bundled for AppService.
export function utf8Bytes(text) {
  let bytes = 0;
  for (const char of text) {
    const point = char.codePointAt(0);
    bytes += point <= 0x7f ? 1 : point <= 0x7ff ? 2 : point <= 0xffff ? 3 : 4;
  }
  return bytes;
}

function plain(value) {
  if (!value || typeof value !== 'object') return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function primitive(value, field) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  throw new TypeError(`List field ${field} must be a JSON scalar`);
}

/** Opt-in model only. Coefficients require independent calibration by the caller. */
export function selectByEstimate(info) {
  return info.sparseMs <= info.wholeMs ? 'sparse' : 'whole';
}

export function createBatchList(host, declaration, options = {}) {
  if (!host || typeof host.setData !== 'function') throw new TypeError('Batch list needs a host with setData');
  const { rows, key = 'id', fields, name = DEFAULT_NAME } = declaration ?? {};
  if (!Array.isArray(rows)) throw new TypeError('Batch list rows must be an array');
  if (!isName(name)) throw new TypeError('Invalid list binding name');
  if (!isName(key)) throw new TypeError('Invalid list key');
  if (!Array.isArray(fields) || !fields.length) throw new TypeError('Batch list needs declared fields');
  if (Array.from(fields).some(field => !isName(field))) throw new TypeError('Invalid list field');
  const declared = [...new Set([key, ...fields])];
  const costs = options.costs ? { ...options.costs } : undefined;
  if (costs && ['rowMs', 'byteMs'].some(key => !Number.isFinite(costs[key]) || costs[key] < 0)) {
    throw new TypeError('Batch costs must be finite nonnegative rowMs and byteMs');
  }
  const decide = options.decide ?? (costs ? selectByEstimate : () => 'sparse');
  const report = options.report ?? (error => { throw error; });
  if (typeof decide !== 'function' || typeof report !== 'function') throw new TypeError('Invalid batch callbacks');
  const fieldIndex = new Map(declared.map((field, i) => [field, i]));
  const objectOverhead = 2 + declared.reduce((sum, field) => sum + utf8Bytes(encode(field)) + 1, 0) + declared.length - 1;
  const pathOverhead = utf8Bytes(encode(name)) + 3;

  let active = true;
  let busy;
  let scheduled = false;
  let version = 0;
  let acknowledgedVersion = 0;
  let records = [];
  let index = new Map();
  const pending = new Set();
  const acknowledged = new Map();
  const stats = { drains: 0, decisions: [], strategies: { sparse: 0, whole: 0 }, sparseFieldReads: 0,
    tableFieldReads: 0, sparseRowsVisited: 0, inputFieldWrites: 0,
    calls: 0, bytes: 0, inFlightPeak: 0, failedSubmissions: 0, repairs: 0 };
  let wholeBytes = 0;

  const view = values => Object.fromEntries(declared.map((field, i) => [field, values[i]]));
  function order(values) {
    const seen = new Set();
    if (!Array.isArray(values)) throw new TypeError('Batch list rows must be an array');
    return Array.from(values, (row, position) => {
      if (!plain(row)) throw new TypeError('List rows must be plain objects');
      const id = row[key];
      if (!isKey(id)) throw new TypeError(`List key ${key} must be a string or finite number`);
      if (seen.has(id)) throw new TypeError(`Duplicate list key: ${String(id)}`);
      seen.add(id);
      const values = declared.map(field => primitive(row[field], field));
      const encoded = values.map(encode);
      return { key: id, position, values, encoded, bytes: objectOverhead + encoded.reduce((sum, value) => sum + utf8Bytes(value), 0) };
    });
  }
  // Cache exact whole-payload bytes at installation/structure changes and adjust
  // only the changed row sizes on writes; wide/Unicode values cannot leave it stale.
  function measure() { wholeBytes = pathOverhead + 2 + Math.max(0, records.length - 1) + records.reduce((sum, record) => sum + record.bytes, 0); }
  records = order(rows);
  index = new Map(records.map(record => [record.key, record]));
  // Encoded arrays are replaced, never mutated in place, so an acknowledgement can
  // hold the array it sent without copying it per row.
  for (const record of records) acknowledged.set(record.key, record.encoded);
  measure();

  function schedule() {
    if (!active || scheduled) return;
    scheduled = true;
    runWithOwner(null, () => onSettled(() => { scheduled = false; drain(); }));
  }
  function estimateFor(touched) {
    // No second field projection: a child path is estimated as one row's share of the
    // payload plus its key length. `wholeBytes` is exact and updated per write; the
    // sparse estimate is deliberately approximate, which is why costs stay injectable.
    const sparseBytes = 2 + touched * (wholeBytes / Math.max(1, records.length)
      + declared.reduce((sum, field) => sum + utf8Bytes(encode(`${name}[${records.length}].${field}`)) + 2, 0));
    const sparseMs = costs ? touched * costs.rowMs + sparseBytes * costs.byteMs : null;
    const wholeMs = costs ? wholeBytes * costs.byteMs : null;
    return { rows: records.length, touched, fields: declared.length, sparseBytes, wholeBytes,
      sparseMs, wholeMs };
  }
  function drain() {
    if (!active || busy || scheduled) return;
    // A failed native submission invalidates every path acknowledgement, so the next
    // drain repairs with a whole-table payload instead of trusting child paths.
    const repair = acknowledgedVersion === -1;
    const structure = !repair && version !== acknowledgedVersion;
    if (!repair && !structure && !pending.size) return;
    let strategy;
    let patch;
    let sent;
    if (repair || structure) {
      // Indices change with the structure, so old child paths are not addressable;
      // this fallback is not a density decision and does not consult the costs.
      strategy = 'whole';
      if (repair) stats.repairs++;
    } else {
      const info = estimateFor(pending.size);
      stats.decisions.push(info);
      if (stats.decisions.length > 32) stats.decisions.shift();
      strategy = decide(Object.freeze(info));
      if (strategy !== 'sparse' && strategy !== 'whole') throw new TypeError(`Unknown batch strategy: ${String(strategy)}`);
    }
    if (strategy === 'sparse') {
      patch = Object.create(null);
      sent = [];
      for (const id of pending) {
        const record = index.get(id);
        if (!record) continue;
        stats.sparseRowsVisited++;
        const before = acknowledged.get(record.key);
        // One declared-field read per changed row: this is the per-row work the
        // dense strategy avoids.
        stats.sparseFieldReads += declared.length;
        let changed = false;
        for (let f = 0; f < declared.length; f++) {
          const encoded = record.encoded[f];
          if (encoded === before?.[f]) continue;
          patch[`${name}[${record.position}].${declared[f]}`] = record.values[f];
          changed = true;
        }
        if (changed) sent.push(record);
      }
      if (!sent.length) { pending.clear(); return; }
    } else {
      patch = { [name]: records.map(record => view(record.values)) };
      stats.tableFieldReads += records.length * declared.length;
      sent = records;
    }
    const sentVersion = version;
    const values = new Map(sent.map(record => [record.key, record.encoded]));
    const request = busy = {};
    let completed = false;
    stats.drains++;
    stats.calls++;
    stats.inFlightPeak = Math.max(stats.inFlightPeak, 1);
    stats.strategies[strategy]++;
    stats.bytes += utf8Bytes(JSON.stringify(patch));
    pending.clear();
    try {
      host.setData(patch, () => {
        if (!active || completed) return;
        completed = true;
        if (strategy === 'whole') {
          acknowledged.clear();
          for (const [id, encoded] of values) acknowledged.set(id, encoded);
          acknowledgedVersion = sentVersion;
        } else {
          for (const [id, encoded] of values) acknowledged.set(id, encoded);
        }
        if (busy === request) busy = undefined;
        drain();
      });
    } catch (error) {
      if (!completed) {
        completed = true;
        if (busy === request) busy = undefined;
        // The native call may have applied part of the payload before throwing, so
        // the next submission repairs wholesale instead of trusting child paths.
        for (const record of sent) pending.add(record.key);
        acknowledgedVersion = -1;
        stats.failedSubmissions++;
      }
      report(error);
    }
  }
  function write(entries) {
    if (!active) return;
    if (!Array.isArray(entries)) throw new TypeError('Batch entries must be an array');
    // Entries see the batch's own earlier writes, mirroring the public update()
    // contract, but nothing reaches the list until every entry has been validated.
    const draft = new Map();
    for (const entry of entries) {
      if (!plain(entry) || !isKey(entry.key)) throw new TypeError('Batch entry needs a key');
      const record = index.get(entry.key);
      if (!record) throw new TypeError(`Unknown list key: ${String(entry.key)}`);
      const current = draft.get(record.key) ?? record;
      const delta = typeof entry.patch === 'function' ? entry.patch(view(current.values)) : entry.patch;
      if (!plain(delta)) throw new TypeError('Batch patch must be an object');
      const next = { values: current.values.slice(), encoded: current.encoded.slice(), bytes: current.bytes };
      for (const field of Object.keys(delta)) {
        if (!fieldIndex.has(field)) throw new TypeError(`Batch patch cannot write ${field}`);
        if (field === key && delta[field] !== record.key) throw new TypeError('Batch patch cannot change its key');
        const i = fieldIndex.get(field);
        const value = primitive(delta[field], field);
        const encoded = encode(value);
        next.bytes += utf8Bytes(encoded) - utf8Bytes(next.encoded[i]);
        next.values[i] = value;
        next.encoded[i] = encoded;
        stats.inputFieldWrites++;
      }
      draft.set(record.key, next);
    }
    for (const [id, next] of draft) {
      const record = index.get(id);
      wholeBytes += next.bytes - record.bytes;
      record.bytes = next.bytes;
      record.values = next.values;
      record.encoded = next.encoded;
      pending.add(id);
    }
    if (draft.size) schedule();
  }
  function structure(values) {
    if (!active) return;
    const next = order(values);
    records = next;
    index = new Map(records.map(record => [record.key, record]));
    version++;
    pending.clear();
    measure();
    schedule();
  }
  return {
    /** Value changes only; the list picks sparse paths or one whole-table payload. */
    batch(entries) { write(entries); },
    update(id, patch) { write([{ key: id, patch }]); },
    /** Structure changes always resend the whole table: row indices move. */
    replace(values) { structure(values); },
    append(...values) { if (active && values.length) structure([...records.map(record => view(record.values)), ...values]); },
    remove(id) {
      if (!active || !index.has(id)) return false;
      structure(records.filter(record => record.key !== id).map(record => view(record.values)));
      return true;
    },
    rows() {
      if (!active) throw new TypeError('Batch list is disposed');
      return records.map(record => view(record.values));
    },
    /** Declared order of keys, without projecting row objects. */
    keys() {
      if (!active) throw new TypeError('Batch list is disposed');
      return records.map(record => record.key);
    },
    stats() { return { ...stats, strategies: { ...stats.strategies }, decisions: stats.decisions.map(info => ({ ...info })) }; },
    dispose() {
      if (!active) return;
      active = false;
      pending.clear();
      acknowledged.clear();
      busy = undefined;
      records = [];
      index = new Map();
    },
  };
}
