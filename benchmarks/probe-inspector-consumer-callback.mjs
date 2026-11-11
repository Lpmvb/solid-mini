import assert from 'node:assert/strict';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { buildInspectorConsumerProject } from './build-inspector-consumers.mjs';
import { bounded, navigate } from './wechat-appservice.mjs';
import { openWeChatProject, runWeChatCli } from './shared/wechat-launch.mjs';
import { requireWeChatCliSuccess } from './shared/wechat-cli-control.mjs';
import { prepareWeChatProject, verifyWeChatBuild } from './shared/wechat-evidence.mjs';
import { readWeChatComponentEngine } from './shared/wechat-component-engine.mjs';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), port = Number(process.argv[2]); assert(Number.isInteger(port) && port > 0 && port < 65536);
const run = runPaths(root, 'inspector-consumer-callback'); await reserveRun(run);
const result = { state: 'running', port, steps: [], exceptions: [],
  limits: 'Independent default-engine two-row fixture: native setData callbacks before and after read-only engine discovery. No listener wrappers, breakpoints or IB commands. Not a reproduction or repair of a prior failed binding scene.' };
const save = () => writeFile(path.join(run.results, 'probe.json'), JSON.stringify(result, null, 2) + '\n');
let mini;
try {
  result.project = await prepareWeChatProject(root, run, project => buildInspectorConsumerProject(project, { legacy: true }));
  result.inputs = await hashFiles(root, [...new Set([...Object.keys(result.project.buildInputs),
    'benchmarks/probe-inspector-consumer-callback.mjs', 'benchmarks/wechat-appservice.mjs',
    'benchmarks/shared/wechat-component-engine.mjs', 'benchmarks/shared/wechat-launch.mjs',
    'benchmarks/shared/wechat-cli-control.mjs', 'benchmarks/shared/wechat-evidence.mjs', 'benchmarks/shared/evidence.mjs'])]);
  for (const file of Object.keys(result.inputs)) {
    const target = path.join(run.results, 'sources', file); await mkdir(path.dirname(target), { recursive: true });
    await cp(file, target, { errorOnExist: true });
  }
  await save();
  result.launch = requireWeChatCliSuccess(await runWeChatCli(['auto', '--project', result.project.project,
    '--auto-port', String(port), '--trust-project'], 'Open native callback control'));
  mini = await openWeChatProject({ project: result.project.project, port, buildId: result.project.buildId, open: false });
  mini.on('exception', e => result.exceptions.push(String(e)));
  await verifyWeChatBuild(mini, result.project.buildId, bounded); await navigate(mini, '/pages/flat-local/index');
  const page = await bounded(mini.currentPage(), 'Read callback control page');
  const runStep = async (label, patch, expectedRows) => {
    const step = { label, patch, expectedRows, polls: [] }; result.steps.push(step); await save();
    step.id = await bounded(page.callMethod('consumerApply', patch), 'Submit ' + label); await save();
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      const status = await bounded(page.callMethod('consumerStatus', step.id), 'Read ' + label);
      step.polls.push(status); await save(); assert.equal(status.id, step.id);
      if (status.state === 'complete') {
        step.data = await bounded(page.data(), 'Read completed callback data'); await save();
        assert.equal(step.data.label, patch.label); assert.deepEqual(step.data.rows, expectedRows);
        step.complete = true; await save(); return;
      }
      assert(['submitted', 'pending'].includes(status.state));
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw Error('Native callback control pending: ' + label);
  };
  const rows = [{ id: 'a', text: 'alpha', height: 31, color: '#aabbcc' }, { id: 'b', text: 'beta', height: 37, color: '#112233' }];
  await runStep('before-discovery', { label: 'before-discovery', rows }, rows);
  await runStep('leaf-before-discovery', { label: 'leaf-before-discovery', 'rows[0].height': 43, 'rows[0].text': 'changed' },
    [{ ...rows[0], height: 43, text: 'changed' }, rows[1]]);
  result.engine = await readWeChatComponentEngine(mini, result.project.project, result.project.buildId);
  assert.equal(result.engine.logical.framework, 'exparser'); assert.equal(result.engine.nativeView.framework, 'exparser'); await save();
  await runStep('after-discovery', { label: 'after-discovery', color: '#abcdef', width: 147, rows: [] }, []);
  assert.deepEqual(result.exceptions, []);
  await verifyHashes(root, result.inputs); await verifyHashes(path.join(run.results, 'sources'), result.inputs);
  await verifyHashes(result.project.project, result.project.projectHashes);
  result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
finally { mini?.disconnect(); await save(); console.log(JSON.stringify({ directory: run.results, state: result.state,
  steps: result.steps.map(s => ({ label: s.label, id: s.id, complete: s.complete, polls: s.polls.length })), error: result.error })); }
