import { readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
const prep = JSON.parse(await readFile('/tmp/solid-mini-device-lab.json'));
const directory = path.join(prep.run.results, 'device');
const result = { state: 'running', buildId: prep.project.buildId,
  scope: 'Android preview; debug enabled for loopback transport, no remote debugger. Operation start to last page setData callback, row dataset validation after timing. Shared-process PSS/RSS, no JS heap or cold-start claim.',
  startedAt: new Date().toISOString(), samples: [], memory: [], environment: [] };
const endpoint = 'http://127.0.0.1:18767';
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const save = () => writeFile(path.join(directory, 'measurements.json'), JSON.stringify(result, null, 2));
async function command(body, phase) {
  const response = await fetch(endpoint + '/command', { method: 'POST', body: JSON.stringify(body) });
  if (!response.ok) throw Error(await response.text());
  const request = await response.json();
  for (let i = 0; i < 180; i++) {
    await delay(250);
    const state = await (await fetch(endpoint + '/status')).json();
    if (state.result?.seq !== request.seq) continue;
    if (state.result.error) throw Error(JSON.stringify(state.result));
    if (state.result.device?.platform !== 'android' || state.result.build !== result.buildId) throw Error('Device identity mismatch');
    result.device = state.result.device;
    if (body.op === 'measure' || body.op === 'workbench') result.samples.push({ seq: request.seq, phase, ...state.result.result });
    await save(); return state.result.result;
  }
  throw Error('Device timeout ' + request.seq);
}
function environment(name) {
  const adb = (...args) => execFileSync('/opt/homebrew/bin/adb', ['-s', '6PEA59WOORU4W8KJ', 'shell', ...args], { encoding: 'utf8', timeout: 15000 });
  result.environment.push({ name, at: new Date().toISOString(), battery: adb('dumpsys', 'battery'), thermal: adb('dumpsys', 'thermalservice') });
}
async function memory(name) {
  await delay(1500);
  const output = execFileSync(process.execPath, ['benchmarks/device-lab-control.mjs', 'memory', name], { encoding: 'utf8', timeout: 60000 });
  result.memory.push({ name, ...JSON.parse(output) }); await save();
}
const navigate = arm => command({ op: 'navigate', url: `/pages/${arm}/index` });
const measure = (action, n, phase) => command({ op: 'measure', action, n }, phase);
try {
  const existing = await (await fetch(endpoint + '/status')).json();
  if (existing.lastPoll?.platform !== 'android') throw Error('No verified Android session');
  environment('start');
  for (const [block, arms] of [['ab', ['native', 'tsx']], ['ba', ['tsx', 'native']], ['ab2', ['native', 'tsx']]]) {
    for (const arm of arms) {
      console.log(block, arm);
      await navigate(arm); await memory(`${block}-${arm}-empty`);
      await measure('create', 100, `${block}-${arm}-warmup`);
      await measure('update', 100, `${block}-${arm}-warmup`);
      await measure('clear', 0, `${block}-${arm}-warmup`);
      for (const n of [100, 1000]) for (let repeat = 0; repeat < 3; repeat++) {
        const phase = `${block}-${arm}-formal`;
        await measure('create', n, phase);
        if (n === 1000 && repeat === 0) await memory(`${block}-${arm}-loaded`);
        for (let update = 0; update < 3; update++) await measure('update', n, phase);
        await measure('clear', 0, phase);
      }
      await memory(`${block}-${arm}-cleared`);
      environment(block + '-' + arm); await save();
    }
  }
  // Equal mount/unmount cycles, no force-GC or WeChat process termination.
  for (const arm of ['native', 'tsx']) {
    await navigate('native'); await memory(`${arm}-cycles-before`);
    for (let cycle = 1; cycle <= 10; cycle++) {
      await navigate(arm);
      await measure('create', 1000, `${arm}-memory-cycles`);
      if (cycle === 10) await memory(`${arm}-cycles-loaded`);
      await navigate('native');
      if ([1, 5, 10].includes(cycle)) await memory(`${arm}-cycles-after-${cycle}`);
    }
  }
  await command({ op: 'navigate', url: '/pages/home/index' });
  await memory('workbench-idle');
  for (let i = 0; i < 12; i++) await command({ op: 'workbench', action: 'reverse' }, i < 2 ? 'workbench-warmup' : 'workbench-formal');
  for (let i = 0; i < 10; i++) {
    await command({ op: 'workbench', action: 'hide' }, 'workbench-mount-cycles');
    await command({ op: 'workbench', action: 'show' }, 'workbench-mount-cycles');
  }
  await memory('workbench-after-cycles');
  const dump = await command({ op: 'dump' });
  result.errors = dump.errors;
  if (dump.errors.length) throw Error('Device JS errors: ' + JSON.stringify(dump.errors));
  environment('end'); result.state = 'complete'; result.finishedAt = new Date().toISOString(); await save();
  console.log(JSON.stringify({ state: result.state, samples: result.samples.length, memory: result.memory.length, directory }));
} catch (error) {
  result.state = 'failed'; result.error = String(error.stack ?? error); result.finishedAt = new Date().toISOString(); await save(); throw error;
}
