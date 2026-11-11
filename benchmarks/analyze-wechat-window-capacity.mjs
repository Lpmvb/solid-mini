import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cp, mkdir, open, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), [source, captureSource] = process.argv.slice(2);
const run = runPaths(root, 'wechat-window-capacity'); await reserveRun(run);
const result = { state: 'running', source, captureSource,
  limits: 'Read-only installed ASAR source extraction and a previously captured target inventory. Does not close, restart, reserve or release a runtime slot; the inventory is a dated capture.' };
let archive;
try {
  const failed = JSON.parse(await readFile(source)), capture = JSON.parse(await readFile(captureSource));
  assert.equal(failed.state, 'failed'); assert.equal(failed.legs.length, 0);
  assert.match(failed.error, /code: 10/); assert.match(failed.error, /多个项目窗口/);
  assert.equal(capture.state, 'complete'); assert.deepEqual(capture.pidsBefore, capture.pidsAfter);
  await verifyHashes(path.dirname(captureSource), capture.artifacts);
  const file = '/Applications/wechatwebdevtools.app/Contents/Resources/app.asar';
  archive = await open(file, 'r');
  const header = Buffer.alloc(16); assert.equal((await archive.read(header, 0, 16, 0)).bytesRead, 16);
  assert.equal(header.readUInt32LE(0), 4);
  const size = header.readUInt32LE(4), jsonSize = header.readUInt32LE(12);
  assert(jsonSize > 0 && jsonSize < size && size < 64 * 1024 * 1024);
  const indexBytes = Buffer.alloc(jsonSize);
  assert.equal((await archive.read(indexBytes, 0, jsonSize, 16)).bytesRead, jsonSize);
  const entries = JSON.parse(indexBytes).files.js.files;
  result.modules = {};
  const expected = {
    'eccc26f4698747361ce4422b8f61a27b.js': '46b9b74d75e56579ad276876452f3b4dfead8491649043b6c479416960ee1455',
    '963d91fd667ec81273187e17e64b633c.js': '9138dc0428daedc887c862637d2ad073e1e12bae2cc75c4ce1b99f5cf5325053',
  };
  const codes = [];
  for (const [name, sha256] of Object.entries(expected)) {
    const entry = entries[name]; assert(entry && !entry.unpacked && entry.size < 100000);
    const data = Buffer.alloc(entry.size);
    assert.equal((await archive.read(data, 0, data.length, 8 + size + Number(entry.offset))).bytesRead, data.length);
    assert.equal(createHash('sha256').update(data).digest('hex'), sha256);
    await writeFile(path.join(run.results, name), data, { flag: 'wx' }); codes.push(data.toString());
    result.modules[name] = { archive: file, entry: 'js/' + name, bytes: data.length, sha256 };
  }
  const ids = [...codes[0].matchAll(/(\d+):t\.RuntimeStatus\.available/g)].map(m => Number(m[1]));
  assert.deepEqual(ids, Array.from({ length: 15 }, (_, i) => i));
  assert(codes[0].includes('async getAvailable(){for(const e in this._runtimePool)if(this._runtimePool[e]===t.RuntimeStatus.available)return this.pendingOcupy(e),e}'));
  assert(codes[1].includes('const m=await this.runtimeIdService.getAvailable();if(void 0===m)throw new Error(i.default.config.TOO_MANY_PROJECT_WINDOW_TIPS)'));
  result.capacity = ids.length;
  result.projects = capture.targets.filter(t => t.url.startsWith('file:') && t.url.includes('/electron-project.html?')).map(t => {
    const q = new URL(t.url).searchParams;
    return { id: t.id, project: q.get('projectpath'), port: Number(q.get('autoPort')), runtimeId: Number(q.get('runtimeid')) };
  });
  assert.equal(result.projects.length, result.capacity);
  assert.deepEqual(result.projects.map(p => p.runtimeId).sort((a, b) => a - b), ids);
  result.minimumSlotsToRelease = 1;
  const script = 'benchmarks/analyze-wechat-window-capacity.mjs';
  result.inputs = await hashFiles(root, [source, captureSource, script, 'benchmarks/shared/evidence.mjs']);
  for (const name of Object.keys(result.inputs)) {
    const dest = path.join(run.results, 'sources', name); await mkdir(path.dirname(dest), { recursive: true });
    await cp(name, dest, { errorOnExist: true });
  }
  result.artifacts = await hashFiles(run.results, Object.keys(expected));
  await verifyHashes(root, result.inputs); await verifyHashes(path.join(run.results, 'sources'), result.inputs);
  await verifyHashes(run.results, result.artifacts); result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
finally { await archive?.close(); await writeFile(path.join(run.results, 'analysis.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ directory: run.results, state: result.state, capacity: result.capacity,
    projects: result.projects?.length, minimumSlotsToRelease: result.minimumSlotsToRelease, error: result.error })); }
