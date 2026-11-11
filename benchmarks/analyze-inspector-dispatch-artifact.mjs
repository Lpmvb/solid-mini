import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createReadStream, openSync, readSync, closeSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import ts from 'typescript-compiler';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd();
const probeFile = path.resolve(process.argv[2]);
const artifact = path.resolve(process.argv[3] ?? '/Applications/wechatwebdevtools.app/Contents/Resources/app.asar');
const member = 'js/extensions/inject/preload/electron/index.js';
const run = runPaths(root, 'inspector-dispatch-artifact');
await reserveRun(run);
const result = { state: 'running', artifact, member, matches: [], methods: [], limitations: [
  'Static packaged code is not execution evidence or a runtime script byte digest.',
  'CPU positions match with a constant one-line offset; its runtime wrapper is not captured.',
  'Unknown scriptId=0 descendants remain unattributed. No target code executes or IDE files change.',
  'Only the selected packed preload member is extracted; cross-module and native implementations remain outside coverage.',
] };
const save = () => writeFile(path.join(run.results, 'analysis.json'), JSON.stringify(result, null, 2) + '\n');
const digest = async file => {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
};
try {
  result.inputs = await hashFiles(root, [path.relative(root, probeFile),
    'benchmarks/analyze-inspector-dispatch-artifact.mjs', 'benchmarks/shared/evidence.mjs']);
  const probe = JSON.parse(await readFile(probeFile));
  assert.equal(probe.state, 'failed');
  const profile = probe.profiles.find(p => p.check.n === 5000 && p.check.id === 'install');
  assert.equal(profile.state, 'complete');
  const target = profile.targets.find(t => t.key === 'view');
  assert.equal(target.state, 'complete');
  const profileFile = path.join(path.dirname(probeFile), target.file);
  assert.equal(await digest(profileFile), probe.profileArtifacts[target.file]);
  result.profile = { file: path.relative(root, profileFile), sha256: probe.profileArtifacts[target.file] };
  const cpu = JSON.parse(await readFile(profileFile));
  result.artifactSha256 = await digest(artifact);
  const fd = openSync(artifact, 'r');
  let bytes;
  try {
    const prefix = Buffer.alloc(16);
    assert.equal(readSync(fd, prefix, 0, 16, 0), 16);
    const size = prefix.readUInt32LE(12);
    assert(size > 0 && size < 32 * 1024 * 1024);
    const header = Buffer.alloc(size);
    assert.equal(readSync(fd, header, 0, size, 16), size);
    const entry = member.split('/').reduce((node, name) => node?.files?.[name], JSON.parse(header));
    assert(entry && !entry.unpacked && !entry.link && Number.isSafeInteger(entry.size));
    assert(entry.size > 0 && entry.size < 1024 * 1024);
    const offset = 8 + prefix.readUInt32LE(4) + Number(entry.offset);
    assert(Number.isSafeInteger(offset) && offset >= 16 + size);
    bytes = Buffer.alloc(entry.size);
    assert.equal(readSync(fd, bytes, 0, bytes.length, offset), bytes.length);
  } finally { closeSync(fd); }
  result.memberIdentity = { bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
  const destination = path.join(run.generated, 'extracted', member);
  await mkdir(path.dirname(destination), { recursive: true });
  await writeFile(destination, bytes, { flag: 'wx' });
  result.extracted = path.relative(root, destination);
  const source = bytes.toString('utf8');
  const file = ts.createSourceFile(member, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  assert.equal(file.parseDiagnostics.length, 0);
  const functions = [], methods = [];
  const visit = node => {
    if (ts.isMethodDeclaration(node) || ts.isArrowFunction(node) || ts.isFunctionExpression(node) || ts.isFunctionDeclaration(node)) functions.push(node);
    if (ts.isMethodDeclaration(node) && ['handleMessage', '_dispatchMessage', '_callEnvCmdEvent', '_sendRawMessage', 'setLogicReady'].includes(node.name.getText(file))) methods.push(node);
    ts.forEachChild(node, visit);
  };
  visit(file);
  const columns = [34773, 53021, 56418, 57167, 59678];
  for (const column of columns) {
    const frame = cpu.nodes.find(n => n.callFrame.url === 'ide:///extensions/inject/preload/electron/index.js' && n.callFrame.columnNumber === column)?.callFrame;
    assert(frame); assert.equal(frame.lineNumber, 9);
    const position = file.getPositionOfLineAndCharacter(frame.lineNumber - 1, column);
    const candidates = functions.filter(n => n.getStart(file) <= position && position < n.end)
      .sort((a, b) => (a.end - a.getStart(file)) - (b.end - b.getStart(file)));
    const node = candidates[0]; assert(node);
    const start = node.getStart(file), location = file.getLineAndCharacterOfPosition(start);
    assert.equal(location.line, 8);
    // V8 method positions begin at the parameter list; arrow positions begin at their start.
    const expected = ts.isMethodDeclaration(node) ? source.indexOf('(', start) : start;
    assert.equal(position, expected);
    assert(node.end - start < 8000);
    result.matches.push({ frame, packagedLine: 8, column, start, end: node.end, source: node.getText(file) });
  }
  for (const node of methods) {
    assert(node.end - node.getStart(file) < 8000);
    result.methods.push({ name: node.name.getText(file), start: node.getStart(file), end: node.end, source: node.getText(file) });
  }
  assert.equal(await digest(artifact), result.artifactSha256);
  await verifyHashes(root, result.inputs);
  result.state = 'complete'; await save(); completeRun(run);
} catch (error) {
  result.state = 'failed'; result.error = error.stack; await save(); failRun(run, error); process.exitCode = 1;
}
console.log(JSON.stringify({ directory: run.results, state: result.state, error: result.error, extracted: result.extracted }));
