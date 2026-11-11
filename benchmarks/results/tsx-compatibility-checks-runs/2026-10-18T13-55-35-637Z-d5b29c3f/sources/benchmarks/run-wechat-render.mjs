import automator from 'miniprogram-automator';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { buildRenderProject, renderFrameworks } from './build-wechat-render.mjs';
import { bounded, navigate, current, call } from './wechat-appservice.mjs';
import { initialState, mutate } from './shared/workloads.mjs';
import { completeRun, failRun, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';
import { prepareWeChatProject, verifyWeChatBuild } from './shared/wechat-evidence.mjs';
const bench = fileURLToPath(new URL('./', import.meta.url));
const root = path.dirname(bench.slice(0,-1));
const run = runPaths(root, 'wechat-render');
await reserveRun(run);
const output = run.results;
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const sourceFiles = ['src/runtime.ts','src/index.ts','src/list.ts','src/bridge.ts','src/json.ts','package.json','package-lock.json',
  'benchmarks/shared/evidence.mjs','benchmarks/shared/wechat-evidence.mjs',
  'benchmarks/wechat-appservice.mjs','benchmarks/wechat-render-driver.mjs','benchmarks/build-wechat-render.mjs',
  'benchmarks/run-wechat-render.mjs','benchmarks/shared/workloads.mjs',
  ...renderFrameworks.map(f => `benchmarks/adapters/${f}.mjs`),
  'benchmarks/adapters/solid-columns-component.mjs','benchmarks/adapters/native-columns-component.mjs',
  'benchmarks/experimental/record-projection.mjs',
  ...['page','coupon'].flatMap(name => ['wxml','wxss'].map(suffix => `benchmarks/templates/${name}.${suffix}`))];
const hashFiles = async files => Object.fromEntries(await Promise.all(files.map(async name => [name,hash(await readFile(path.join(root,name)))])));
const hashes = await hashFiles(sourceFiles);
const projectEvidence = await prepareWeChatProject(root, run, buildRenderProject);
const { project, bundleHashes } = projectEvidence;
console.log(`WeChat project: ${project}\nRun: ${path.relative(root, output)}`);
let mini;
const result = { runId: run.id, projectEvidence, generatedAt: new Date().toISOString(), state: 'running', layer: 'WeChat DevTools real WXML renderer; simulator, not physical device',
  methodology: { channel:'SDK MiniProgram.evaluate / App.callFunction, no Page.* RPC',
    renderer:'Native selector queries inside actual components: all seven fields, amount node, selected state, count, branch, positive layout; screenshots checked separately',
    timing:'Start before business mutation to last tracked native callback; two quiet timer/nextTick turns recorded separately; JSON byte accounting is instrumentation shared by all pages',
    reset:'Fixture installation and rendered-state checks outside timed update',
    experimentalScope:'Fixed-size row projection and columns only; columns use separate amount property and adapted WXML; original production runtime unchanged',
    performance:'One warmup, three samples per scenario/framework; framework order rotated each round; no outlier removal' },
  hashes, bundleHashes, correctness:[], measurements:[], screenshots:[], exceptions:[] };

function check(snapshot, expected, selected = false) {
  assert.deepEqual(snapshot.model, expected, 'AppService final model');
  const rows = expected.show2 ? expected.listData2 : expected.listData;
  assert.equal(snapshot.summary?.dataset.count, rows.length, 'Rendered count');
  assert.equal(snapshot.summary.dataset.branch, expected.show2 ? 'background' : 'foreground', 'Rendered conditional branch');
  assert.equal(snapshot.cards.length, rows.length, 'Rendered component count');
  for (let i=0;i<rows.length;i++) {
    const {card,number}=snapshot.cards[i];
    assert(card?.width>0 && card?.height>0, `Row ${i} layout`);
    assert(number?.width>0 && number?.height>0, `Row ${i} amount layout`);
    for (const field of ['id','type','city','limit','valid','date']) assert.deepEqual(card.dataset[field],rows[i][field],`Rendered row ${i}/${field}`);
    assert.equal(number.dataset.amount,rows[i].amount,`Rendered row ${i}/amount`);
    assert.equal(card.dataset.selected,selected && i===0,`Rendered row ${i}/selected`);
  }
  assert.equal(snapshot.stats.pending,0,'All native callbacks completed');
}
async function verify(framework, step, expected, selected=false) {
  const snapshot=await call(mini,'renderSnapshot'); check(snapshot,expected,selected);
  result.correctness.push({framework,step,rows:snapshot.cards.length,branch:snapshot.summary.dataset.branch,
    modelVerified:true,renderedFieldsVerified:true,layoutVerified:true,callbacksCompleted:true});
  return snapshot;
}
async function screenshot(framework,step) {
  await bounded(mini.pageScrollTo(0),'scroll to first coupon');
  const name=`${framework}-${step}.png`;
  await bounded(mini.screenshot({path:path.join(output,name)}),'simulator screenshot');
  result.screenshots.push({framework,step,file:name,sha256:hash(await readFile(path.join(output,name)))});
}
async function save() {
  await writeFile(path.join(output, result.state === 'running' ? 'progress.json' : 'results.json'),
    JSON.stringify(result,null,2)+'\n', result.state === 'running' ? {} : { flag: 'wx' });
}
try {
  mini = process.env.WECHAT_CONNECT==='1'
    ? await bounded(automator.connect({wsEndpoint:`ws://127.0.0.1:${Number(process.env.WECHAT_RENDER_PORT??9441)}`}), 'Connect to DevTools')
    : await bounded(automator.launch({cliPath:'/Applications/wechatwebdevtools.app/Contents/MacOS/cli',projectPath:project,
      trustProject:true,port:Number(process.env.WECHAT_RENDER_PORT??9441),timeout:45000}), 'Launch DevTools', 55000);
  if (!mini) throw new Error('DevTools launch returned no connection');
  await verifyWeChatBuild(mini, projectEvidence.buildId, bounded);
  mini.on('exception',event=>result.exceptions.push(event));
  result.environment=await bounded(mini.systemInfo(),'WeChat system info');
  for(const framework of renderFrameworks) {
    console.log(`Render validation: ${framework}`);
    await navigate(mini,`/pages/${framework}/index`);
    const expected=initialState(12,7);
    await call(mini,'renderReset',expected);
    await verify(framework,'initial',expected); await screenshot(framework,'initial');
    await call(mini,'renderStep',{type:'one'}); mutate(expected,{type:'one'});
    await verify(framework,'one',expected); await screenshot(framework,'one');
    assert.equal((await call(mini,'renderToggle')).selected,true);
    await verify(framework,'component-selected',expected,true); await screenshot(framework,'selected');
    if(!framework.startsWith('native-path')) {
      await call(mini,'renderStep',{type:'all'}); mutate(expected,{type:'all'});
      await verify(framework,'all',expected,true);
      await call(mini,'renderStep',{type:'tab'}); mutate(expected,{type:'tab'});
      await verify(framework,'background',expected);
      assert.equal((await call(mini,'renderToggle')).selected,false,'Invalid coupon cannot select');
      await verify(framework,'invalid-click',expected); await screenshot(framework,'background');
      await call(mini,'renderStep',{type:'tab'}); mutate(expected,{type:'tab'});
      await verify(framework,'foreground-remount',expected);
    }
    if(['native','vue','solid'].includes(framework)) {
      for(const operation of [{type:'append',count:3},{type:'delete'},{type:'clear'}]) {
        await call(mini,'renderStep',operation); mutate(expected,operation);
        await verify(framework,operation.type,expected);
      }
      await screenshot(framework,'empty');
    }
    await save();
  }
  const scenarios=[{id:'one100',n:100,type:'one'},{id:'one1000',n:1000,type:'one'},{id:'all1000',n:1000,type:'all'}];
  for(let round=-1;round<3;round++) {
    const shift=round+1;
    const order=[...renderFrameworks.slice(shift),...renderFrameworks.slice(0,shift)];
    for(const framework of order) {
      await navigate(mini,`/pages/${framework}/index`);
      for(const scenario of scenarios.filter(s=>!framework.startsWith('native-path')||s.type==='one')) {
        console.log(`Render timing: ${framework}, round ${round}, ${scenario.id}`);
        const expected=initialState(scenario.n);
        await call(mini,'renderReset',expected);
        await verify(framework,`setup/${round}/${scenario.id}`,expected);
        const measurement=await call(mini,'renderStep',{type:scenario.type}); mutate(expected,{type:scenario.type});
        await verify(framework,`final/${round}/${scenario.id}`,expected);
        if(round>=0)result.measurements.push({round,id:scenario.id,rows:scenario.n,...measurement});
        await save();
      }
    }
  }
  assert.equal(result.measurements.length,75);
  assert.equal(result.exceptions.length,0,'No AppService exception');
  assert.deepEqual(await hashFiles(sourceFiles),hashes,'Sources unchanged since before compilation');
  await verifyHashes(root,bundleHashes);
  await verifyHashes(root,projectEvidence.buildInputs);
  await verifyHashes(project,projectEvidence.projectHashes);
  result.state='passed'; result.completedAt=new Date().toISOString();
  await save(); completeRun(run); console.log(`WeChat renderer validation passed; saved ${path.relative(root,output)}/results.json`);
} catch(error) {
  result.state='failed';result.error=error.stack??String(error);await save();failRun(run,error);throw error;
} finally { mini?.disconnect(); }
