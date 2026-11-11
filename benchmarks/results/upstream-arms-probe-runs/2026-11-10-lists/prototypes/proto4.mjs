// Component-side factors on the keyed-list build: node proto4.mjs <src> <out>
import { cp, rm, readFile, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
const [src, out] = process.argv.slice(2);
await rm(out, { recursive: true, force: true });
await cp(src, out, { recursive: true });
const m = out + '/miniprogram/';
const read = f => readFile(m + f, 'utf8'), write = (f, s) => writeFile(m + f, s);
const meta = JSON.parse(await readFile(out + '/benchmark-build.json', 'utf8'));
const id = randomUUID();
await write('app.js', (await read('app.js')).replaceAll(meta.buildId, id));
meta.buildId = id; await writeFile(out + '/benchmark-build.json', JSON.stringify(meta));
const app = JSON.parse(await read('app.json'));
const vendor = await read('vendor/solid-mini.js');
const stripped = vendor.replace(/observers:n\.length\?\{.*?\}\}:\{\},/, 'observers:{},');
if (stripped === vendor) throw new Error('observer not found');
await write('vendor/solid-mini-noobs.js', stripped);
const cw = (await read('components/solid-tsx/index.wxml')).split('\n').filter(Boolean);
const root = cw.at(-1);
const plain = root.replace(/__sm\.n\d+ \? __sm\.n\d+\.v : \(\(('coupon '.*?)\)\)\}\}"/, (_, e) => e + '}}"')
  .replace(/__sm\.n\d+ \? __sm\.n\d+\.v : \((info\.\w+) === true .*?\)\)\)\}\}/g, (_, e) => e + '}}');
if (plain.includes('__sm.')) throw new Error('plain rewrite failed');
const js = await read('components/solid-tsx/index.js');
const variants = { 'tsx-plain': [plain, js], 'tsx-noobs': [root, js.replaceAll('vendor/solid-mini.js', 'vendor/solid-mini-noobs.js')],
  'tsx-plain-noobs': [plain, js.replaceAll('vendor/solid-mini.js', 'vendor/solid-mini-noobs.js')] };
for (const [name, [wxml, code]] of Object.entries(variants)) {
  await cp(m + 'pages/solid-tsx', m + 'pages/' + name, { recursive: true });
  await cp(m + 'components/solid-tsx', m + 'components/' + name, { recursive: true });
  await write(`components/${name}/index.wxml`, [...cw.slice(0, -1), wxml].join('\n'));
  await write(`components/${name}/index.js`, code);
  const json = JSON.parse(await read(`pages/${name}/index.json`));
  json.usingComponents['coupon-card'] = `/components/${name}/index`;
  await write(`pages/${name}/index.json`, JSON.stringify(json));
  app.pages.push(`pages/${name}/index`);
}
await write('app.json', JSON.stringify(app));
