import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { runPaths, reserveRun, completeRun, failRun, hashFiles } from './shared/evidence.mjs';

const root = process.cwd(), run = runPaths(root, 'sdk-component-allocator');
await reserveRun(run);
const result = { state: 'running', scope: 'Controlled replay of the shipped glass-easel backend allocator factory. Does not establish which engine executes in a running project, repair the SDK, or prove the historical failure cause.' };
const save = () => writeFile(path.join(run.results, 'probe.json'), JSON.stringify(result, null, 2) + '\n');
try {
  const packagePath = path.join(process.env.HOME, 'Library/Application Support/微信开发者工具/d1e8765721a6c23d43b14c95b1843e6b/WeappVendor/3.16.2.wxvpkg');
  const bytes = await readFile(packagePath);
  let at = 18, member;
  for (let i = 0; i < bytes.readUInt32BE(14); i++) {
    const length = bytes.readUInt32BE(at); at += 4;
    const name = bytes.subarray(at, at + length).toString(); at += length;
    const offset = bytes.readUInt32BE(at), size = bytes.readUInt32BE(at + 4); at += 8;
    if (name === '/WAServiceMainContext.js') member = { name, offset, size };
  }
  assert(member);
  const source = bytes.subarray(member.offset, member.offset + member.size).toString();
  const factory = source.match(/yt=\(\)=>\{var e=1,t=\[\];return\{gen:\(\)=>\{if\(t.length\)return t.pop\(\);var r=e;return e\+=1,r\},release:e=>\{t.push\(e\)\}\}\}/)?.[0];
  assert(factory, 'Pin the shipped allocator syntax before replay');
  const keys = ['this._elementIdGen=a()', '_genElementId(){return this._elementIdGen.gen()}',
    '_removeElementId(e){this._elementIdGen.release(e),this._elementIdMap[e]=void 0}',
    'new wt(y,a,i.styleScopeManager,yt)'];
  const excerpts = keys.map(key => {
    const offset = source.indexOf(key); assert(offset >= 0, `Missing backend binding: ${key}`);
    return { key, offset, text: source.slice(Math.max(0, offset - 120), offset + key.length + 120) };
  });
  const fragment = `const ${factory};globalThis.createAllocator=yt;`;
  // Execute the extracted factory only, never the SDK bootstrap or live engine.
  const context = vm.createContext({}); vm.runInContext(fragment, context);
  const allocator = context.createAllocator(), live = new Set();
  const first = Array.from({ length: 5000 }, () => allocator.gen());
  for (const id of first) { assert(!live.has(id)); live.add(id); }
  assert.deepEqual(first, Array.from({ length: 5000 }, (_, i) => i + 1));
  const recycled = [];
  for (let cycle = 0; cycle < 256; cycle++) {
    const released = [...live].filter((_, i) => i % 2 === 0);
    for (const id of released) { live.delete(id); allocator.release(id); }
    for (let i = 0; i < released.length; i++) {
      const id = allocator.gen(); assert(!live.has(id), `Live ID collision at cycle ${cycle}`);
      assert.equal(id, released[released.length - 1 - i]); live.add(id);
    }
    assert.equal(live.size, 5000); recycled.push(released.length);
  }
  const extra = allocator.gen(); assert.equal(extra, 5001); assert(!live.has(extra));
  result.package = { path: packagePath, sha256: createHash('sha256').update(bytes).digest('hex') };
  result.member = { ...member, sha256: createHash('sha256').update(source).digest('hex') };
  result.fragment = { file: 'allocator.js', offset: source.indexOf(factory) };
  result.controlled = { initial: first.length, cycles: recycled.length,
    releasedAndReallocated: recycled.reduce((a, b) => a + b, 0), live: live.size,
    extra, simultaneousCollisions: 0, order: 'incrementing allocation, LIFO reuse of released IDs' };
  await writeFile(path.join(run.results, 'allocator.js'), fragment + '\n');
  await writeFile(path.join(run.results, 'backend-bindings.json'), JSON.stringify(excerpts, null, 2) + '\n');
  result.hashes = await hashFiles(run.results, ['allocator.js', 'backend-bindings.json']);
  result.inputs = await hashFiles(root, ['benchmarks/probe-sdk-component-allocator.mjs']);
  result.state = 'complete'; await save(); completeRun(run);
  console.log(JSON.stringify({ results: run.results, ...result.controlled }));
} catch (error) {
  result.state = 'failed'; result.error = error.stack; await save(); failRun(run, error); throw error;
}
