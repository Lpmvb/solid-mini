import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { runtimeUsage } from '../compiler/runtime-usage.mjs';
import { buildApp } from '../compiler/index.mjs';
import { appGuest } from './helpers/app-guest.mjs';

const directory = await mkdtemp(path.join(tmpdir(), 'solid-mini-runtime-usage-'));
test.after(() => rm(directory, { recursive: true, force: true }));

test('runtime usage follows resolved symbols and keeps an escaping or computed namespace intact', async () => {
  const entry = path.join(directory, 'usage.js'), runtime = path.join(directory, 'vendor.js');
  async function read(code) { await writeFile(entry, code); return runtimeUsage(entry, runtime); }
  assert.deepEqual(await read('var s = require("./vendor.js"); s.createSignal(); function f(s) { return s.unrelated; }'), ['createSignal', 'flush']);
  assert.deepEqual(await read('var s = helper(require("./vendor.js")); s["Show"];'), ['Show', 'flush']);
  assert.equal(await read('var s = helper(require("./vendor.js")); consume(s);'), undefined);
  assert.equal(await read('var s = require("./vendor.js"); s[key];'), undefined);
});

test('application runtime keeps imports from app and pages, prunes unused APIs, and executes when minified', async () => {
  await writeFile(path.join(directory, 'home.tsx'), `import { createSignal, ErrorBoundary } from 'solid-js';
    export default function Home() { const [value] = createSignal(7); return <text>{value()}</text>; }`);
  await writeFile(path.join(directory, 'app.ts'), `import { createMemo } from 'solid-mini'; App({ createMemo });`);
  const output = await buildApp({ root: directory, outdir: 'build', minify: true,
    pages: { 'pages/home/index': { entry: 'home.tsx' } }, appEntry: 'app.ts' });
  const g = appGuest(output); g.load(output.entries['pages/home/index'].javascript);
  const host = g.host(); g.pages[0].onLoad.call(host.target, {}); g.runtime.flush();
  assert.equal(typeof g.app.createMemo, 'function');
  assert.equal(typeof g.runtime.createSignal, 'function');
  assert.equal(g.runtime.ErrorBoundary, undefined);
  assert.equal(g.runtime.mountComponent, undefined);
  assert.equal(host.target.data.__sm.c0.v, 7);
  assert.deepEqual(g.errors, []);
  assert((await readFile(output.runtime)).length > 0);
});
