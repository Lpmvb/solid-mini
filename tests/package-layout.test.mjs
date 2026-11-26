import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const installed = name => JSON.parse(readFileSync(require.resolve(`${name}/package.json`), 'utf8')).version;

test('the compiler can be packed with the source it bundles', () => {
  assert.equal(pkg.private, true);
  for (const entry of ['dist', 'src', 'compiler']) assert.ok(pkg.files.includes(entry), entry);
  assert.equal(pkg.dependencies['solid-js'], pkg.dependencies['@solidjs/signals']);
  assert.equal(installed('solid-js'), pkg.dependencies['solid-js']);
  assert.equal(installed('@solidjs/signals'), pkg.dependencies['@solidjs/signals']);
  for (const name of ['esbuild', 'typescript-compiler']) {
    assert.equal(typeof pkg.dependencies[name], 'string', name);
    assert.equal(pkg.devDependencies?.[name], undefined, name);
    require.resolve(name);
  }
});
