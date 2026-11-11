import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { buildUpstreamStandard, helloWorldSizes } from './build-upstream-standard.mjs';
import { buildUpstreamTSX, helloWorldTSX } from './build-upstream-tsx.mjs';
import { arms as wxmlArms, cases, means, oracle, rounds, seed } from './upstream-standard/protocol.mjs';
import { bounded } from './wechat-appservice.mjs';
import { callLongRunningTracked } from './wechat-long-call.mjs';
import { captureSimulatorScreenshot } from './shared/simulator-screenshot.mjs';
import { openWeChatProject, runWeChatCli } from './shared/wechat-launch.mjs';
import { prepareWeChatProject, verifyWeChatBuild } from './shared/wechat-evidence.mjs';
import { runPaths, reserveRun, completeRun, failRun, hashFiles, verifyHashes } from './shared/evidence.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const { values } = parseArgs({ options: { 'previous-project': { type: 'string' }, 'previous-build': { type: 'string' },
  'component-framework': { type: 'string' },
  tsx: { type: 'boolean', default: false },
  port: { type: 'string', default: '9515' } } });
assert(values['previous-project'] && values['previous-build'], 'Supply the existing owned project and build for a deliberate transition');
const previous = path.resolve(values['previous-project']), port = Number(values.port);
assert(values['component-framework'] === undefined || values['component-framework'] === 'glass-easel', 'Unsupported component framework');
assert(Number.isInteger(port) && port > 0 && port < 65536);
const arms = values.tsx ? [...wxmlArms, 'solid-tsx'] : wxmlArms;
const run = runPaths(root, values.tsx ? 'upstream-tsx' : 'upstream-standard'); await reserveRun(run);
const result = { runId: run.id, state: 'running', port, previous, samples: [], checks: [], submissions: [], exceptions: [], recoveries: [], transitions: [],
  variant: values.tsx ? 'tsx-comparison' : 'wxml', arms,
  componentFramework: values['component-framework'] ?? 'SDK default',
  methodology: { protocol: 'yangmingshan/mp-framework-benchmark@178c16cf51df77689b83f26c8f29fca78310cb2e',
    rounds, aggregation: 'arithmetic mean of three rounds; no warmup exclusion, trimming, or retries', seed,
    timer: 'Date.now: handler entry through last target setData callback; setTime from its matching native invocation',
    extraBarrier: 'All page and component callbacks plus two quiet wx.nextTick turns; extra barrier excluded from totalTime',
    layer: 'WeChat DevTools simulator; programmatic handler dispatch, not physical tap, device, or historical iPhone XR results',
    implementations: 'Native and Vue original workload; Solid public definePage/defineComponent + WXML (not TSX)',
    adaptations: ['Seed the original random formula and reset IDs on each fresh page for identical inputs.',
      'Share the original native WXML byte-for-byte, including literal v-if/v-else, with no witness attributes or virtualization.',
      'Apply upstream px-to-rpx identity conversion to the same native CSS for all arms.',
      'Replace modal helpers with shared constructor instrumentation; remove Vue modal watcher only.',
      'Use the same production esbuild configuration and locally pinned framework versions; not the historical bundler or Vue version.'],
    noSubmission: 'No setData is null (not 0ms); failure is never recorded as a zero time.',
    viewEvidence: 'Full native cross-component row count, geometry and selected/invalid class counts; full independent logical data and component props checks. Text content/order is not directly read from the native view.' } };
if (values.tsx) {
  result.methodology.implementations += '; separate fourth arm: Solid TSX compiler + Show/For + native TSX coupon component';
  result.methodology.adaptations[1] = 'The three WXML arms share the original native template byte-for-byte. The fourth TSX arm retains the same native element/class/prop structure through generated templates.';
  result.methodology.adaptations.push('TSX emits named templates and binding records; it does not share byte-identical WXML. Hidden list data stays in the store without serializing inactive templates; show/hide changes native component lifetimes. No columns, virtualization, manual flush or sparse paths. Literal v-if/v-else attributes keep both original coupon branches.');
}
const save = () => writeFile(path.join(run.results, 'results.json'), JSON.stringify(result, null, 2) + '\n');
let mini;
const copy = value => JSON.parse(JSON.stringify(value));
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

async function measure(method, component, context) {
  const submission = { ...context, method, component, transport: [] };
  result.submissions.push(submission); await save();
  return callLongRunningTracked(mini, '__standardMeasure', 300000, {
    async onStage(stage) { submission.transport.push(stage); await save(); },
    async onResult(timing) { submission.timing = timing; await save(); },
  }, method, component);
}

async function navigate(url, staticTimer = false) {
  if (staticTimer) {
    // Synchronous return: navigation must not carry a Promise across AppService replacement.
    await bounded(mini.evaluate(url => {
      const control = getApp().__standard; control.readyStart = Date.now(); control.readyEnd = 0;
      wx.reLaunch({ url }); return true;
    }, url), 'Start static navigation');
  } else await bounded(mini.callWxMethod('reLaunch', { url }), 'Navigate fresh upstream page');
  for (let i = 0; i < 150; i++) {
    const status = await bounded(mini.evaluate(() => {
      const page = getCurrentPages().slice(-1)[0], control = getApp().__standard;
      return { route: page?.route, ready: page?.__renderReady, pending: control.pending,
        readyStart: control.readyStart, readyEnd: control.readyEnd };
    }), 'Read navigation barrier');
    if (status.route === url.slice(1) && status.ready && status.pending === 0) return status;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error(`Fresh page did not settle: ${url}`);
}

async function check(arm, scenario, round, step, expected) {
  const snapshot = await bounded(mini.evaluate(() => getCurrentPages().slice(-1)[0].__standardSnapshot()), 'Read original WXML witness', 60000);
  const file = `checks/${round}-${arm}-${scenario}-${step}.json`;
  await writeFile(path.join(run.results, file), JSON.stringify(snapshot) + '\n');
  // Save the counterexample before asserting; failed runs retain their exact native witness.
  result.pendingCheck = { arm, case: scenario, round, step, file }; await save();
  assert.equal(snapshot.pending, 0);
  for (const field of ['listData', 'listData2', 'show2']) assert.deepEqual(snapshot.model[field], expected[field], field);
  const visible = expected.show2 ? expected.listData2 : expected.listData;
  assert.equal(snapshot.nodes.length, visible.length, 'Every visible coupon must exist in the original native view');
  assert(snapshot.nodes.every(node => node.width > 0 && node.height > 0));
  assert.equal(snapshot.invalid.length, expected.show2 ? visible.length : 0);
  assert.equal(snapshot.selected.length, expected.selected.length);
  assert.equal(snapshot.components.length, visible.length);
  const ordered = [...snapshot.components].sort((a, b) => a.info.id - b.info.id);
  assert.deepEqual(ordered.map(component => component.info), [...visible].sort((a, b) => a.id - b.id));
  assert.deepEqual(ordered.filter(component => component.selected).map(component => component.info.id), expected.selected);
  result.checks.push({ arm, case: scenario, round, step, file, ...(await hashFiles(run.results, [file])),
    rows: visible.length, modelHash: digest(expected), passed: true });
  delete result.pendingCheck;
}

try {
  result.projectEvidence = await prepareWeChatProject(root, run, project => (values.tsx ? buildUpstreamTSX : buildUpstreamStandard)(project,
    { componentFramework: values['component-framework'] }));
  result.inputs = result.projectEvidence.buildInputs;
  result.helloWorld = await helloWorldSizes(path.join(run.results, 'hello-world'));
  if (values.tsx) result.helloWorld.push(await helloWorldTSX(path.join(run.results, 'hello-world')));
  result.sources = JSON.parse(await readFile(path.join(root, 'benchmarks/upstream-standard/sources.json')));
  await mkdir(path.join(run.results, 'checks')); await save();
  mini = await openWeChatProject({ project: previous, port, buildId: values['previous-build'], open: false });
  result.before = await bounded(mini.evaluate(() => ({ build: getApp().__benchmarkBuild,
    route: getCurrentPages().slice(-1)[0]?.route })), 'Preserve previous project identity');
  await save(); mini.disconnect(); mini = undefined;
  result.transitions.push(await runWeChatCli(['close', '--project', previous], 'Close previous owned project once'));
  result.transitions.push(await runWeChatCli(['auto', '--project', result.projectEvidence.project, '--auto-port', String(port), '--trust-project'], 'Open upstream standard project once'));
  mini = await openWeChatProject({ project: result.projectEvidence.project, port, buildId: result.projectEvidence.buildId, open: false });
  mini.on('exception', error => result.exceptions.push(String(error.stack ?? error)));
  mini.on('benchmark:rpc-recovery', event => result.recoveries.push(event));
  result.environment = await bounded(mini.evaluate(() => wx.getSystemInfoSync()), 'Simulator environment');
  result.versions = { node: process.version, solid: JSON.parse(await readFile(path.join(root, 'node_modules/solid-js/package.json'))).version,
    vueMini: JSON.parse(await readFile(path.join(root, 'node_modules/@vue-mini/core/package.json'))).version };
  for (let round = 0; round < rounds; round++) for (const scenario of cases) {
    // Rotate the arm order across rounds; preserve each upstream operation history exactly.
    for (let position = 0; position < arms.length; position++) {
      const arm = arms[(position + round) % arms.length];
      await navigate(`/pages/${arm}/index`);
      const model = oracle();
      if (scenario.setup) {
        await measure(scenario.setup, false, { arm, case: scenario.id, round, step: 'setup' });
        model.apply(scenario.setup);
        await check(arm, scenario.id, round, 'setup', copy(model.state));
      }
      for (const step of scenario.steps) {
        result.pending = { arm, case: scenario.id, round, step: step.label }; await save();
        const timing = await measure(step.method, !!step.component, { arm, case: scenario.id, round, step: step.label });
        const expected = copy(model.apply(step.method));
        await check(arm, scenario.id, round, step.label, expected);
        assert.equal(timing.pending, 0);
        assert(timing.trace.every(call => Number.isFinite(call.end)));
        if (arm === 'native') {
          const pageCall = timing.trace.find(call => call.kind === 'page');
          if (step.component) assert.deepEqual(timing.trace.map(call => call.keys), [['selected']]);
          else assert.deepEqual(pageCall?.keys, [step.method === 'toggleList' ? 'show2'
            : ['add2Lot', 'add2Lot2'].includes(step.method) ? 'listData2' : 'listData']);
        }
        result.samples.push({ arm, case: scenario.id, round, step: step.label, ...timing });
        delete result.pending; await save();
        console.log(`${round + 1}/3 ${arm} ${scenario.id}/${step.label}: ${timing.totalTime ?? 'no submission'} ms; ${timing.calls} calls`);
      }
    }
  }
  for (let round = 0; round < rounds; round++) for (let position = 0; position < arms.length; position++) {
    const arm = arms[(round + position) % arms.length];
    await navigate(`/pages/${arm}/index`);
    const status = await navigate(`/pages/${arm}-static/index`, true);
    const snapshot = await bounded(mini.evaluate(() => getCurrentPages().slice(-1)[0].__standardSnapshot()), 'Static WXML witness');
    const template = await readFile(path.join(root, 'benchmarks/upstream-standard/vendor/native-benchmark/src/pages/static/index.html'), 'utf8');
    const headings = [...template.matchAll(/class="([^"]+)"/g)].filter(([, cls]) => cls.split(' ').some(name => ['body', 'h1', 'h2', 'h3'].includes(name))).length;
    assert.equal(snapshot.body.length, headings); assert(snapshot.body.every(node => node.width > 0 && node.height > 0));
    assert(status.readyEnd >= status.readyStart && status.readyStart > 0);
    result.samples.push({ arm, case: 'static', step: 'page-ready', round, totalTime: status.readyEnd - status.readyStart,
      setTime: null, calls: null, bytes: null, headingWitnesses: snapshot.body, clock: 'Date.now (ms)' }); await save();
    if (round === 0) {
      result.screenshotCaptures ??= [];
      result.screenshotCaptures.push(await bounded(captureSimulatorScreenshot(mini, {
        route: `pages/${arm}-static/index`, buildId: result.projectEvidence.buildId,
        file: path.join(run.results, `static-${arm}.png`),
      }), 'Static screenshot'));
      await save();
    }
  }
  assert.equal(result.samples.length, arms.length * rounds * (cases.reduce((sum, scenario) => sum + scenario.steps.length, 0) + 1));
  assert.deepEqual(result.exceptions, []);
  result.summary = means(result.samples);
  await verifyWeChatBuild(mini, result.projectEvidence.buildId, bounded);
  await verifyHashes(root, { ...result.inputs, ...result.projectEvidence.bundleHashes });
  await verifyHashes(result.projectEvidence.project, result.projectEvidence.projectHashes);
  result.screenshots = await hashFiles(run.results, arms.map(arm => `static-${arm}.png`));
  mini.disconnect(); mini = undefined;
  result.transitions.push(await runWeChatCli(['close', '--project', result.projectEvidence.project], 'Close completed benchmark once'));
  result.transitions.push(await runWeChatCli(['auto', '--project', previous, '--auto-port', String(port), '--trust-project'], 'Restore previous project once'));
  mini = await openWeChatProject({ project: previous, port, buildId: values['previous-build'], open: false });
  result.after = await bounded(mini.evaluate(() => getApp().__benchmarkBuild), 'Verify restored project identity');
  assert.equal(result.after, result.before.build);
  result.state = 'passed'; await save();
  await writeFile(path.join(run.results, 'README.md'), `# Upstream protocol benchmark\n\nComponent framework requested: ${result.componentFramework}. Engine experiments are separate from the original baseline.\n\nSimulator only; three-round arithmetic means. Original source pins, exact histories, timer boundary, adaptations and full samples: [results.json](results.json). ${values.tsx ? 'Solid WXML and Solid TSX are separate arms; TSX uses generated named templates.' : 'Solid uses the public WXML API, not TSX.'} Historical iPhone XR numbers are not comparable.\n\n| Case | Step | ${arms.map(arm => arm + ' ms').join(' | ')} |\n| --- | --- | ${arms.map(() => '---:').join(' | ')} |\n${result.summary.filter(row => row.arm === 'native').map(row => `| ${row.case} | ${row.step} | ${arms.map(arm => { const cell = result.summary.find(value => value.arm === arm && value.case === row.case && value.step === row.step); return cell.totalTime === null ? 'no submission / n/a' : cell.totalTime.toFixed(1); }).join(' | ')} |`).join('\n')}\n\nNo submission is not a measured zero. ${values.tsx ? 'WXML controls retain the original templates; the TSX arm uses generated templates with the same CSS and native component boundary. Its inactive list stays in the store and is not serialized as an inactive template.' : 'All operations retain the original native templates and CSS.'} Native updates send whole arrays; local selection writes only selected. Full model/props and native count/geometry/class checks are archived under checks/. Native text and row order are not directly inspected. Hello World raw minified bytes (common esbuild, not upstream build tool): ${result.helloWorld.map(row => `${row.arm} ${row.bytes} B`).join(', ')}.\n`);
  completeRun(run, { samples: result.samples.length, checks: result.checks.length });
  console.log(JSON.stringify({ results: run.results, samples: result.samples.length, checks: result.checks.length }, null, 2));
} catch (error) {
  result.state = 'failed'; result.error = String(error.stack ?? error); await save(); failRun(run, error); throw error;
} finally { mini?.disconnect(); }
