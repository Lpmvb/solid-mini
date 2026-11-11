// Component text expression forms on the keyed-list build: node proto5.mjs <src> <out>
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
const cw = (await read('components/solid-tsx/index.wxml')).split('\n').filter(Boolean);
const root = cw.at(-1);
const form = (attr, text) => root.replace(/\{\{(__sm\.n\d+) \? __sm\.n\d+\.v : \(\(('coupon '.*?)\)\)\}\}"/, (_, n, e) => `{{${attr(n, e)}}}"`)
  .replace(/\{\{(__sm\.n\d+) \? __sm\.n\d+\.v : \(((info\.\w+) === true .*?\)\))\)\}\}/g, (_, n, full, x) => `{{${text(n, x, full)}}}`);
const variants = {
  'tsx-plain': form((n, e) => e, (n, x) => x),
  'tsx-norm': form((n, e) => e, (n, x, full) => full),
  'tsx-guard': form((n, e) => `${n} ? ${n}.v : (${e})`, (n, x) => `${n} ? ${n}.v : ${x}`),
  'tsx-wxs': '<wxs module="t">module.exports = function(o, x) { return o ? o.v : x === true || x === false || x == null ? "" : x; };</wxs>'
    + form((n, e) => `${n} ? ${n}.v : (${e})`, (n, x) => `t(${n}, ${x})`),
};
for (const [name, wxml] of Object.entries(variants)) {
  if (wxml === root) throw new Error('rewrite failed ' + name);
  await cp(m + 'pages/solid-tsx', m + 'pages/' + name, { recursive: true });
  await cp(m + 'components/solid-tsx', m + 'components/' + name, { recursive: true });
  await write(`components/${name}/index.wxml`, [...cw.slice(0, -1), wxml].join('\n'));
  const json = JSON.parse(await read(`pages/${name}/index.json`));
  json.usingComponents['coupon-card'] = `/components/${name}/index`;
  await write(`pages/${name}/index.json`, JSON.stringify(json));
  app.pages.push(`pages/${name}/index`);
  console.log(name, wxml.slice(0, 330));
}
await write('app.json', JSON.stringify(app));
