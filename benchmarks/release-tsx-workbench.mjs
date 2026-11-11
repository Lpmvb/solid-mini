import assert from 'node:assert/strict';
import { cp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import automator from 'miniprogram-automator';
import { bounded } from './wechat-appservice.mjs';
import { runWeChatCli } from './shared/wechat-launch.mjs';
import { requireWeChatCliSuccess } from './shared/wechat-cli-control.mjs';
import { runPaths, reserveRun, hashFiles, verifyHashes, completeRun, failRun } from './shared/evidence.mjs';

const root = process.cwd(), source = path.resolve(process.argv[2]);
const record = JSON.parse(await readFile(source));
const controlArgument = process.argv.find(value => value.startsWith('--control='));
const controlSource = controlArgument ? path.resolve(controlArgument.slice('--control='.length)) : source;
const controlRecord = JSON.parse(await readFile(controlSource));
assert(['passed', 'failed'].includes(record.state));
assert(record.project?.project.startsWith(path.join(root, 'benchmarks/.generated/tsx-workbench/')));
assert(controlRecord.project?.project.startsWith(path.join(root, 'benchmarks/.generated/tsx-workbench/')));
const run = runPaths(root, 'tsx-workbench-release'); await reserveRun(run);
const result = { state: 'running', source, authorization: 'Prior close-all authorization; only this owned, archived workbench fixture.' };
const save = () => writeFile(path.join(run.results, 'release.json'), JSON.stringify(result, null, 2) + '\n');
const alive = pid => { try { process.kill(pid, 0); return true; } catch (e) { if (e.code === 'ESRCH') return false; throw e; } };
let mini;
try {
  result.inputs = await hashFiles(root, [path.relative(root, source), path.relative(root, controlSource), 'benchmarks/release-tsx-workbench.mjs']);
  await cp(source, path.join(run.results, 'source.json'));
  await verifyHashes(record.project.project, record.project.projectHashes);
  await verifyHashes(path.join(path.dirname(source), 'artifacts'), record.project.projectHashes);
  await cp(record.project.project, path.join(run.results, 'project'), { recursive: true, errorOnExist: true });
  await verifyHashes(path.join(run.results, 'project'), record.project.projectHashes);
  result.controlSource = controlSource;
  mini = await bounded(automator.connect({ wsEndpoint: `ws://127.0.0.1:${controlRecord.port}` }), 'Connect owned workbench release');
  assert.equal(await mini.evaluate(() => getApp().__benchmarkBuild), controlRecord.project.buildId);
  result.before = JSON.parse(await mini.evaluate(async () => {
    const call = (service, method, ...args) => top.__global__.__messager__.invoke('RENDERER_PROJECT', '13', service, method, ...args);
    const targets = await call('IProxyService', 'getWebContentsSnapshot');
    for (const target of targets) target.pid = await call('IWebviewManagerServiceMain', 'getProcessId', target.id);
    return JSON.stringify(targets);
  }));
  const matchesProject = target => target.url.startsWith('file:') && new URL(target.url).searchParams.get('projectpath') === record.project.project;
  const current = result.before.find(matchesProject);
  const target = current ?? record.targets?.find(matchesProject);
  assert(target); result.target = target; await save();
  if (current) {
    result.output = requireWeChatCliSuccess(await runWeChatCli(['close', '--project', record.project.project], 'Close archived workbench'));
  } else {
    assert(!alive(target.pid), 'An absent project must also have a retired recorded UI process');
    result.alreadyAbsent = true;
  }
  mini.disconnect(); mini = undefined;
  const deadline = Date.now() + 15000;
  while (alive(target.pid) && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 100));
  assert(!alive(target.pid)); result.uiPidAbsent = true;
  let connection;
  try { connection = await bounded(automator.connect({ wsEndpoint: `ws://127.0.0.1:${record.port}` }), 'Check closed workbench port', 2000); }
  catch { result.automationEndpointClosed = true; }
  finally { connection?.disconnect(); }
  assert(result.automationEndpointClosed);
  result.otherProjectProcesses = result.before.filter(t => t.url.startsWith('file:') && !matchesProject(t) && /electron-project(?:-lite)?\.html/.test(t.url))
    .map(t => ({ id: t.id, pid: t.pid, alive: alive(t.pid) }));
  assert(result.otherProjectProcesses.every(t => t.alive));
  result.state = 'complete'; completeRun(run);
} catch (error) {
  result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1;
} finally { mini?.disconnect(); await save(); console.log(JSON.stringify({ directory: run.results, state: result.state, error: result.error })); }
