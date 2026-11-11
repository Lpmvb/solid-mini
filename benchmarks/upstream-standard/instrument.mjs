import { seed } from './protocol.mjs';

const tick = () => new Promise(resolve => wx.nextTick(resolve));
function controller() {
  return getApp().__standard;
}

function wrap(host, kind) {
  const nativeSetData = host.setData;
  host.setData = function(patch, callback) {
    const control = controller(), job = control.active;
    const call = job && { kind, target: host === job.target, start: Date.now() - job.start, patch, end: null };
    control.pending++;
    if (job) { job.calls.push(call); job.pending++; }
    try {
      return nativeSetData.call(this, patch, function(...args) {
        control.pending--;
        if (job) { call.end = Date.now() - job.start; job.pending--; }
        return callback?.apply(this, args);
      });
    } catch (error) {
      control.pending--;
      if (job) { job.pending--; job.error = String(error.stack ?? error); }
      throw error;
    }
  };
}

function utf8(value) {
  let bytes = 0;
  for (const character of value) {
    const code = character.codePointAt(0);
    bytes += code < 128 ? 1 : code < 2048 ? 2 : code < 65536 ? 3 : 4;
  }
  return bytes;
}

export function initialControl() {
  return { pending: 0, members: new Set(), active: null, jobs: {}, readyStart: 0, readyEnd: 0,
    randomState: seed, dataId: 0 };
}

export function install() {
  const originalPage = Page, originalComponent = Component;
  Page = definition => {
    const load = definition.onLoad, ready = definition.onReady;
    definition.onLoad = function(...args) {
      const control = controller();
      if (control.pending) throw new Error('Previous native callbacks remain pending');
      control.members = new Set(); control.randomState = seed; control.dataId = 0;
      wrap(this, 'page');
      this.__standardStart = (id, method, component) => {
        if (control.active || control.jobs[id]) throw new Error('Overlapping or repeated benchmark action');
        const target = component ? [...control.members].find(host => host.properties.info?.valid) : this;
        if (!target || typeof target[method] !== 'function') throw new Error(`Missing upstream handler ${method}`);
        const job = { id, start: Date.now(), target, calls: [], pending: 0, state: 'running' };
        control.active = job; control.jobs[id] = job;
        (async () => {
          try {
            target[method]();
            // Two quiet view turns allow framework scheduling without changing its flush policy.
            let quiet = 0, previous = -1;
            while (quiet < 2) {
              if (Date.now() - job.start > 180000) throw new Error('Native callback barrier timed out');
              await tick();
              if (job.error) throw new Error(job.error);
              if (control.pending === 0 && job.pending === 0 && job.calls.length === previous) quiet++;
              else quiet = 0;
              previous = job.calls.length;
            }
            const targetCalls = job.calls.filter(call => call.target);
            const last = targetCalls.reduce((last, call) => !last || call.end >= last.end ? call : last, null);
            const trace = job.calls.map(({ patch, ...call }) => ({ ...call,
              bytes: utf8(JSON.stringify(patch)), keys: Object.keys(patch) }));
            job.result = { id, totalTime: last?.end ?? null, setTime: last ? last.end - last.start : null,
              allCallbacksTime: job.calls.length ? Math.max(...job.calls.map(call => call.end)) : null,
              calls: job.calls.length, targetCalls: targetCalls.length,
              bytes: trace.reduce((sum, call) => sum + call.bytes, 0), trace,
              noSubmission: job.calls.length === 0, pending: control.pending, clock: 'Date.now (ms)' };
            job.state = 'complete';
          } catch (error) { job.state = 'failed'; job.error = String(error.stack ?? error); }
          finally { control.active = null; delete job.target; }
        })();
        return id;
      };
      this.__standardMeasure = async (method, component = false) => {
        const id = String(control.sequence = (control.sequence ?? 0) + 1);
        this.__standardStart(id, method, component);
        const job = control.jobs[id];
        while (job.state === 'running') await new Promise(resolve => setTimeout(resolve, 20));
        if (job.state === 'failed') throw new Error(job.error);
        const result = job.result; delete control.jobs[id]; return result;
      };
      this.__standardSnapshot = async () => {
        const control = controller();
        const nodes = await new Promise(resolve => this.createSelectorQuery()
          .selectAll('.couponList >>> .coupon').fields({ size: true, rect: true }, resolve).exec());
        const selected = await new Promise(resolve => this.createSelectorQuery()
          .selectAll('.couponList >>> .coupon.selected').fields({ size: true }, resolve).exec());
        const invalid = await new Promise(resolve => this.createSelectorQuery()
          .selectAll('.couponList >>> .coupon.invalid').fields({ size: true }, resolve).exec());
        const body = await new Promise(resolve => this.createSelectorQuery()
          .selectAll('.body, .h1, .h2, .h3').fields({ size: true }, resolve).exec());
        return { model: this.__standardModel ? this.__standardModel() : this.data, components: [...control.members].map(host => ({
          info: host.properties.info, selected: host.__standardSelected ? host.__standardSelected() : host.data.selected,
        })), nodes, selected, invalid, body, pending: control.pending };
      };
      return load?.apply(this, args);
    };
    definition.onReady = function(...args) {
      controller().readyEnd = Date.now(); this.__renderReady = true;
      return ready?.apply(this, args);
    };
    return originalPage(definition);
  };
  const accounting = Behavior({ lifetimes: {
    created() { wrap(this, 'component'); },
    attached() { controller().members.add(this); },
    detached() { controller().members.delete(this); },
  } });
  Component = definition => originalComponent({ ...definition, behaviors: [accounting, ...(definition.behaviors ?? [])] });
}
