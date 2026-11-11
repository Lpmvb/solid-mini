import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { bounded } from './wechat-appservice.mjs';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), source = process.argv[2], dump = process.argv[3]; assert(source && dump);
const prior = JSON.parse(await readFile(source)); assert.equal(prior.state, 'failed');
assert.equal(prior.samples.length, 3); assert.equal(prior.checks.length, 79);
const engine = prior.engines.at(-1).engine;
const run = runPaths(root, 'glass-easel-exit'); await reserveRun(run);
const result = { state: 'running', source,
  scope: 'Read-only independent relay: exact retained project process liveness twice, failed-run source/raw samples and one explicitly selected dump allowlisted metadata. No target evaluation, debugger attachment, restart, navigation, disposal, profiling, GC or business resubmission. Missing historical webContents-to-PID mapping limits crash attribution.' };
let relay;
try {
  const files = [source, 'benchmarks/capture-glass-easel-exit.mjs', 'benchmarks/wechat-appservice.mjs',
    'benchmarks/shared/evidence.mjs', ...prior.samples.map(s => path.join(path.dirname(source), s.file))];
  result.inputs = await hashFiles(root, files);
  const originalScript = 'benchmarks/probe-glass-easel-observation-control.mjs';
  const archived = path.join(path.dirname(source), 'sources', originalScript);
  result.archivedControl = await hashFiles(root, [archived]);
  assert.equal(result.archivedControl[archived], prior.inputs[originalScript]);
  relay = await bounded(automator.connect({ wsEndpoint: 'ws://127.0.0.1:9518' }), 'Connect independent exit witness');
  const invoke = async (service, method, ...args) => JSON.parse(await bounded(relay.evaluate(async (service, method, args) =>
    JSON.stringify(await top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', service, method, ...args)),
  service, method, args), `Exit witness ${method}`));
  const inspect = async () => {
    const all = await invoke('IProxyService', 'getWebContentsSnapshot');
    const own = all.filter(v => v.url.startsWith(engine.current.origin + '/') || v.id === engine.ui.id);
    const views = [];
    for (const v of own) views.push({ ...v, pid: await invoke('IWebviewManagerServiceMain', 'getProcessId', v.id) });
    return { at: new Date().toISOString(), views };
  };
  result.before = await inspect();
  assert.equal(result.before.views.find(v => v.id === engine.app.id)?.pid, 0);
  assert(result.before.views.find(v => v.id === engine.ui.id)?.pid > 0);
  const bytes = await readFile(dump);
  const range = (offset, size) => {
    assert(Number.isSafeInteger(offset) && Number.isSafeInteger(size) && offset >= 0 && size >= 0 && offset + size <= bytes.length);
    return bytes.subarray(offset, offset + size);
  };
  const u32 = offset => range(offset, 4).readUInt32LE(), u16 = offset => range(offset, 2).readUInt16LE();
  const location = offset => ({ size: u32(offset), offset: u32(offset + 4) });
  const string = offset => {
    const size = u32(offset); assert(size <= 4096); return range(offset + 4, size).toString('utf8');
  };
  assert.equal(range(0, 4).toString(), 'MDMP'); const streams = new Map(), count = u32(8); assert(count < 1000);
  for (let i = 0; i < count; i++) {
    const at = u32(12) + i * 12, loc = location(at + 4); range(loc.offset, loc.size); streams.set(u32(at), loc);
  }
  const misc = streams.get(15), crashpad = streams.get(0x43500001);
  assert(misc?.size >= 24 && crashpad?.size >= 52); assert.equal(u32(misc.offset + 4) & 3, 3);
  assert.equal(u32(crashpad.offset), 1);
  const modules = location(crashpad.offset + 44), moduleCount = u32(modules.offset); range(modules.offset, 4 + moduleCount * 12);
  const allowed = new Set(['v8-oom-location', 'pid', 'ptype', 'process_type', 'renderer_foreground', 'devtools_present']);
  const annotations = [];
  for (let i = 0; i < moduleCount; i++) {
    const entry = modules.offset + 4 + i * 12, info = location(entry + 4); range(info.offset, info.size);
    assert(info.size >= 28); assert.equal(u32(info.offset), 1); const list = location(info.offset + 20);
    if (!list.size) continue; const entries = u32(list.offset); assert(4 + entries * 12 <= list.size);
    for (let j = 0; j < entries; j++) {
      const item = list.offset + 4 + j * 12, name = string(u32(item));
      if (!allowed.has(name)) continue; assert.equal(u16(item + 4), 1);
      annotations.push({ name, value: string(u32(item + 8)) });
    }
  }
  result.crash = { fileName: path.basename(dump), bytes: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex'), timestamp: new Date(u32(20) * 1000).toISOString(),
    pid: u32(misc.offset + 8), createdAt: new Date(u32(misc.offset + 12) * 1000).toISOString(), annotations };
  result.after = await inspect(); assert.deepEqual(result.after.views, result.before.views);
  result.conclusion = { observed: 'AppService target PID is zero; UI and exact retained view process liveness are captured separately. The incomplete diagnostic matrix remains failed.',
    limits: 'Dump timestamp/creation-time correlation and its annotations do not provide a retained historical mapping from webContents 875 to the dump PID. No definitive process-to-dump or observer-to-OOM causal claim. Observation could not be restored after the target exited; no replacement process is started.' };
  await verifyHashes(root, result.inputs); await verifyHashes(root, result.archivedControl);
  result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); throw error; }
finally {
  relay?.disconnect(); await writeFile(path.join(run.results, 'capture.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ directory: run.results, state: result.state, views: result.after?.views, crash: result.crash, error: result.error }));
}
