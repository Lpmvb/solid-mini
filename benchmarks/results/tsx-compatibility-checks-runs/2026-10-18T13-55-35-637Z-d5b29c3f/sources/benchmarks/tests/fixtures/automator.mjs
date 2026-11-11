// Protocol fixture only. Tests run in a temporary checkout and these synthetic
// measurements never enter the project's evidence archive.
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { initialState, mutate } from '../../shared/workloads.mjs';

const stateFile = process.env.STUB_STATE_FILE;
const mode = process.env.STUB_MODE ?? 'fail';
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aF9sAAAAASUVORK5CYII=', 'base64');

async function connect(project) {
  if (mode === 'fail') throw new Error('Protocol fixture: connection unavailable');
  const manifest = JSON.parse(await readFile(path.join(project, 'benchmark-build.json')));
  let state = await readFile(stateFile, 'utf8').then(JSON.parse).catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return { framework: 'native', route: 'pages/index/index', model: initialState(), selected: false, trace: [],
      densityModel: [] };
  });
  if (process.env.STUB_CLICK === '1' && !state.model.show2) state.selected = !state.selected;
  const save = () => writeFile(stateFile, JSON.stringify(state));
  const snapshot = () => {
    const rows = state.model.show2 ? state.model.listData2 : state.model.listData;
    return { model: structuredClone(state.model),
      summary: { dataset: { count: rows.length, branch: state.model.show2 ? 'background' : 'foreground' } },
      cards: rows.map((row, i) => ({ card: { width: 320, height: 80, dataset: {
        id: row.id, type: row.type, city: row.city, limit: row.limit, date: row.date,
        valid: row.valid, selected: !state.model.show2 && i === 0 && state.selected,
      } }, number: { width: 40, height: 24, dataset: { amount: row.amount } } })),
      stats: { pending: 0 } };
  };
  const densityRows = () => state.densityModel.map(row => ({ dataset: { ...row }, width: 320, height: 24 }));
  await save();
  return {
    on() { return this; }, disconnect() {},
    async pageScrollTo() {},
    async screenshot({ path: file }) { await writeFile(file, png); },
    async systemInfo() { return { platform: 'protocol-fixture', SDKVersion: 'fixture' }; },
    async callWxMethod(method, options) {
      if (method === 'reLaunch') {
        state.route = options.url.replace(/^\//, '');
        state.framework = state.route.split('/')[1];
        state.selected = false;
        await save();
      }
    },
    async reLaunch(url) {
      await this.callWxMethod('reLaunch', { url });
      return { async data() { return initialState(); }, async callMethod(method) {
        return method === 'benchmarkStatus' ? { state: 'idle' } : undefined;
      } };
    },
    async evaluate(fn, ...args) {
      const value = await this.evaluateValue(fn, ...args);
      return String(fn).includes('return JSON.stringify(') ? JSON.stringify(value) : value;
    },
    async evaluateValue(fn, ...args) {
      const source = String(fn);
      const [method, methodArgs] = args;
      if (source.includes('__benchmarkBuild')) return mode === 'wrong-build' ? 'wrong' : manifest.buildId;
      if (source.includes('wx.getSystemInfoSync')) return { platform: 'protocol-fixture', SDKVersion: 'fixture' };
      if (source.includes('route: page.route')) return { route: state.route, data: { ok: true }, ready: true };
      if (method === 'densitySnapshot') {
        return { model: structuredClone(state.densityModel),
          summary: { dataset: { count: state.densityModel.length } }, rows: densityRows(),
          pending: 0 };
      }
      if (source.includes('createSelectorQuery')) return [{ dataset: { ok: true }, width: 320, height: 24 }];
      if (source.includes('__listPatchKeys')) {
        if (source.includes('= []')) { state.trace = []; await save(); return; }
        return state.trace;
      }
      if (source.includes('__renderReady') || source.includes('__renderTracker.settle')) return;
      if (method === 'ping') return 'pong';
      if (method === 'renderReset') {
        state.model = structuredClone(methodArgs[0]);
        state.selected = false;
        await save();
        return;
      }
      if (method === 'densityReset') {
        state.densityModel = structuredClone(methodArgs[0]);
        await save();
        return { installationMs: 1, installationAndCallbackMs: 2, barrierMs: 3, clock: 'protocol-fixture' };
      }
      if (method === 'densityStep') {
        const count = Math.min(methodArgs[0], state.densityModel.length);
        for (let i = 0; i < count; i++) state.densityModel[i].amount++;
        const patch = state.framework.endsWith('whole') ? { listData: state.densityModel }
          : Object.fromEntries(Array.from({ length: count },
            (_, i) => [`listData[${i}].amount`, state.densityModel[i].amount]));
        const json = JSON.stringify(patch);
        await save();
        return { arm: state.route.split('/')[1], clock: 'protocol-fixture', calls: 1, bytes: Buffer.byteLength(json),
          pending: 0, peak: 1, callbackMs: 1, barrierMs: 2, patches: [json], projection: null };
      }
      if (method === 'renderSnapshot') return snapshot();
      if (method === 'renderToggle') {
        if (!state.model.show2) state.selected = !state.selected;
        await save();
        return { selected: state.selected };
      }
      if (method === 'renderStep') {
        const operation = methodArgs[0];
        const key = mutate(state.model, operation);
        if (operation.type === 'tab') state.selected = false;
        let patch = { [key]: state.model[key] };
        if (state.framework === 'solid-list' && ['one', 'all'].includes(operation.type)) {
          const rows = operation.type === 'one' ? state.model.listData.slice(0, 1) : state.model.listData;
          patch = Object.fromEntries(rows.map((row, i) => [`listData[${i}].amount`, row.amount]));
        }
        state.trace.push(Object.keys(patch));
        await save();
        return { framework: state.framework, callbackMilliseconds: 1, barrierMilliseconds: 2,
          calls: 1, bytes: Buffer.byteLength(JSON.stringify(patch)), pending: 0, peak: 1 };
      }
      throw new Error(`Protocol fixture: unexpected evaluate ${source}`);
    },
  };
}

export default {
  async launch({ projectPath }) { return connect(projectPath); },
  async connect() { return connect(process.env.WECHAT_PROJECT_PATH); },
};
