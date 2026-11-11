import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { runPaths, reserveRun, hashFiles, verifyHashes, completeRun, failRun } from './shared/evidence.mjs';

const root = process.cwd(), sources = process.argv.slice(2).map(file => path.relative(root, path.resolve(file)));
assert.equal(sources.length, 2, 'Pass the runtime pseudo-route capture and the existing SDK package-origin capture');
const [runtimeSource, packageSource] = sources, run = runPaths(root, 'inspector-pseudo-sdk'); await reserveRun(run);
const result = { state: 'running', runtimeSource, packageSource, excerpts: [],
  limits: 'Ordinary local package parsing, not REA Evidence. Runtime method text is matched to one shipped channel entry. The packaged request/reply dispatcher and style-query implementation are static observations; complete runtime SDK byte identity, call frequency and performance causality are not established by these excerpts.' };
const digest = value => createHash('sha256').update(value).digest('hex');
try {
  result.inputs = await hashFiles(root, [...sources, 'benchmarks/analyze-inspector-pseudo-sdk.mjs', 'benchmarks/shared/evidence.mjs']);
  await cp('benchmarks/analyze-inspector-pseudo-sdk.mjs', path.join(run.results, 'analyzer.mjs'), { errorOnExist: true });
  const runtime = JSON.parse(await readFile(runtimeSource)), origin = JSON.parse(await readFile(packageSource));
  assert.equal(runtime.state, 'complete'); assert.equal(origin.state, 'complete');
  await verifyHashes(path.dirname(runtimeSource), runtime.artifacts);
  const bytes = await readFile(origin.shipped.packagePath);
  assert.equal(digest(bytes), origin.shipped.packageSha256, 'The historical reference must still identify these exact package bytes');
  result.package = { path: origin.shipped.packagePath, bytes: bytes.length, sha256: digest(bytes) };
  const members = new Map(); let at = 18;
  for (let i = 0; i < bytes.readUInt32BE(14); i++) {
    assert(at + 4 <= bytes.length); const length = bytes.readUInt32BE(at); at += 4;
    assert(at + length + 8 <= bytes.length); const name = bytes.subarray(at, at + length).toString(); at += length;
    const offset = bytes.readUInt32BE(at), size = bytes.readUInt32BE(at + 4); at += 8;
    assert(offset + size <= bytes.length); assert(!members.has(name)); members.set(name, { offset, size });
  }
  const excerpt = (name, needle, length) => {
    const member = members.get(name); assert(member, 'Package member exists');
    const source = bytes.subarray(member.offset, member.offset + member.size).toString();
    const offset = source.indexOf(needle); assert(offset >= 0 && source.indexOf(needle, offset + 1) < 0, 'Unique exact source anchor');
    result.excerpts.push({ member: name, memberSha256: digest(source), offset, text: source.slice(offset, offset + length) });
  };
  const channel = runtime.capture.channel.methods.getPseudoTypes;
  assert.equal(channel, '(t,r)=>e([78,t,u(r)])');
  excerpt('/WAServiceMainContext.js', 'getPseudoTypes:' + channel, channel.length + 15);
  excerpt('/WAServiceMainContext.js', '((e=>this._messageQueue.push(e)),(e=>this._recvMessage=e)', 110);
  excerpt('/WAWebview.js', 'Je=__webViewSDK__._shadowSyncTunnel', 70);
  excerpt('/WAWebview.js', 'case 78:var[,Wi,Vi]=t', 120);
  excerpt('/WAWebview.js', '((e=>{Je.sendSync([e])}),(e=>Je.onRecv', 270);
  excerpt('/WAWebview.js', 'getPseudoTypes(e,t){var i=[],n=e;', 360);
  await verifyHashes(root, result.inputs); assert.equal(digest(await readFile(result.package.path)), result.package.sha256);
  result.artifacts = await hashFiles(run.results, ['analyzer.mjs']); result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
finally {
  await writeFile(path.join(run.results, 'analysis.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ directory: run.results, state: result.state, excerpts: result.excerpts.length, error: result.error }));
}
