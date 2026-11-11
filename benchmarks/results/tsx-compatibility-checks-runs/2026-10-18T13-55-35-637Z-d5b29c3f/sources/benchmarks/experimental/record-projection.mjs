// Experimental fixed-shape projection, not the public Solid Mini runtime.
// Paths/schema come from a declaration (as a future compiler could provide).
import { createEffect, createRoot, onSettled, runWithOwner } from '@solidjs/signals';

function primitive(value) {
  if (value == null) return null;
  if (typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  throw new TypeError('Experimental projection accepts only primitive JSON fields');
}

export function createRecordProjection(host, lists, scalars, schema, report = error => { throw error; }) {
  let active = true; let scheduled = false; let busy;
  let pending = new Map();
  const acknowledged = new Map();
  const stats = { recordComputes: 0, leafReads: 0, scalarComputes: 0, initialRecords: 0 };
  function drain() {
    if (!active || scheduled || busy || !pending.size) return;
    const frame = pending; pending = new Map();
    const sent = new Map(); const patch = {};
    for (const [path, value] of frame) {
      if (acknowledged.get(path) !== value) { sent.set(path, value); patch[path] = value; }
    }
    if (!sent.size) return;
    const request = busy = {}; let completed = false;
    try {
      host.setData(patch, () => {
        if (!active || completed) return;
        completed = true;
        for (const [path, value] of sent) acknowledged.set(path, value);
        if (busy === request) busy = undefined;
        drain();
      });
    } catch (error) {
      if (!completed) {
        completed = true;
        if (busy === request) busy = undefined;
        for (const [path, value] of sent) if (!pending.has(path)) pending.set(path, value);
      }
      report(error);
    }
  }
  function submit(path, value) {
    if (!active) return;
    // Retain reversions too: an in-flight value may differ from old ack.
    pending.set(path, value);
    if (scheduled) return;
    scheduled = true;
    runWithOwner(null, () => onSettled(() => { scheduled = false; drain(); }));
  }
  let disposeRoot;
  try {
    runWithOwner(null, () => createRoot(dispose => {
      disposeRoot = dispose;
      for (const [name, rows] of Object.entries(lists)) {
        if (!/^[A-Za-z_$][\w$]*$/.test(name) || ['__proto__', 'prototype', 'constructor'].includes(name)) throw new TypeError('Invalid list binding');
        for (let i = 0; i < rows.length; i++) {
          const row = rows[i]; let previous;
          const paths = schema.map(field => {
            if (!/^[A-Za-z_$][\w$]*$/.test(field) || ['__proto__', 'prototype', 'constructor'].includes(field)) throw new TypeError('Invalid field');
            return `${name}[${i}].${field}`;
          });
          stats.initialRecords++;
          createEffect(() => {
            stats.recordComputes++; stats.leafReads += schema.length;
            return schema.map(field => primitive(row[field]));
          }, {
            effect(values) {
              // Caller mounted this exact initial view and waited for its
              // native callback before creating the projection.
              if (!previous) {
                for (let j = 0; j < paths.length; j++) acknowledged.set(paths[j], values[j]);
              } else {
                for (let j = 0; j < paths.length; j++) if (previous[j] !== values[j]) submit(paths[j], values[j]);
              }
              previous = values;
            }, error: report,
          });
        }
      }
      for (const [path, read] of Object.entries(scalars)) {
        if (!/^[A-Za-z_$][\w$]*$/.test(path) || ['__proto__', 'prototype', 'constructor'].includes(path)) throw new TypeError('Invalid scalar binding');
        let initialized = false;
        createEffect(() => { stats.scalarComputes++; return primitive(read()); }, {
          effect(value) {
            if (!initialized) { initialized = true; acknowledged.set(path, value); }
            else submit(path, value);
          }, error: report,
        });
      }
    }));
  } catch (error) { active = false; disposeRoot?.(); throw error; }
  return {
    stats() { return { ...stats }; },
    dispose() { if (!active) return; active = false; pending.clear(); acknowledged.clear(); disposeRoot(); },
  };
}
