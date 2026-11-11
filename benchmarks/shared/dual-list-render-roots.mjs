import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { hashFiles } from './evidence.mjs';

export const dualListSurfaceInputs = [
  'benchmarks/shared/dual-list-render-roots.mjs',
  'benchmarks/wechat/component/dual-list-panel.wxml',
  'benchmarks/wechat/component/list-row-surface.js',
  'benchmarks/wechat/component/list-panel.wxml',
];

// Keep the sealed business/runtime bundle and its 600-poll callback fence.
// Only the native render roots and the selectors' component scopes change.
export async function splitDualListRenderRoots(root, project, originalHashes) {
  const panel = path.join(project, 'miniprogram/components/panel');
  const source = await readFile(path.join(panel, 'index.js'), 'utf8');
  const query = 'new Promise(d=>e.createSelectorQuery().selectAll(".panel-row").fields({dataset:!0,size:!0}).selectAll(".mirror-row").fields({dataset:!0,size:!0}).selectAll(".panel-high").fields({dataset:!0,size:!0}).selectAll(".panel-low").fields({dataset:!0,size:!0}).exec(d))';
  assert.equal(source.split(query).length, 2, 'Pin the actual historical query expression');
  const replacement = 'Promise.all(["#primary","#mirror"].map(id=>e.selectComponent(id).listSurfaceWitness()))';
  const changed = source.replace(query, replacement).replace('nodes:h,trace:u',
    'nodes:h[0].nodes.map((rows,i)=>rows.concat(h[1].nodes[i])),surfaces:h.map(surface=>surface.data),trace:u');
  assert.notEqual(source, changed);
  assert.equal(changed.replace(replacement, query).replace(
    'nodes:h[0].nodes.map((rows,i)=>rows.concat(h[1].nodes[i])),surfaces:h.map(surface=>surface.data),trace:u',
    'nodes:h,trace:u'), source, 'No changes to business logic, bridge, callbacks or timeout');
  await writeFile(path.join(panel, 'index.js'), changed);
  await writeFile(path.join(panel, 'index.wxml'), await readFile(path.join(root, dualListSurfaceInputs[1])));
  await writeFile(path.join(panel, 'index.json'), JSON.stringify({ component: true,
    usingComponents: { 'list-rows': '../row-surface/index' } }));
  const surface = path.join(project, 'miniprogram/components/row-surface');
  await mkdir(surface);
  await writeFile(path.join(surface, 'index.js'), await readFile(path.join(root, dualListSurfaceInputs[2])));
  await writeFile(path.join(surface, 'index.json'), '{"component":true}');
  const template = await readFile(path.join(root, dualListSurfaceInputs[3]), 'utf8');
  assert(template.includes('wx:if="{{!mirrored}}"'));
  await writeFile(path.join(surface, 'index.wxml'), template.replace('<view>{{title}}</view>\n', '')
    .replace('wx:for="{{items}}"', 'wx:for="{{rows}}"').replace('wx:for="{{mirror}}"', 'wx:for="{{rows}}"'));
  await writeFile(path.join(surface, 'index.wxss'), await readFile(path.join(panel, 'index.wxss')));
  const added = ['js', 'json', 'wxml', 'wxss'].map(ext => `miniprogram/components/row-surface/index.${ext}`);
  const hashes = await hashFiles(project, [...Object.keys(originalHashes), ...added]);
  const changedFiles = Object.keys(originalHashes).filter(file => hashes[file] !== originalHashes[file]);
  assert.deepEqual(changedFiles.sort(), ['js', 'json', 'wxml'].map(ext => `miniprogram/components/panel/index.${ext}`).sort());
  return { hashes, changedFiles, added,
    limits: 'Historical business/runtime bytes, parent-owned lists, shared bridge and callback fence retained. Two native child render roots replace the monolithic WXML; witnesses explicitly use each child scope. This is an architecture variant, not a byte-identical rerun or a performance sample.' };
}
