import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { buildPage } from '../compiler/index.mjs';
import { tsxGuest } from './helpers/tsx-guest.mjs';

const directory = await mkdtemp(path.join(tmpdir(), 'solid-mini-show-'));
test.after(() => rm(directory, { recursive: true, force: true }));

test('a static Show compiles to wx:if / wx:else and toggles one boolean', async () => {
  const entry = path.join(directory, 'page.tsx');
  await writeFile(entry, `import { Show, createSignal } from 'solid-js';
export default function Page() {
  const [open, setOpen] = createSignal(true);
  Object.assign(globalThis.__test, { setOpen });
  return <view>
    <Show when={open()} fallback={<text id="no">No</text>}>
      <text id="yes">Yes</text>
    </Show>
  </view>;
}
`);
  const output = await buildPage({ entry, outdir: path.join(directory, 'out'),
    development: process.execArgv.includes('--conditions=development') });
  const wxml = await readFile(output.wxml, 'utf8');
  assert.match(wxml, /<block wx:if="\{\{v0\}\}"><text id="yes">Yes<\/text><\/block><block wx:else><text id="no">No<\/text><\/block>/);
  assert.doesNotMatch(wxml, /<template name="sm_show"/);
  const g = tsxGuest(output);
  g.flush();
  assert.equal(g.host.data.__sm.v0, true);
  g.call('setOpen', false);
  g.flush();
  assert.equal(g.patches.at(-1)['__sm.v0'], false);
  assert.equal(Object.keys(g.patches.at(-1)).length, 1);
  g.call('setOpen', true);
  g.flush();
  assert.equal(g.patches.at(-1)['__sm.v0'], true);
  assert.deepEqual(g.errors, []);
  g.unload();
});
