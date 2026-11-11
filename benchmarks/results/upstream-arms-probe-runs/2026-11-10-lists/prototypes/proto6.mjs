// Observer forms on the keyed-list build: node proto6.mjs <src> <out>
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
const from = 'properties:t,options:e.options,observers:n.length?{[n.map(r=>`${r}.**`).join(",")](){Xe.get(this)?.updateProps?.(this.properties)}}:{},';
if (!vendor.includes(from)) throw new Error('observer not found');
const call = 'Xe.get(this)?.updateProps?.(this.properties)';
const forms = {
  'tsx-noobs': 'properties:t,options:e.options,observers:{},',
  'tsx-emptyobs': 'properties:t,options:e.options,observers:{[n.map(r=>`${r}.**`).join(",")](){}},',
  'tsx-flatobs': `properties:t,options:e.options,observers:{[n.join(",")](){${call}}},`,
  'tsx-propobs': `properties:Object.fromEntries(n.map(r=>[r,{type:t[r],observer(){${call}}}])),options:e.options,observers:{},`,
};
const js = await read('components/solid-tsx/index.js');
for (const [name, to] of Object.entries(forms)) {
  await write(`vendor/${name}.js`, vendor.replace(from, to));
  await cp(m + 'pages/solid-tsx', m + 'pages/' + name, { recursive: true });
  await cp(m + 'components/solid-tsx', m + 'components/' + name, { recursive: true });
  await write(`components/${name}/index.js`, js.replaceAll('vendor/solid-mini.js', `vendor/${name}.js`));
  const json = JSON.parse(await read(`pages/${name}/index.json`));
  json.usingComponents['coupon-card'] = `/components/${name}/index`;
  await write(`pages/${name}/index.json`, JSON.stringify(json));
  app.pages.push(`pages/${name}/index`);
}
await write('app.json', JSON.stringify(app));
