// A separately sealed diagnostic: all component/page bytes come from the base.
import assert from 'node:assert/strict';
import { cp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashFiles, verifyHashes, runPaths, reserveRun, completeRun, failRun } from './shared/evidence.mjs';
import { sealWeChatProject } from './shared/wechat-evidence.mjs';

function installTiming(buildId) {
  const timing = { hosts: new Map(), serial: 0, active: null };
  const register = Component;
  Component = function(definition) {
    const lifetimes = definition.lifetimes ??= {};
    const created = lifetimes.created ?? definition.created;
    const detached = lifetimes.detached ?? definition.detached;
    lifetimes.created = function(...args) {
      const id = timing.serial++;
      timing.hosts.set(this, id);
      const setData = this.setData;
      this.setData = function(...parameters) {
        const active = timing.active;
        if (!active) return setData.apply(this, parameters);
        const phase = active.previous.has(id) ? 'old' : 'new';
        const mark = edge => active.events.push({ phase: `${phase}:native:${edge}`, id, at: Date.now() });
        mark('submit');
        const callback = parameters[1];
        if (typeof callback === 'function') parameters[1] = function(...values) {
          mark('callback'); return callback.apply(this, values);
        };
        try { return setData.apply(this, parameters); }
        finally { mark('return'); }
      };
      return created?.apply(this, args);
    };
    lifetimes.detached = function(...args) {
      try { return detached?.apply(this, args); }
      finally { timing.hosts.delete(this); }
    };
    return register.call(this, definition);
  };
  App({ __benchmarkBuild: buildId, __componentTiming: timing });
}

const root = fileURLToPath(new URL('../', import.meta.url));
const run = runPaths(root, 'component-native-timing-build');
await reserveRun(run);
try {
  assert(process.env.WECHAT_TIMING_BASE, 'Pass WECHAT_TIMING_BASE, an existing sealed project');
  const base = path.resolve(process.env.WECHAT_TIMING_BASE);
  const manifest = JSON.parse(await readFile(path.join(base, 'benchmark-build.json')));
  await verifyHashes(root, manifest.inputs);
  await verifyHashes(base, manifest.artifacts);
  const project = path.join(run.generated, 'project');
  await cp(base, project, { recursive: true, errorOnExist: true, force: false });
  const inputs = { ...manifest.inputs, ...await hashFiles(root, ['benchmarks/build-wechat-component-timing.mjs']) };
  const sealed = await sealWeChatProject(root, project, inputs,
    buildId => `(${installTiming.toString()})(${JSON.stringify(buildId)});\n`);
  const unchanged = Object.fromEntries(Object.entries(manifest.artifacts).filter(([file]) => file !== 'miniprogram/app.js'));
  assert.deepEqual(Object.fromEntries(Object.entries(sealed.artifacts).filter(([file]) => file !== 'miniprogram/app.js')), unchanged);
  await verifyHashes(base, manifest.artifacts);
  const result = { state: 'passed', project, buildId: sealed.buildId,
    base: { project: base, buildId: manifest.buildId, artifacts: manifest.artifacts },
    inputs, artifacts: sealed.artifacts, unchangedFiles: Object.keys(unchanged).length,
    limits: 'Only app.js adds host timing wrappers. This is a diagnostic, not a runtime fix or a recovery from compilation failure.' };
  await writeFile(path.join(run.results, 'build.json'), JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
  completeRun(run, { project, buildId: sealed.buildId });
  console.log(JSON.stringify(result));
} catch (error) { failRun(run, error); throw error; }
