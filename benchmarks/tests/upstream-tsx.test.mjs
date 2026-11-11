import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { buildUpstreamTSX, helloWorldTSX, staticArticleJSX } from '../build-upstream-tsx.mjs';
import { compileModule } from '../../compiler/index.mjs';
import { exerciseUpstreamTSX } from '../shared/upstream-tsx-vm.mjs';
import { verifyHashes } from '../shared/evidence.mjs';

test('WXML article conversion preserves inline whitespace without changing JSX or attributes', () => {
  const source = '<view title="a > b">\n  before\n  <view class="code">code</view>\n  after &amp; more\n</view>';
  const converted = staticArticleJSX(source);
  assert.equal(converted, '<view title="a > b"> before <view class="code">code</view> after &amp; more </view>');
  assert.equal(staticArticleJSX('<view>a\u00a0\u00a0b</view>'), '<view>a\u00a0\u00a0b</view>');
  const output = compileModule(`export default function Article(){return (${converted})}`);
  assert.match(output.wxml, /> before <view class="code">code<\/view> after &amp; more <\/view>/);
  assert.throws(() => staticArticleJSX('<view>unfinished'), /valid JSX/);
});

test('TSX upstream fixture preserves all sequential histories, visible props, local selection and disposal', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'solid-mini-upstream-tsx-'));
  try {
    const project = path.join(directory, 'project'), manifest = await buildUpstreamTSX(project);
    assert(manifest.inputs['node_modules/typescript-compiler/lib/typescript.js'], 'Seal the actual AST compiler alias, not the TS7 type checker');
    assert(manifest.inputs['node_modules/typescript-compiler/package.json']);
    await verifyHashes(fileURLToPath(new URL('../../', import.meta.url)), manifest.inputs);
    await verifyHashes(project, manifest.artifacts);
    const config = JSON.parse(await readFile(path.join(project, 'miniprogram/app.json')));
    assert.equal(config.pages.length, 9); assert(!Object.hasOwn(config, 'componentFramework'));
    const native = await readFile(path.join(project, 'miniprogram/pages/native/index.wxml'), 'utf8');
    const tsx = await readFile(path.join(project, 'miniprogram/pages/solid-tsx/index.wxml'), 'utf8');
    assert.notEqual(tsx, native, 'Generated TSX templates are a separate implementation arm');
    const coupon = await readFile(path.join(project, 'miniprogram/components/solid-tsx/index.wxml'), 'utf8');
    assert.match(coupon, /v-if="info.valid"/); assert.match(coupon, /v-else=""/);
    const stat = await readFile(path.join(project, 'miniprogram/pages/solid-tsx-static/index.wxml'), 'utf8');
    assert.match(stat, /toc_0/); assert.match(stat, /class="body"/);
    const contract = await exerciseUpstreamTSX(project);
    assert.equal(contract.steps, 48); assert.equal(contract.scenarios, 7); assert.equal(contract.localSelections, 2);
    const hello = await helloWorldTSX(path.join(directory, 'hello'));
    assert.equal(Object.keys(hello.hashes).length, 9);
    assert(hello.hashes['index.recursive/index.wxml'], 'Count the native recursion helper even when unused by Hello World');
    assert(hello.hashes['vendor/solid-mini.js'], 'TSX size must include the shared runtime');
    await verifyHashes(path.join(directory, 'hello/solid-tsx'), hello.hashes);
    let bytes = 0;
    for (const file of Object.keys(hello.hashes)) bytes += (await readFile(path.join(directory, 'hello/solid-tsx', file))).length;
    assert.equal(hello.bytes, bytes);
    await verifyHashes(project, manifest.artifacts);
  } finally { await rm(directory, { recursive: true, force: true }); }
});
