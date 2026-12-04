import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = new URL('../', import.meta.url);
const read = relative => readFileSync(new URL(relative, root), 'utf8');
const pkg = JSON.parse(read('package.json'));

const exact = value => typeof value === 'string' && !/[\^~*x<> ]|\b(latest|next)\b/.test(value);

test('runtime pins and package boundaries stay exact', () => {
  assert.equal(pkg.private, true);
  assert.equal(pkg.engines.node, '>=22.12.0');
  for (const [name, version] of Object.entries({ ...pkg.dependencies, ...pkg.devDependencies })) {
    assert.equal(exact(version), true, `${name}@${version}`);
  }
  assert.equal(pkg.dependencies['solid-js'], '2.0.4');
  assert.equal(pkg.dependencies['@solidjs/signals'], '2.0.4');
  assert.equal(pkg.devDependencies.typescript, '7.0.2');
  assert.equal(pkg.dependencies['typescript-compiler'], 'npm:typescript@6.0.3');
  assert.equal(pkg.dependencies.esbuild, '0.28.2');
  for (const name of ['@vue-mini/core', 'miniprogram-automator']) {
    assert.equal(pkg.dependencies?.[name], undefined, name);
    assert.equal(typeof pkg.devDependencies[name], 'string', name);
  }
  for (const name of Object.keys(pkg.dependencies)) {
    assert.equal(/dom|react|vue/i.test(name), false, name);
  }
  assert.deepEqual(pkg.files, ['dist', 'src', 'compiler', 'README.md', 'docs']);
  assert.equal(pkg.exports['./compiler'], './compiler/index.mjs');
  assert.equal(JSON.stringify(pkg.exports).includes('benchmarks'), false);
});

test('the test script checks both runtime conditions', () => {
  assert.match(pkg.scripts.test, /npm run build && node --conditions=development --test tests\/\*\.test\.mjs && node --test tests\/\*\.test\.mjs/);
});

test('the public entry does not export experimental list prototypes', () => {
  const entry = read('src/index.ts');
  for (const name of ['createBatchList', 'column-list', 'window-list', 'batch-list']) {
    assert.equal(entry.includes(name), false, name);
  }
  const experimental = readdirSync(new URL('benchmarks/experimental', root));
  assert.ok(experimental.includes('batch-list.mjs'));
  assert.ok(experimental.includes('column-list.mjs'));
  assert.ok(experimental.includes('window-list.mjs'));
});

test('the compiler parses with the TypeScript 6 alias, not the typecheck package', () => {
  for (const file of ['compiler/index.mjs', 'compiler/runtime-usage.mjs']) {
    assert.match(read(file), /from 'typescript-compiler'/);
    assert.equal(read(file).includes("from 'typescript'"), false, file);
  }
  const compilerPkg = JSON.parse(readFileSync(require.resolve('typescript-compiler/package.json'), 'utf8'));
  assert.equal(compilerPkg.version, '6.0.3');
});

test('deep walks go through trackDeep, and the vendor defines performance.now', () => {
  const binding = read('src/binding.ts');
  assert.match(binding, /export function trackDeep<T>\(value: T\): T \{\s*return value === undefined \? value : deep\(value\);\s*\}/);
  for (const file of ['src/runtime.ts', 'src/list.ts', 'src/renderer.ts', 'src/bridge.ts', 'src/json.ts', 'src/solid.ts']) {
    const calls = read(file).split('\n').filter(line => {
      const code = line.replace(/\/\/.*$/, '').trim();
      return code.includes('deep(');
    });
    assert.deepEqual(calls, [], file);
  }
  assert.match(read('compiler/index.mjs'), /typeof performance === "undefined" \? \{ now: function\(\) \{ return Date\.now\(\); \} \}/);
});
