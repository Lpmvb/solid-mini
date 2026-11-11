// Page/component crosses: node proto2.mjs <src> <out>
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
const page = async (name, from, component) => {
  await cp(m + 'pages/' + from, m + 'pages/' + name, { recursive: true });
  const json = JSON.parse(await read(`pages/${name}/index.json`));
  json.usingComponents['coupon-card'] = `/components/${component}/index`;
  await write(`pages/${name}/index.json`, JSON.stringify(json));
  app.pages.push(`pages/${name}/index`);
};
await page('x-vp-tc', 'vue', 'solid-tsx');
await page('x-tp-vc', 'solid-tsx', 'vue');
await page('x-tp-nc', 'solid-tsx', 'native');
await page('x-np-tc', 'native', 'solid-tsx');
// TSX component without the recursive helper dependency
await cp(m + 'components/solid-tsx', m + 'components/tsx-nouse', { recursive: true });
await write('components/tsx-nouse/index.wxml', (await read('components/solid-tsx/index.wxml')).split('\n').filter(Boolean).at(-1));
await write('components/tsx-nouse/index.json', '{"component":true}');
await page('tsx-nouse', 'solid-tsx', 'tsx-nouse');
await write('app.json', JSON.stringify(app));
