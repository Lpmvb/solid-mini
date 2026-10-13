import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
const root = process.cwd();
const load = file => import(pathToFileURL(path.join(root, file)));
const { default: automator } = await import('miniprogram-automator');
const { buildDensityProject } = await load('benchmarks/build-wechat-density.mjs');
const { reserveRun, runPaths, completeRun, failRun, hashFiles, verifyHashes } = await load('benchmarks/shared/evidence.mjs');
const { sealWeChatProject, prepareWeChatProject, verifyWeChatBuild } = await load('benchmarks/shared/wechat-evidence.mjs');
const { bounded, current, navigate, call } = await load('benchmarks/wechat-appservice.mjs');
const run = runPaths(root, 'wechat-startup');
await reserveRun(run);
await writeFile(path.join(run.results, 'diagnose.mjs'), await readFile(fileURLToPath(import.meta.url)), { flag: 'wx' });
const diagnosticHash = await hashFiles(root, [path.relative(root, path.join(run.results, 'diagnose.mjs'))]);
const projectEvidence = await prepareWeChatProject(root, run, async project => {
  await buildDensityProject(project);
  const manifest = JSON.parse(await readFile(path.join(project, 'benchmark-build.json')));
  const app = JSON.parse(await readFile(path.join(project, 'miniprogram/app.json')));
  app.pages.unshift('pages/startup/index');
  const dir = path.join(project, 'miniprogram/pages/startup');
  await mkdir(dir);
  await writeFile(path.join(project, 'miniprogram/app.json'), JSON.stringify(app));
  await writeFile(path.join(dir, 'index.js'), 'Page({data:{ok:true},onReady(){this.__renderReady=true},ping(){return "pong"}});');
  await writeFile(path.join(dir, 'index.json'), '{}');
  await writeFile(path.join(dir, 'index.wxml'), '<view id="control" data-ok="{{ok}}">Density startup control: {{ok}}</view>');
  await sealWeChatProject(root, project, { ...manifest.inputs, ...diagnosticHash });
});
const result = { runId: run.id, generatedAt: new Date().toISOString(), state: 'running',
  purpose: 'Native landing page plus all unchanged density bundles; diagnose startup, not a performance measurement',
  projectEvidence, hashes: { ...projectEvidence.buildInputs, ...diagnosticHash }, bundleHashes: projectEvidence.bundleHashes, steps: [], exceptions: [] };
console.log(`Project: ${projectEvidence.project}\nRun: ${run.id}`);
let mini;
const step = async (name, fn) => {
  const started = Date.now();
  try { const value = await fn(); result.steps.push({ name, state: 'passed', elapsedMs: Date.now() - started, value }); return value; }
  catch (error) { result.steps.push({ name, state: 'failed', elapsedMs: Date.now() - started, error: error.message }); throw error; }
};
try {
  mini = await step('connect', () => process.env.WECHAT_CONNECT === '1'
    ? bounded(automator.connect({ wsEndpoint: 'ws://127.0.0.1:9446' }), 'Connect startup control')
    : bounded(automator.launch({
    cliPath: '/Applications/wechatwebdevtools.app/Contents/MacOS/cli', projectPath: projectEvidence.project,
    trustProject: true, port: 9446, timeout: 45000 }), 'Launch startup control', 55000));
  delete result.steps[0].value;
  mini.on('exception', event => result.exceptions.push(event));
  await step('live-build', () => verifyWeChatBuild(mini, projectEvidence.buildId, bounded));
  await step('native-ping', async () => {
    const page = await current(mini); assert.equal(page.route, 'pages/startup/index');
    assert.equal(page.data.ok, true); assert.equal(await call(mini, 'ping'), 'pong'); return page.route;
  });
  await step('native-wxml', () => bounded(mini.evaluate(() => new Promise(resolve => {
    getCurrentPages().slice(-1)[0].createSelectorQuery().select('#control').fields({ dataset: true, size: true }).exec(resolve);
  })), 'Native node'));
  await step('public-loop-navigation', () => navigate(mini, '/pages/public-loop/index'));
  await step('density-driver', async () => {
    const rows = [{id:1,type:'test',city:'test',limit:0,amount:1,valid:true,date:'2026-10-14'}];
    await call(mini, 'densityReset', rows); const update = await call(mini, 'densityStep', 1);
    assert.equal(update.calls, 1); assert.equal(update.pending, 0);
    return { update, snapshot: await call(mini, 'densitySnapshot') };
  });
  await verifyHashes(root, { ...projectEvidence.buildInputs, ...projectEvidence.bundleHashes });
  result.state = 'passed'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); }
finally { mini?.disconnect(); }
await writeFile(path.join(run.results, 'startup.json'), JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ runId: run.id, state: result.state, steps: result.steps.map(({name,state,error}) => ({name,state,error})) }));
process.exit(result.state === 'passed' ? 0 : 1);
