import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { watch } from 'node:fs';
import { cp, mkdir, mkdtemp, readFile, readdir, realpath, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { buildPage, buildRuntime, runtimeConditions, runtimeModules } from './index.mjs';
import { assertSafeConfigKeys, validateComponentNativeOptions, validatePageSwitches } from './config.mjs';
import { runtimeUsage } from './runtime-usage.mjs';

const manifestName = '.solid-mini-build.json';
const digest = value => createHash('sha256').update(value).digest('hex');
const inside = (parent, child) => child === parent || child.startsWith(parent + path.sep);
const routePattern = /^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)+$/;

async function canonicalPath(filename) {
  try { return await realpath(filename); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return path.join(await canonicalPath(path.dirname(filename)), path.basename(filename));
  }
}

async function files(directory) {
  return (await readdir(directory, { recursive: true, withFileTypes: true }))
    .filter(item => item.isFile()).map(item => path.relative(directory, path.join(item.parentPath, item.name)))
    .sort();
}

function validate(config) {
  assertSafeConfigKeys(config, 'config');
  const { pages = {}, components = {}, app = {} } = config;
  if (!Object.keys(pages).length) throw new Error('Declare at least one page');
  const routes = [...Object.keys(pages), ...Object.keys(components)];
  if (new Set(routes).size !== routes.length) throw new Error('Page and component routes must be distinct');
  for (const route of routes) {
    if (!routePattern.test(route) || route.startsWith('vendor/')) throw new Error(`Invalid route: ${route}`);
  }
  const pageNames = Object.keys(pages);
  const known = new Set(pageNames);
  const listed = app.subPackages ?? app.subpackages;
  let published = { ...app };
  if (listed) {
    if (!Array.isArray(listed) || !listed.length) throw new Error('app.subPackages must list at least one package');
    const packed = new Set();
    const subPackages = listed.map(group => {
      if (!group || typeof group !== 'object' || typeof group.root !== 'string'
        || !/^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*$/.test(group.root)) throw new Error('Invalid subpackage root');
      if (!Array.isArray(group.pages) || !group.pages.length) throw new Error(`Subpackage ${group.root} needs pages`);
      const routes = group.pages.map(page => {
        if (typeof page !== 'string' || !/^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*$/.test(page)) {
          throw new Error(`Invalid subpackage page: ${page}`);
        }
        const route = `${group.root}/${page}`;
        if (!routePattern.test(route) || !known.has(route)) throw new Error(`Unknown subpackage page: ${route}`);
        if (packed.has(route)) throw new Error(`Duplicate subpackage page: ${route}`);
        packed.add(route);
        return page;
      });
      return { ...group, root: group.root, pages: routes };
    });
    const main = app.pages ?? pageNames.filter(route => !packed.has(route));
    if (!Array.isArray(main) || new Set(main).size !== main.length
      || main.some(route => typeof route !== 'string' || !known.has(route) || packed.has(route))
      || main.length + packed.size !== pageNames.length) {
      throw new Error('app.pages and subPackages must list every declared page once');
    }
    published = { ...app, pages: main, subPackages };
    delete published.subpackages;
  } else {
    const order = app.pages ?? pageNames;
    if (!Array.isArray(order) || new Set(order).size !== order.length || order.length !== pageNames.length
      || order.some(route => !known.has(route))) throw new Error('app.pages must list every declared page once');
    published = { ...app, pages: order };
  }
  for (const [route, entry] of Object.entries(pages)) {
    validatePageSwitches(entry, `pages[${JSON.stringify(route)}]`);
  }
  for (const [route, entry] of Object.entries(components)) {
    validateComponentNativeOptions(entry, `components[${JSON.stringify(route)}]`);
  }
  for (const [route, entry] of Object.entries({ ...pages, ...components })) {
    if (!entry || typeof entry.entry !== 'string') throw new Error(`Missing entry: ${route}`);
    const declarations = { ...app.usingComponents, ...entry.config?.usingComponents };
    for (const [tag, target] of Object.entries(declarations)) {
      if (typeof target !== 'string' || !target.startsWith('/') && !target.startsWith('.')) {
        throw new Error(`Only project-local usingComponents are supported: ${route}/${tag}`);
      }
      const resolved = target.startsWith('/') ? target.slice(1) : path.posix.join(path.posix.dirname(route), target);
      if (!Object.hasOwn(components, resolved)) throw new Error(`Unknown native component: ${route} -> ${target}`);
    }
  }
  return { pages, components, app: published };
}

/** Compile in isolation; compilation errors leave the last successful output intact. */
export async function buildApp(config) {
  const root = await realpath(path.resolve(config.root ?? '.'));
  const outdir = await canonicalPath(path.resolve(root, config.outdir ?? 'miniprogram'));
  if (inside(outdir, root)) throw new Error('Output cannot contain the source root');
  const { pages, components, app } = validate(config);
  await mkdir(path.dirname(outdir), { recursive: true });
  const stage = await mkdtemp(path.join(path.dirname(outdir), '.solid-mini-build-'));
  const inputs = new Set();
  const minify = config.minify ?? false, development = config.development ?? false, observe = config.observe ?? false;
  try {
    const runtime = { file: path.join(stage, 'vendor/solid-mini.js'), inputs: [] };
    const jobs = [];
    for (const [kind, declarations] of [['page', pages], ['component', components]]) {
      for (const [route, value] of Object.entries(declarations)) {
        jobs.push((async () => {
          const built = await buildPage({ ...value, entry: path.resolve(root, value.entry),
            outdir: path.join(stage, path.posix.dirname(route)), name: path.posix.basename(route),
            kind, runtime, minify, development, observe,
            config: { ...value.config, usingComponents: { ...app.usingComponents, ...value.config?.usingComponents } } });
          const styleSource = value.style ? path.resolve(root, value.style) : undefined;
          if (styleSource) await cp(styleSource, path.join(stage, route + '.wxss'));
          return { route, built, styleSource };
        })());
      }
    }
    const javascript = [];
    const entries = {};
    const results = await Promise.allSettled(jobs);
    const failed = results.find(result => result.status === 'rejected');
    if (failed) throw failed.reason;
    for (const { route, built, styleSource } of results.map(result => result.value)) {
      for (const file of built.inputs) inputs.add(file);
      if (styleSource) inputs.add(styleSource);
      javascript.push(built.javascript);
      entries[route] = { ...built, javascript: path.join(outdir, route + '.js'),
        wxml: path.join(outdir, route + '.wxml'), runtime: path.join(outdir, 'vendor/solid-mini.js') };
    }
    if (config.appEntry) {
      const entry = path.resolve(root, config.appEntry);
      const result = await build({ entryPoints: [entry], outfile: path.join(stage, 'app.js'), bundle: true,
        format: 'cjs', platform: 'neutral', target: 'es2020', sourcemap: true, minify, metafile: true,
        conditions: runtimeConditions({ development, observe }), plugins: [{
          name: 'solid-mini-app-runtime', setup(builder) {
            builder.onResolve({ filter: /^solid-js\/internal$/ }, () => ({
              errors: [{ text: 'Importing solid-js/internal is not supported in Mini Program entries; use solid-js or solid-mini so all entries share one runtime.' }],
            }));
            builder.onResolve({ filter: runtimeModules },
              () => ({ path: './vendor/solid-mini.js', external: true }));
          },
        }] });
      for (const file of Object.keys(result.metafile.inputs)) inputs.add(path.resolve(file));
      javascript.push(path.join(stage, 'app.js'));
    } else await writeFile(path.join(stage, 'app.js'), 'App({});\n');
    const usage = await Promise.all(javascript.map(file => runtimeUsage(file, runtime.file)));
    Object.assign(runtime, await buildRuntime({ outfile: runtime.file, minify, development, observe,
      exports: usage.every(Boolean) ? [...new Set(usage.flat())].sort() : undefined }));
    for (const file of runtime.inputs) inputs.add(path.resolve(file));
    for (const entry of Object.values(entries)) entry.runtimeInputs = runtime.inputs;
    await writeFile(path.join(stage, 'app.json'), JSON.stringify(app, null, 2) + '\n');
    if (config.style) {
      const source = path.resolve(root, config.style); inputs.add(source);
      await cp(source, path.join(stage, 'app.wxss'));
    }
    const hashes = Object.fromEntries(await Promise.all((await files(stage)).map(async file =>
      [file, digest(await readFile(path.join(stage, file)))])));
    let prior = {};
    try { prior = JSON.parse(await readFile(path.join(outdir, manifestName), 'utf8')).files; }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    if (!prior || typeof prior !== 'object') throw new Error('Invalid build manifest');
    // Do not overwrite hand-edited outputs or delete files not owned by this builder.
    for (const file of new Set([...Object.keys(prior), ...Object.keys(hashes)])) {
      const destination = path.resolve(outdir, file);
      if (!inside(outdir, destination) || destination === outdir) throw new Error('Invalid manifest path');
      try {
        const existing = digest(await readFile(destination));
        if (!Object.hasOwn(prior, file) || existing !== prior[file]) throw new Error(`Output was modified outside the builder: ${file}`);
      } catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
    await mkdir(outdir, { recursive: true });
    for (const file of Object.keys(hashes)) {
      await mkdir(path.dirname(path.join(outdir, file)), { recursive: true });
      await cp(path.join(stage, file), path.join(outdir, file));
    }
    for (const file of Object.keys(prior)) if (!Object.hasOwn(hashes, file)) await rm(path.join(outdir, file), { force: true });
    await writeFile(path.join(outdir, manifestName), JSON.stringify({ files: hashes }, null, 2) + '\n');
    return { outdir, entries, runtime: path.join(outdir, 'vendor/solid-mini.js'),
      runtimeInputs: runtime.inputs, inputs: [...inputs].sort(), files: hashes };
  } finally { await rm(stage, { recursive: true, force: true }); }
}

/** Poll file metadata fingerprints (path, mtime, size) so rename/save and newly imported source files are observed. */
export async function watchApp(configuration, { interval = 250, onBuild = () => {}, onError = console.error } = {}) {
  if (!Number.isFinite(interval) || interval < 25) throw new Error('Watch interval must be at least 25ms');
  const resolve = typeof configuration === 'function' ? configuration : () => configuration;
  let current = await resolve(), closed = false, running, previous;
  const root = await realpath(path.resolve(current.root ?? '.'));
  async function fingerprint() {
    const outdir = await canonicalPath(path.resolve(root, current.outdir ?? 'miniprogram'));
    const hash = createHash('sha256');
    async function scan(directory) {
      for (const item of (await readdir(directory, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
        const filename = path.join(directory, item.name);
        if (inside(outdir, filename) || ['node_modules', '.git', '.agents'].includes(item.name)
          || item.name.startsWith('.solid-mini-build-')) continue;
        if (item.isDirectory()) await scan(filename);
        else if (item.isFile() && /\.(tsx?|[mc]?js|json|wxss)$/.test(item.name)) {
          const info = await stat(filename);
          hash.update(path.relative(root, filename));
          hash.update(String(info.mtimeMs));
          hash.update(String(info.size));
        }
      }
    }
    await scan(root); return hash.digest('hex');
  }
  async function tick(force = false) {
    if (closed || running) return;
    running = (async () => {
      try {
        const signature = await fingerprint();
        if (!force && signature === previous) return;
        previous = signature;
        const next = await resolve();
        if (await realpath(path.resolve(next.root ?? '.')) !== root || await canonicalPath(path.resolve(root, next.outdir ?? 'miniprogram'))
          !== await canonicalPath(path.resolve(root, current.outdir ?? 'miniprogram'))) throw new Error('Restart watch to change root/outdir');
        current = next;
        await onBuild(await buildApp(current));
      } catch (error) { await onError(error); }
    })();
    try { await running; } finally { running = undefined; }
  }
  await tick(true);
  const timer = setInterval(() => { void tick(); }, interval);
  let watcher;
  const ignored = new Set(['node_modules', '.git', '.agents']);
  try {
    watcher = watch(root, { recursive: true }, (_event, filename) => {
      if (filename) {
        const relative = filename.toString();
        const top = relative.split(path.sep)[0];
        if (ignored.has(top) || top.startsWith('.solid-mini-build-')) return;
        const outdir = path.resolve(root, current.outdir ?? 'miniprogram');
        if (inside(outdir, path.resolve(root, relative))) return;
      }
      void tick();
    });
  }
  catch { watcher = undefined; }
  return { async close() { closed = true; clearInterval(timer); watcher?.close(); await running; } };
}
