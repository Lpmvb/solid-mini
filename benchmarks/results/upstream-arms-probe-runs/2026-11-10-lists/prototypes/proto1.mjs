// Hand-made single-factor arms on top of a built project: node proto1.mjs <src> <out>
import { cp, rm, readFile, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
const [src, out] = process.argv.slice(2);
await rm(out, { recursive: true, force: true });
await cp(src, out, { recursive: true });
const m = out + '/miniprogram/';
const read = f => readFile(m + f, 'utf8'), write = (f, s) => writeFile(m + f, s);
const meta = JSON.parse(await readFile(out + '/benchmark-build.json', 'utf8'));
const id = randomUUID();
for (const f of ['app.js']) await write(f, (await read(f)).replaceAll(meta.buildId, id));
meta.buildId = id; await writeFile(out + '/benchmark-build.json', JSON.stringify(meta));
const app = JSON.parse(await read('app.json'));
const nativeJs = await read('pages/native/index.js'), nativeWxml = await read('pages/native/index.wxml');
const head = nativeJs.slice(0, nativeJs.indexOf('Page({'));
const ord = updateAll => head + `Page({data:{order:[],rows:[],order2:[],rows2:[],show2:!1},onReady(){},
toggleList(){this.setData({show2:!this.data.show2})},
add2Lot(){this._add('2',i(1e3,!0))},add2Lot2(){this._add('2',i(5e3,!0))},add(){this._add('',i(100))},addLot(){this._add('',i(1e3))},
_add(s,items){var d=this.data,rows=d['rows'+s],order=d['order'+s],p={};
 if(!rows.length){p['rows'+s]=items;p['order'+s]=items.map((_,x)=>x)}
 else{var n=rows.length,o=order.slice();items.forEach((r,x)=>{p['rows'+s+'['+(n+x)+']']=r;o.push(n+x)});p['order'+s]=o}
 this.setData(p)},
deleteOne(){var o=this.data.order.slice(),k=o.shift(),p={order:o};if(k!==undefined)p['rows['+k+']']=null;this.setData(p)},
deleteAll(){this.setData({order:[],rows:[]})},
update(){var k=this.data.order[0];if(k!==undefined)this.setData({['rows['+k+'].amount']:this.data.rows[k].amount+1})},
updateAll(){${updateAll}}});`;
const ordWxml = nativeWxml.replaceAll('listData2.length', 'order2.length').replaceAll('listData.length', 'order.length')
  .replace('wx:for="{{ listData }}" wx:key="id" info="{{ item }}"', 'wx:for="{{ order }}" wx:key="*this" info="{{ rows[item] }}"')
  .replace('wx:for="{{ listData2 }}" wx:key="id" info="{{ item }}"', 'wx:for="{{ order2 }}" wx:key="*this" info="{{ rows2[item] }}"');
if (ordWxml === nativeWxml || ordWxml.includes('listData')) throw new Error('wxml rewrite failed');
const pages = {
  'nat-ord': [ord(`var r=this.data.rows;this.data.order.forEach(k=>{r[k].amount++});this.setData({rows:r})`), ordWxml],
  'nat-ordleaf': [ord(`var p={},r=this.data.rows;this.data.order.forEach(k=>{p['rows['+k+'].amount']=r[k].amount+1});this.setData(p)`), ordWxml],
  'nat-leaf': [nativeJs.replace(/update\(\)\{.*\}\}\);\s*$/s, `update(){var t=this.data.listData;t[0]&&this.setData({'listData[0].amount':t[0].amount+1})},updateAll(){var p={};this.data.listData.forEach((a,x)=>{p['listData['+x+'].amount']=a.amount+1});this.setData(p)}});`), nativeWxml],
};
if (pages['nat-leaf'][0] === nativeJs) throw new Error('js rewrite failed');
for (const [name, [js, wxml]] of Object.entries(pages)) {
  await cp(m + 'pages/native', m + 'pages/' + name, { recursive: true });
  await write(`pages/${name}/index.js`, js); await write(`pages/${name}/index.wxml`, wxml);
  app.pages.push(`pages/${name}/index`);
}
// TSX component variants
const cw = await read('components/solid-tsx/index.wxml');
const lines = cw.split('\n').filter(Boolean);
const root = lines.at(-1);
const plain = root.replace(/__sm\.n\d+ \? __sm\.n\d+\.v : \(\(('coupon '.*?)\)\)\}\}"/, (_, e) => e + '}}"')
  .replace(/__sm\.n\d+ \? __sm\.n\d+\.v : \((info\.\w+) === true .*?\)\)\)\}\}/g, (_, e) => e + '}}');
if (plain.includes('__sm.')) throw new Error('plain rewrite failed: ' + plain.slice(0, 300));
const variants = { 'tsx-plain': [...lines.slice(0, -1), plain].join('\n'), 'tsx-trim': root };
for (const [name, wxml] of Object.entries(variants)) {
  await cp(m + 'pages/solid-tsx', m + 'pages/' + name, { recursive: true });
  await cp(m + 'components/solid-tsx', m + 'components/' + name, { recursive: true });
  await write(`components/${name}/index.wxml`, wxml);
  const json = JSON.parse(await read(`pages/${name}/index.json`));
  json.usingComponents['coupon-card'] = `/components/${name}/index`;
  await write(`pages/${name}/index.json`, JSON.stringify(json));
  app.pages.push(`pages/${name}/index`);
}
await write('app.json', JSON.stringify(app));
console.log(id); console.log(plain.slice(0, 400));
