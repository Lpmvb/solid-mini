import { build } from 'esbuild';
import { readdir, mkdir, copyFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const source = path.join(root, 'examples/counter/src');
const output = path.join(root, 'examples/counter/miniprogram');
await rm(output, { recursive: true, force: true });
await mkdir(path.join(output, 'vendor'), { recursive: true });
// One shared reactive engine across all pages and components.
const vendor = path.join(output, 'vendor/solid-mini.js');
await build({
  entryPoints: [path.join(root, 'src/index.ts')], outfile: vendor,
  bundle: true, format: 'cjs', platform: 'neutral', target: 'es2020', minify: true,
  conditions: ['default'],
  banner: { js: 'var queueMicrotask = typeof queueMicrotask === "function" ? queueMicrotask : function(fn) { Promise.resolve().then(fn); };' },
});

async function copyDirectory(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const from = path.join(directory, entry.name);
    if (entry.isDirectory()) { await copyDirectory(from); continue; }
    const relative = path.relative(source, from);
    const to = path.join(output, relative.replace(/\.ts$/, '.js'));
    await mkdir(path.dirname(to), { recursive: true });
    if (!entry.name.endsWith('.ts')) { await copyFile(from, to); continue; }
    let runtimePath = path.relative(path.dirname(to), vendor).split(path.sep).join('/');
    if (!runtimePath.startsWith('.')) runtimePath = `./${runtimePath}`;
    await build({
      entryPoints: [from], outfile: to, bundle: true, format: 'cjs',
      platform: 'neutral', target: 'es2020',
      plugins: [{ name: 'shared-solid-mini', setup(builder) {
        builder.onResolve({ filter: /^solid-mini$/ }, () => ({ path: runtimePath, external: true }));
      } }],
    });
  }
}
await copyDirectory(source);
console.log(`Example generated: ${output}`);
