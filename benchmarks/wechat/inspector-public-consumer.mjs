import { createList, createSignal, definePage, onCleanup, onReady, useInstance } from '../../src/index.ts';

// Native commits are observed here; business writes only use the public bindings.
export function registerInspectorPublicConsumer({ timings = false } = {}) {
  definePage(() => {
    const host = useInstance(), jobs = [];
    const perf = timings ? wx.getPerformance?.() : null;
    const now = () => perf?.now ? perf.now() : Date.now();
    const initial = { label: 'initial', tone: 'warm', color: '#123456', width: 80, visible: true };
    const signals = Object.fromEntries(Object.entries(initial).map(([key, value]) => [key, createSignal(value)]));
    const rows = createList([], { key: 'id', fields: ['text', 'height', 'color'] });
    const descriptor = Object.getOwnPropertyDescriptor(host, 'setData'), original = host.setData;
    let active = null;
    const observed = function (patch, callback) {
      const job = active, write = { patch: JSON.parse(JSON.stringify(patch)), complete: false };
      if (job) job.writes.push(write);
      return original.call(this, patch, () => {
        if (timings && job) job.callbackAt = now();
        write.complete = true;
        callback?.();
      });
    };
    host.setData = observed;
    onReady(() => { host.__renderReady = true; });
    onCleanup(() => {
      if (host.setData === observed) {
        if (descriptor) Object.defineProperty(host, 'setData', descriptor);
        else delete host.setData;
      }
    });
    return {
      data: Object.fromEntries(Object.entries(signals).map(([key, pair]) => [key, pair[0]])),
      lists: { rows },
      methods: {
        consumerApply(wireJSON) {
          if (typeof wireJSON !== 'string') throw Error('Public consumer requires JSON string transport');
          const patch = JSON.parse(wireJSON);
          if (active && status(active).state !== 'complete') throw Error('Previous public commit is pending');
          const job = { id: jobs.length, writes: [], expected: { ...Object.fromEntries(
            Object.entries(signals).map(([key, pair]) => [key, pair[0]()])), rows: JSON.parse(JSON.stringify(rows.rows())) } };
          jobs.push(job); active = job;
          if (timings) job.started = now();
          for (const [key, value] of Object.entries(patch)) {
            if (Object.hasOwn(signals, key)) { signals[key][1](value); job.expected[key] = value; }
            else if (key === 'rows') { rows.replace(value); job.expected.rows = JSON.parse(JSON.stringify(value)); }
            else {
              const match = /^rows\[(\d+)\]\.(text|height|color)$/.exec(key);
              if (!match || !job.expected.rows[Number(match[1])]) throw Error('Unsupported consumer patch: ' + key);
              const row = job.expected.rows[Number(match[1])];
              rows.update(row.id, { [match[2]]: value }); row[match[2]] = value;
            }
          }
          if (timings) job.synchronousMs = now() - job.started;
          return job.id;
        },
        consumerStatus(id) { return status(jobs[id]); },
      },
    };
    function status(job) {
      if (!job) return null;
      const modelMatches = Object.entries(job.expected).every(([key, value]) => JSON.stringify(host.data[key]) === JSON.stringify(value));
      return { id: job.id, state: job.writes.length && job.writes.every(w => w.complete) && modelMatches ? 'complete' : 'pending',
        runtime: 'public-data-and-createList', writes: job.writes, expected: job.expected,
        data: Object.fromEntries(Object.keys(job.expected).map(key => [key, host.data[key]])),
        ...(timings ? { timing: { clock: perf?.now ? 'wx.getPerformance().now' : 'Date.now',
          synchronousMs: job.synchronousMs, callbackMs: job.callbackAt === undefined ? null : job.callbackAt - job.started } } : {}) };
    }
  }, { onError(error) { throw error; } });
}
