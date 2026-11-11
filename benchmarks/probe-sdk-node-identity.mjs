// Execute only the shipped allocator expression in a VM, never the SDK bootstrap.
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { runPaths, reserveRun, completeRun, failRun, hashFiles } from './shared/evidence.mjs';

const root = process.cwd(), run = runPaths(root, 'sdk-node-identity'); await reserveRun(run);
const result = { state: 'running', scope: 'Controlled replay of shipped allocator only; does not prove the historical collision without its native IDs.' };
try {
  const packagePath = path.join(process.env.HOME, 'Library/Application Support/微信开发者工具/d1e8765721a6c23d43b14c95b1843e6b/WeappVendor/3.16.2.wxvpkg');
  const bytes = await readFile(packagePath);
  let at = 18, member;
  for (let i = 0; i < bytes.readUInt32BE(14); i++) {
    const length = bytes.readUInt32BE(at); at += 4;
    const name = bytes.subarray(at, at + length).toString(); at += length;
    const offset = bytes.readUInt32BE(at), size = bytes.readUInt32BE(at + 4); at += 8;
    if (name === '/WAWebview.js') member = { name, offset, size };
  }
  assert(member);
  const source = bytes.subarray(member.offset, member.offset + member.size).toString();
  const random = source.match(/g=\(\)=>Math\.floor\(4294967296\*\(1\+Math\.random\(\)\)\)\.toString\(16\)\.slice\(1\)/)?.[0];
  const allocator = source.match(/const w=class\{constructor\(\)\{this\._idNodeMap=new Map\}getNodeById[\s\S]*?\}\};var b=/)?.[0].replace(/;var b=$/, '');
  assert(random && allocator, 'Pin actual shipped allocator syntax before executing it');
  const fragment = `const ${random};${allocator};globalThis.Allocator=w;`;
  const context = vm.createContext({ Math: Object.assign(Object.create(Math), { random: () => 0.25 }) });
  vm.runInContext(fragment, context);
  const map = new context.Allocator(), first = {}, second = {};
  const firstId = map.allocNodeId(first), secondId = map.allocNodeId(second);
  assert.equal(firstId, secondId); assert.equal(map.getNodeById(firstId), second);
  const one = new context.Allocator();
  let state = 0x517cc1b7;
  context.Math.random = () => { state ^= state << 13; state ^= state >>> 17; state ^= state << 5; return (state >>> 0) / 4294967296; };
  const ids = Array.from({ length: 5000 }, () => one.allocNodeId({}));
  assert.equal(new Set(ids).size, 5000);
  result.package = { path: packagePath, sha256: createHash('sha256').update(bytes).digest('hex') };
  result.member = { ...member, sha256: createHash('sha256').update(source).digest('hex') };
  result.fragment = { file: 'allocator.js', start: source.indexOf(random), allocatorStart: source.indexOf(allocator) };
  result.controlled = { firstId, secondId, overwritten: true, nonCollidingControl: ids.length };
  result.probability = { calculation: '1-exp(-n*(n-1)/(2*2^32)); ideal independent uniform IDs, one set of n allocations',
    n: 5000, value: 1 - Math.exp(-5000 * 4999 / (2 * 2 ** 32)) };
  await writeFile(path.join(run.results, 'allocator.js'), fragment + '\n');
  result.hashes = await hashFiles(run.results, ['allocator.js']);
  result.inputs = await hashFiles(root, ['benchmarks/probe-sdk-node-identity.mjs']);
  result.state = 'complete';
  await writeFile(path.join(run.results, 'probe.json'), JSON.stringify(result, null, 2) + '\n');
  completeRun(run); console.log(JSON.stringify({ results: run.results, ...result.controlled, probability: result.probability.value }));
} catch (error) {
  result.state = 'failed'; result.error = error.stack;
  await writeFile(path.join(run.results, 'probe.json'), JSON.stringify(result, null, 2) + '\n');
  failRun(run, error); throw error;
}
