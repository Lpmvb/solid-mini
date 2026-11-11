import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { buildInspectorConsumerProject } from './build-inspector-consumers.mjs';
import { hashFiles } from './shared/evidence.mjs';
import { sealWeChatProject } from './shared/wechat-evidence.mjs';

export async function buildInspectorRecordReplayProject(project) {
  await buildInspectorConsumerProject(project, { legacy: true });
  const manifest = JSON.parse(await readFile(path.join(project, 'benchmark-build.json')));
  const page = path.join(project, 'miniprogram/pages/flat-local');
  await writeFile(path.join(page, 'index.wxml'), '<view id="record-tap" bindtap="recordTap">taps:{{tapCount}}</view>\n<input id="record-input" value="{{inputValue}}" bindinput="recordInput"/>\n<view id="record-value">{{inputValue}}</view>\n');
  await writeFile(path.join(page, 'index.js'), `Page({
    data:{tapCount:0,inputValue:''},
    onReady(){this.__renderReady=true},
    recordTap(e){this.recordCommit(e,{tapCount:this.data.tapCount+1})},
    recordInput(e){this.recordCommit(e,{inputValue:e.detail.value})},
    recordCommit(e,patch){
      const jobs=this.__recordJobs||(this.__recordJobs=[]),id=jobs.length;
      jobs.push({id,state:'pending',type:e.type,target:e.target.id,patch});
      this.setData(patch,()=>{jobs[id].state='complete'});
    },
    recordStatus(){return {jobs:this.__recordJobs||[],data:this.data}}
  });\n`);
  await sealWeChatProject(process.cwd(), project, { ...manifest.inputs,
    ...await hashFiles(process.cwd(), ['benchmarks/build-inspector-record-replay.mjs']) });
}
