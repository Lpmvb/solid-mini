// Native page with TSX page-shape features added one at a time: node proto3.mjs <src> <out>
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
const nativeJs = await read('pages/native/index.js');
const head = nativeJs.slice(0, nativeJs.indexOf('Page({'));
const buttons = `<view class="controls"><button bind:tap="add">a</button><button bind:tap="deleteAll">b</button><button bind:tap="addLot">c</button><button bind:tap="update">d</button><button bind:tap="updateAll">e</button><button bind:tap="deleteOne">f</button></view>`;
const js = (data, path, get, wrap) => head + `var W=r=>${wrap ? 'r.map(x=>({k:x.id,v0:x}))' : 'r'},R=x=>${wrap ? 'x.v0' : 'x'};
Page({data:${data},onReady(){},_l(){return ${get}},_s(v){this.setData({'${path}':v})},
add(){this._s(this._l().concat(W(i(100))))},addLot(){this._s(this._l().concat(W(i(1e3))))},
deleteOne(){var t=this._l();t.shift();this._s(t)},deleteAll(){this._s([])},
update(){var t=this._l();t[0]&&(R(t[0]).amount++,this._s(t))},updateAll(){var t=this._l();t.forEach(a=>{R(a).amount++});this._s(t)}});`;
const row = (list, wrap, block) => block
  ? `<block wx:for="{{ ${list} }}" wx:key="${wrap ? 'k' : 'id'}"><coupon-card info="{{ ${wrap ? 'item.v0' : 'item'} }}"></coupon-card></block>`
  : `<coupon-card wx:for="{{ ${list} }}" wx:key="${wrap ? 'k' : 'id'}" info="{{ ${wrap ? 'item.v0' : 'item'} }}" />`;
const flat = (list, wrap, block) => `<view>${buttons}<view class="couponList"><view class="title">可用券列表({{ ${list}.length }})</view>${row(list, wrap, block)}</view></view>`;
const tmpl = (wrap, block) => `<template name="r"><view>${buttons}<template is="{{c1.t}}" data="{{...c1}}"/></view></template>
<template name="a"><view class="couponList"><view class="title">可用券列表({{ items.length }})</view>${row('items', wrap, block)}</view></template>
<template is="{{sm.t}}" data="{{...sm}}"/>`;
const nested = `{sm:{t:'r',c1:{t:'a',items:[]}}}`;
const pages = {
  'n-wrap': [js('{listData:[]}', 'listData', 'this.data.listData', true), flat('listData', true, false)],
  'n-block': [js('{listData:[]}', 'listData', 'this.data.listData', false), flat('listData', false, true)],
  'n-nest': [js(nested, 'sm.c1.items', 'this.data.sm.c1.items', false), flat('sm.c1.items', false, false)],
  'n-tmpl': [js(nested, 'sm.c1.items', 'this.data.sm.c1.items', false), tmpl(false, false)],
  'n-tmplwrap': [js(nested, 'sm.c1.items', 'this.data.sm.c1.items', true), tmpl(true, true)],
};
for (const [name, [code, wxml]] of Object.entries(pages)) {
  await cp(m + 'pages/native', m + 'pages/' + name, { recursive: true });
  await write(`pages/${name}/index.js`, code); await write(`pages/${name}/index.wxml`, wxml);
  new Function('Page', 'getApp', code)(() => {}, () => ({}));
  app.pages.push(`pages/${name}/index`);
}
await write('app.json', JSON.stringify(app));
