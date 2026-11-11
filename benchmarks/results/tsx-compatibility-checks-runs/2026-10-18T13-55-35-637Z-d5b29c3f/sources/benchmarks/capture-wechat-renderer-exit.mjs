import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile, copyFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { bounded } from './wechat-appservice.mjs';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), dumpPath = process.argv[2];
assert(dumpPath, 'Pass the explicitly selected Crashpad minidump path');
const source = 'benchmarks/results/wechat-column-component-runs/2026-10-14T13-30-56-322Z-aa5a1a65/results.json';
const original = JSON.parse(await readFile(source));
const run = runPaths(root, 'wechat-renderer-exit');
await reserveRun(run);
const result = { state: 'running', source,
  scope: 'Read-only inspection of the retained 9515 build and one explicitly selected minidump. No navigation, compilation, debugger attachment, or view query. Export only allowlisted crash metadata, never the dump heap or client identifiers.',
  formatReferences: [
    'https://chromium.googlesource.com/crashpad/crashpad/+/55af5fa25b68e47ccabf0aa3fdc3162e8b5e7228/minidump/minidump_extensions.h',
    'https://learn.microsoft.com/en-us/windows/win32/api/minidumpapiset/ns-minidumpapiset-minidump_misc_info',
  ] };
const save = () => writeFile(path.join(run.results, 'capture.json'), JSON.stringify(result, null, 2) + '\n');
let mini;
try {
  result.inputs = await hashFiles(root, ['benchmarks/capture-wechat-renderer-exit.mjs', 'benchmarks/shared/evidence.mjs', 'benchmarks/wechat-appservice.mjs']);
  result.original = await hashFiles(root, [source]);
  await verifyHashes(original.projectEvidence.project, original.projectEvidence.projectHashes);
  const bytes = await readFile(dumpPath);
  const range = (offset, size) => {
    assert(Number.isSafeInteger(offset) && Number.isSafeInteger(size) && offset >= 0 && size >= 0 && offset + size <= bytes.length, 'Minidump range outside file');
    return bytes.subarray(offset, offset + size);
  };
  const u32 = offset => range(offset, 4).readUInt32LE();
  const u16 = offset => range(offset, 2).readUInt16LE();
  const location = offset => ({ size: u32(offset), offset: u32(offset + 4) });
  const string = offset => {
    const size = u32(offset);
    assert(size <= 4096, 'Refuse unexpectedly large annotation');
    return { offset: offset + 4, size, value: range(offset + 4, size).toString('utf8') };
  };
  assert.equal(range(0, 4).toString(), 'MDMP');
  const count = u32(8), directoryOffset = u32(12);
  assert(count < 1000);
  const streams = new Map();
  for (let i = 0; i < count; i++) {
    const entry = directoryOffset + i * 12, loc = location(entry + 4);
    range(loc.offset, loc.size); streams.set(u32(entry), loc);
  }
  const misc = streams.get(15), crashpad = streams.get(0x43500001);
  assert(misc?.size >= 24 && crashpad?.size >= 52);
  const flags = u32(misc.offset + 4);
  assert.equal(flags & 3, 3, 'Require process ID and creation time fields');
  assert.equal(u32(crashpad.offset), 1);
  const modules = location(crashpad.offset + 44), moduleCount = u32(modules.offset);
  range(modules.offset, 4 + moduleCount * 12);
  const allowed = new Set(['v8-oom-location', 'pid', 'ptype', 'process_type', 'renderer_foreground', 'devtools_present']);
  const annotations = [];
  for (let i = 0; i < moduleCount; i++) {
    const entry = modules.offset + 4 + i * 12, info = location(entry + 4);
    range(info.offset, info.size); assert(info.size >= 28); assert.equal(u32(info.offset), 1);
    const list = location(info.offset + 20);
    if (!list.size) continue;
    const entries = u32(list.offset);
    assert(4 + entries * 12 <= list.size);
    for (let j = 0; j < entries; j++) {
      const item = list.offset + 4 + j * 12, name = string(u32(item));
      if (!allowed.has(name.value)) continue;
      const type = u16(item + 4);
      assert.equal(type, 1, 'Only decode string annotations');
      annotations.push({ moduleIndex: u32(entry), name, type, value: string(u32(item + 8)) });
    }
  }
  result.crash = { fileName: path.basename(dumpPath), bytes: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    timestamp: new Date(u32(20) * 1000).toISOString(),
    pid: u32(misc.offset + 8), createdAt: new Date(u32(misc.offset + 12) * 1000).toISOString(),
    miscInfoOffset: misc.offset, annotations };
  assert(annotations.some(a => a.name.value === 'v8-oom-location' && a.value.value === 'Ineffective mark-compacts near heap limit'));
  const lldb = await promisify(execFile)('lldb', ['-b', '-c', dumpPath, '-o', 'process status',
    '-o', 'thread list', '-o', 'thread backtrace -c 12', '-o', 'quit'], { timeout: 30000, maxBuffer: 128 * 1024 });
  // Exclude the debugger command line, which contains the local dump path.
  const transcript = lldb.stdout.split('\n').filter(line => !line.startsWith('(lldb) target create')).join('\n');
  assert(transcript.includes(`Process ${result.crash.pid} stopped`));
  await writeFile(path.join(run.results, 'lldb.txt'), transcript);
  await save();
  mini = await bounded(automator.connect({ wsEndpoint: 'ws://127.0.0.1:9515' }), 'Connect retained build');
  const inspect = () => bounded(mini.evaluate(async () => {
    const page = getCurrentPages().slice(-1)[0], msg = top.__global__.__messager__;
    const invoke = (service, method, ...args) => msg.invoke('RENDERER_PROJECT', '13', service, method, ...args);
    const all = await invoke('IProxyService', 'getWebContentsSnapshot');
    const own = all.filter(view => view.url.startsWith('http://127.0.0.1:47503/'));
    const views = await Promise.all(own.map(async view => ({ ...view,
      pid: await invoke('IWebviewManagerServiceMain', 'getProcessId', view.id) })));
    return { at: new Date().toISOString(), build: getApp().__benchmarkBuild, route: page.route,
      webviewId: page.__wxWebviewId__, stats: page.__componentStats(), views,
      queryIn: String(Object.getOwnPropertyDescriptor(Object.getPrototypeOf(page.createSelectorQuery()), 'in').value),
      jobs: Object.entries(getApp().__benchmarkLongCalls ?? {}).map(([id, job]) => ({ id, state: job.state, error: job.error })) };
  }), 'Read retained process liveness', 15000);
  result.before = await inspect();
  assert.equal(result.before.build, original.projectEvidence.buildId);
  assert.equal(result.before.route, 'pages/native-value-component/index');
  assert.equal(result.before.stats.instances, 5000);
  const view = result.before.views.find(view => view.url.includes('/__pageframe__/pages/native-value-component/index'));
  const appservice = result.before.views.find(view => view.url.includes('/appservice/'));
  assert(view && appservice);
  assert.equal(view.pid, 0); assert(appservice.pid > 0);
  const screenshotSource = 'benchmarks/results/query-runtime-screenshot-runs/2026-10-15T01-12-36-355Z-f6a278ca/simulator.png';
  result.screenshotSource = { path: screenshotSource, hashes: await hashFiles(root, [screenshotSource]),
    scope: 'Earlier read-only capture of this retained view, not a new screenshot at the process observation time.' };
  await copyFile(path.join(root, screenshotSource), path.join(run.results, 'simulator.png'));
  result.after = await inspect();
  assert.equal(result.after.build, result.before.build);
  assert.equal(result.after.queryIn, result.before.queryIn);
  assert.deepEqual(result.after.jobs, result.before.jobs);
  assert.deepEqual(result.after.views, result.before.views);
  result.conclusion = { observed: 'Retained pageframe has PID 0; AppService is alive. Selected renderer minidump explicitly records V8 out-of-memory.',
    inference: 'Crash creation time matches the expanded probe navigation; this correlates the dump with the dead view.',
    unknown: 'No retained historical webContents-to-PID mapping links view 757 directly to dump PID 67601. Heap growth retainers and the older identity mismatch remain unresolved.' };
  await verifyHashes(root, { ...result.inputs, ...result.original, ...result.screenshotSource.hashes });
  await verifyHashes(original.projectEvidence.project, original.projectEvidence.projectHashes);
  result.artifacts = await hashFiles(run.results, ['lldb.txt', 'simulator.png']);
  result.state = 'complete'; await save(); completeRun(run);
  console.log(JSON.stringify({ directory: run.results, state: result.state, crash: result.crash,
    views: result.before.views, conclusion: result.conclusion }));
} catch (error) {
  result.state = 'failed'; result.error = error.stack; await save(); failRun(run, error); throw error;
} finally { mini?.disconnect(); }
