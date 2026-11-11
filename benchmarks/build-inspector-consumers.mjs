import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { build } from 'esbuild';
import { buildColumnComponentProject } from './build-wechat-column-component.mjs';
import { hashFiles } from './shared/evidence.mjs';
import { sealWeChatProject } from './shared/wechat-evidence.mjs';

export async function buildInspectorConsumerProject(project, { legacy = false, publicRuntime = false, timings = false } = {}) {
  await buildColumnComponentProject(project, legacy ? {} : { componentFramework: 'glass-easel',
    glassEaselWebview: true, pageGlassEaselWebview: true, lazyCodeLoading: 'requiredComponents' });
  const manifest = JSON.parse(await readFile(path.join(project, 'benchmark-build.json')));
  const page = path.join(project, 'miniprogram/pages/flat-local');
  await writeFile(path.join(page, 'index.json'), JSON.stringify({ ...(!legacy && { glassEaselWebview: true }),
    enablePullDownRefresh: true, backgroundTextStyle: 'dark', backgroundColor: '#ffffff' }));
  await writeFile(path.join(page, 'index.wxml'), '<view id="consumer-style" class="{{tone}}" style="color:{{color}};width:{{width}}px;height:24px">{{label}}</view>\n<view wx:if="{{visible}}" id="consumer-conditional">{{label}}</view>\n<view wx:for="{{rows}}" wx:key="id" class="window-row row-{{item.id}}" data-key="{{item.id}}" style="height:{{item.height}}px;color:{{item.color}}">{{item.text}}</view>\n');
  await writeFile(path.join(page, 'index.wxss'), '.warm{background-color:rgb(240,220,200)}.cool{background-color:rgb(200,220,240)}\n');
  await writeFile(path.join(page, 'index.js'), `Page({
    data:{label:'initial',tone:'warm',color:'#123456',width:80,visible:true,rows:[]},
    onReady(){this.__renderReady=true},
    consumerApply(patch){
      const jobs=this.__consumerJobs||(this.__consumerJobs=[]),id=jobs.length;
      jobs.push({id,state:'submitted'});
      setTimeout(()=>{jobs[id].state='pending';this.setData(patch,()=>{jobs[id].state='complete'})},0);
      return id;
    },
    consumerStatus(id){return this.__consumerJobs?.[id]},
    onPullDownRefresh(){this.__consumerPulls=(this.__consumerPulls||0)+1}
  });\n`);
  if (publicRuntime) await build({ bundle: true, minify: true, platform: 'neutral', conditions: ['default'],
    target: 'es2020', format: 'cjs', define: { 'process.env.NODE_ENV': '"production"' },
    banner: { js: 'var queueMicrotask = typeof queueMicrotask === "function" ? queueMicrotask : function(fn) { Promise.resolve().then(fn); };' },
    stdin: { contents: `import {registerInspectorPublicConsumer} from './benchmarks/wechat/inspector-public-consumer.mjs';registerInspectorPublicConsumer({timings:${timings === true}});`,
      resolveDir: process.cwd(), loader: 'js' }, outfile: path.join(page, 'index.js') });
  await sealWeChatProject(process.cwd(), project, { ...manifest.inputs,
    ...await hashFiles(process.cwd(), ['benchmarks/build-inspector-consumers.mjs',
      ...(publicRuntime ? ['benchmarks/wechat/inspector-public-consumer.mjs'] : [])]) });
}
