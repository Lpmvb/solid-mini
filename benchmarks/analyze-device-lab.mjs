import assert from 'node:assert/strict';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';

const directory = path.resolve(process.argv[2]);
const json = async file => JSON.parse(await readFile(file, 'utf8'));
const prep = await json(path.join(directory, 'preparation.json'));
const device = path.join(directory, 'device');
const measurements = await json(path.join(device, 'measurements.json'));
assert.equal(measurements.state, 'complete');
assert.equal(measurements.buildId, prep.project.buildId);
assert.equal(measurements.samples.length, 250);
assert.equal(measurements.memory.length, 30);
assert.deepEqual(measurements.errors, []);

const checks = { sourceFiles: 0, artifacts: 0, receipts: 0, rowChecks: 0 };
for (const [base, hashes, counter] of [
  [path.join(directory, 'sources'), prep.project.buildInputs, 'sourceFiles'],
  [path.join(directory, 'artifacts'), prep.project.projectHashes, 'artifacts'],
]) for (const [file, expected] of Object.entries(hashes)) {
  const actual = createHash('sha256').update(await readFile(path.join(base, file))).digest('hex');
  assert.equal(actual, expected, file); checks[counter]++;
}
const commands = new Map();
const receipts = new Map();
for (const file of await readdir(device)) {
  const match = /^(command|result)-(\d+)\.json$/.exec(file);
  if (!match) continue;
  const data = await json(path.join(device, file));
  assert.equal(data.seq, Number(match[2]));
  (match[1] === 'command' ? commands : receipts).set(data.seq, data);
}
assert.equal(commands.size, receipts.size);
for (let seq = 1; seq <= commands.size; seq++) {
  assert(commands.has(seq));
  const receipt = receipts.get(seq); assert(receipt);
  assert.equal(receipt.build, measurements.buildId);
  assert.equal(receipt.device.platform, 'android');
  assert.equal(receipt.device.model, measurements.device.model);
  assert.equal(receipt.error, undefined);
  checks.receipts++;
}
for (const sample of measurements.samples) {
  const { seq, phase, ...timing } = sample;
  assert.deepEqual(receipts.get(seq).result, timing);
  assert(Number.isFinite(sample.ms) && sample.ms > 0 && sample.writes > 0);
  assert.equal(sample.ms, sample.callbackAt - sample.start);
  if (commands.get(seq).op !== 'measure') continue;
  const n = sample.op === 'clear' ? 0 : sample.n;
  assert.equal(sample.verified.count, n);
  if (n) {
    assert.match(sample.verified.first, /^task-\d+-0$/);
    assert.match(sample.verified.last, new RegExp(`^task-\\d+-${n - 1}$`));
  }
  checks.rowChecks++;
}
function stats(values) {
  const sorted = values.toSorted((a, b) => a - b);
  const n = sorted.length;
  return { n, mean: values.reduce((a, b) => a + b, 0) / n,
    median: n % 2 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2,
    p95: sorted[Math.ceil(n * .95) - 1], min: sorted[0], max: sorted.at(-1) };
}
const formal = measurements.samples.filter(s => /^(ab|ba|ab2)-(native|tsx)-formal$/.test(s.phase));
assert.equal(formal.length, 180);
const groups = {};
for (const arm of ['native', 'tsx']) for (const op of ['create', 'update', 'clear']) {
  for (const n of op === 'clear' ? [0] : [100, 1000]) {
    const selected = formal.filter(s => s.phase.includes(`-${arm}-`) && s.op === op && s.n === n);
    assert.equal(selected.length, op === 'clear' ? 18 : op === 'update' ? 27 : 9);
    groups[`${arm}-${op}-${n}`] = { ...stats(selected.map(s => s.ms)),
      bytes: stats(selected.map(s => s.bytes)), writes: stats(selected.map(s => s.writes)),
      blocks: Object.fromEntries(['ab', 'ba', 'ab2'].map(block => [block,
        stats(selected.filter(s => s.phase.startsWith(block + '-')).map(s => s.ms))])) };
  }
}
const memory = [];
for (const snapshot of measurements.memory) {
  const raw = await json(snapshot.file);
  const top = /topResumedActivity=ActivityRecord\{([^\n]+)\}/.exec(raw.activity)?.[1];
  assert(top?.includes('com.tencent.mm/.plugin.appbrand.ui.'));
  const start = raw.activity.indexOf('ActivityRecord{' + top + '}', raw.activity.indexOf('topResumedActivity=') + 20);
  assert(start > 0);
  const owner = /app=ProcessRecord\{\S+ (\d+):(com\.tencent\.mm:appbrand\d+)\/(\w+)\}/.exec(raw.activity.slice(start));
  assert(owner && owner[3].startsWith('u0'));
  const process = raw.samples.find(s => s.pid === Number(owner[1]) && s.name === owner[2]);
  assert(process);
  const totals = /TOTAL PSS:\s*(\d+)\s+TOTAL RSS:\s*(\d+)/.exec(process.meminfo);
  assert(totals);
  memory.push({ name: snapshot.name, pid: process.pid, process: process.name,
    pssMiB: Number(totals[1]) / 1024, rssMiB: Number(totals[2]) / 1024 });
}
const environment = measurements.environment.map(e => ({ name: e.name,
  batteryCelsius: Number(/\n\s*temperature:\s*(\d+)/.exec(e.battery)?.[1]) / 10,
  thermalStatus: Number(/Thermal Status:\s*(\d+)/.exec(e.thermal)?.[1]) }));
const workbench = Object.fromEntries(['reverse', 'hide', 'show'].map(op => [op,
  stats(measurements.samples.filter(s => s.op === op && s.phase !== 'workbench-warmup').map(s => s.ms))]));
const analysis = { state: 'passed', buildId: measurements.buildId, device: measurements.device,
  checks, groups, memory, environment, workbench,
  limits: ['Default For preserves object identity; keyed fixture preserves row.id.',
    'Page setData callback latency, not physical input latency, FPS, cold startup or all descendant callbacks.',
    'Whole owning miniapp process PSS/RSS; automatic GC, shared base library and debug allocations included.',
    'Workbench verifies business state; native row dataset readback is limited to the list fixtures.'] };
await writeFile(path.join(directory, 'analysis.json'), JSON.stringify(analysis, null, 2), { flag: 'wx' });
const hashes = {};
for (const file of (await readdir(device)).sort()) {
  hashes['device/' + file] = createHash('sha256').update(await readFile(path.join(device, file))).digest('hex');
}
hashes['analysis.json'] = createHash('sha256').update(await readFile(path.join(directory, 'analysis.json'))).digest('hex');
await writeFile(path.join(directory, 'measurement-hashes.json'), JSON.stringify(hashes, null, 2), { flag: 'wx' });
console.log(JSON.stringify({ state: analysis.state, checks, groups, memory, environment, workbench }, null, 2));
