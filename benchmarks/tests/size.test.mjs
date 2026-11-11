import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildSizeProfile, sizeProfiles, sizeInputFiles, smokeSizeProfile } from '../shared/size.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const builds = await Promise.all(sizeProfiles.map(profile => buildSizeProfile(root, profile)));
for (const built of builds) {
  test(`${built.profile.id}: retained API bundle works and disposes without browser or Node globals`, async () => {
    const checked = await smokeSizeProfile(built);
    assert(checked.pageUpdates && checked.cleanup);
    if (built.profile.id === 'solid-full') {
      // Node resolves solid-js to its server build; the bundle is the browser one.
      const source = JSON.parse(execFileSync(process.execPath, ['--conditions=browser', '--input-type=module', '-e',
        `console.log(JSON.stringify(Object.keys(await import(${JSON.stringify(new URL('../../dist/index.js', import.meta.url).href)}))))`],
        { encoding: 'utf8' }));
      assert.deepEqual(checked.exports, source.sort(), 'Full profile must cover every current runtime export');
    }
    if (built.profile.id === 'vue-full') {
      const source = await import('@vue-mini/core');
      assert.deepEqual(checked.exports, Object.keys(source).sort());
    }
  });
}

test('size provenance covers emitted dependency code and the manifests used to resolve it', async () => {
  const files = await sizeInputFiles(root, builds);
  for (const required of ['src/index.ts', 'src/list.ts', 'src/runtime.ts', 'package-lock.json',
    'node_modules/@solidjs/signals/package.json', 'node_modules/@vue-mini/core/package.json',
    'node_modules/@vue/reactivity/package.json']) assert(files.includes(required), required);
  for (const built of builds) {
    assert(Object.keys(built.metafile.inputs).every(file => file === '<stdin>' || files.includes(file)));
    assert.equal(Object.values(built.metafile.outputs).some(output => output.imports.length), false, 'No external imports');
  }
});

test('bundling basic page/component APIs excludes unused list projection while list APIs retain it', () => {
  for (const built of builds.filter(item => item.profile.framework === 'solid')) {
    const modules = Object.values(built.metafile.outputs)[0].inputs;
    assert(modules['src/list-binding.ts'].bytesInOutput > 0);
    if (built.profile.id === 'solid-basic') assert.equal(modules['src/list.ts']?.bytesInOutput ?? 0, 0);
    else assert(modules['src/list.ts'].bytesInOutput > 0);
  }
});
