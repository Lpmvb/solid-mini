// Does deferring the JSON fingerprint to the submitted frame actually pay off?
// Both arms run the same harness on the same fixtures; the only difference is
// the runtime source: the pre-601ac8b eager version and the current one.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
import { encodingCases, encodingPayload } from './shared/encoding-cases.mjs';
import { validateComparison } from './shared/comparison.mjs';
import { completeRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const bench = path.join(root, 'benchmarks');
const workerMode = process.argv[2] === '--worker';
const run = runPaths(root, 'encoding', workerMode ? process.argv[4] : undefined);
const arms = ['eager', 'deferred'];
const processesPerArm = 3, warmups = 3, samplesPerProcess = 5;
const eagerFixture = 'benchmarks/fixtures/encoding-eager-runtime.ts';
const provenanceFile = 'benchmarks/fixtures/encoding-eager-provenance.json';
const files = ['src/index.ts', 'src/json.ts', 'src/list.ts', 'src/bridge.ts', 'src/runtime.ts',
  'package.json', 'package-lock.json', 'benchmarks/run-encoding.mjs', 'benchmarks/adapters/encoding.mjs',
  'benchmarks/shared/encoding-cases.mjs', 'benchmarks/shared/comparison.mjs',
  'benchmarks/shared/evidence.mjs', 'benchmarks/shared/workloads.mjs', eagerFixture, provenanceFile];
const settle = () => new Promise(resolve => setImmediate(resolve));
const quantile = (values, p) => [...values].sort((a, b) => a - b)[Math.round((values.length - 1) * p)];
const unique = (values, label) => {
  const set = [...new Set(values)];
  assert.equal(set.length, 1, `${label}: expected one value, saw ${set.join(', ')}`);
  return set[0];
};
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

// The eager arm measures a runtime vendored from the parent of the commit that
// deferred the encoding. Refuse to build if the fixture does not match it.
async function eagerSource() {
  const provenance = JSON.parse(await readFile(path.join(root, provenanceFile), 'utf8'));
  const source = await readFile(path.join(root, eagerFixture), 'utf8');
  assert.equal(sha256(source), provenance.hashes['src/runtime.ts'],
    `${eagerFixture} no longer matches the runtime recorded for ${provenance.commit}`);
  const unchanged = Object.fromEntries(Object.entries(provenance.hashes).filter(([file]) => file !== 'src/runtime.ts'));
  await verifyHashes(root, unchanged);
  return { source, provenance };
}

async function buildArms(generated) {
  const { source, provenance } = await eagerSource();
  const config = { bundle: true, minify: true, platform: 'neutral', conditions: ['default'], target: 'es2020',
    define: { 'process.env.NODE_ENV': '"production"' }, format: 'cjs',
    banner: { js: 'var queueMicrotask = typeof queueMicrotask === "function" ? queueMicrotask : function(fn) { Promise.resolve().then(fn); };' },
    entryPoints: [path.join(bench, 'adapters/encoding.mjs')] };
  await build({ ...config, outfile: path.join(generated, 'deferred.cjs') });
  await build({ ...config, outfile: path.join(generated, 'eager.cjs'), plugins: [{
    name: 'eager-encoding-runtime', setup(api) {
      api.onLoad({ filter: /[/\\]src[/\\]runtime\.ts$/ }, () => ({
        contents: source, loader: 'ts', resolveDir: path.join(root, 'src'),
      }));
    },
  }] });
  return provenance;
}

function versions() {
  const require = createRequire(import.meta.url);
  return { node: process.version, signals: require('@solidjs/signals/package.json').version,
    esbuild: require('esbuild/package.json').version, typescript: require('typescript/package.json').version };
}

async function worker(arm) {
  assert(arms.includes(arm));
  const adapter = createRequire(import.meta.url)(path.join(run.results, 'artifacts', `${arm}.cjs`));
  let definition;
  globalThis.Page = page => { definition = page; };
  adapter.registerEncodingPage();
  assert(definition, 'Adapter registered no page');

  const payloads = new Map(encodingCases.map(item => [item.id, {
    base: encodingPayload(item.id, 0),
    writes: Array.from({ length: item.writes }, (_, index) => encodingPayload(item.id, index + 1)),
  }]));

  async function runCase(item) {
    const { base, writes } = payloads.get(item.id);
    const callbacks = [];
    const trace = { calls: 0, bytes: 0, peak: 0, pending: 0, patches: [] };
    globalThis.__encodingReads = 0;
    const host = { ...definition, data: structuredClone(definition.data ?? {}),
      setData(patch, callback) {
        const json = JSON.stringify(patch);
        Object.assign(this.data, JSON.parse(json));
        trace.calls++; trace.bytes += Buffer.byteLength(json, 'utf8');
        trace.patches.push(json);
        trace.pending++; trace.peak = Math.max(trace.peak, trace.pending);
        const done = () => { trace.pending--; callback?.(); };
        if (item.hold) callbacks.push(done); else queueMicrotask(done);
      } };
    const release = async () => {
      while (callbacks.length) { callbacks.shift()(); await settle(); }
    };
    host.onLoad.call(host, {});
    await settle(); await release();
    // Setup and the base fixture are never inside the measured region.
    host.resetBenchmark(base);
    await settle(); await release();
    const initial = structuredClone(host.data);
    const readsBefore = host.encodingStats().reads;
    trace.calls = 0; trace.bytes = 0; trace.peak = 0; trace.patches.length = 0;

    // Count only encodes of the binding value itself. The harness's own host
    // JSON stringifies the patch wrapper, which never carries the fixture kind.
    const stringify = JSON.stringify;
    let encodings = 0, stringEncodings = 0, encodeMs = 0;
    JSON.stringify = function(value, ...rest) {
      const isFixture = !!value && typeof value === 'object' && value.kind === 'encoding-fixture';
      const isScalarProbe = typeof value === 'string' && value.startsWith('scalar-');
      if (!isFixture && !isScalarProbe) return stringify.call(this, value, ...rest);
      const started = performance.now();
      try { return stringify.call(this, value, ...rest); }
      finally {
        encodeMs += performance.now() - started;
        if (isFixture) encodings++; else stringEncodings++;
      }
    };
    let elapsedMs, reads;
    try {
      const started = performance.now();
      for (const value of writes) {
        host.applyBenchmark(value);
        await settle();
        if (!item.hold) await release();
      }
      await release();
      elapsedMs = performance.now() - started;
      reads = host.encodingStats().reads - readsBefore;
    } finally { JSON.stringify = stringify; }
    assert.equal(trace.pending, 0, `${arm}/${item.id}: requests still in flight`);
    assert(trace.peak <= 1, `${arm}/${item.id}: more than one request in flight`);
    const expected = writes.at(-1);
    assert.deepEqual(host.data.payload, expected, `${arm}/${item.id}: final data`);
    // Replay only what the runtime actually submitted onto a fresh view.
    const replay = structuredClone(initial);
    for (const patch of trace.patches) Object.assign(replay, JSON.parse(patch));
    assert.deepEqual(replay.payload, expected, `${arm}/${item.id}: independent patch replay`);
    assert.equal(reads, item.writes, `${arm}/${item.id}: every write is still read and tracked`);
    const submitted = item.hold ? 2 : item.writes;
    if (item.writes === 1) assert.equal(trace.calls, 1, `${arm}/${item.id}: single write submits once`);
    else assert.equal(trace.calls, submitted, `${arm}/${item.id}: submitted frames`);
    const scalar = typeof expected === 'string';
    const expectedEncodings = arm === 'eager' ? item.writes : scalar ? 0 : trace.calls;
    assert.equal(encodings + stringEncodings, expectedEncodings, `${arm}/${item.id}: fingerprint encodings`);
    const stats = { writes: item.writes, hold: item.hold, calls: trace.calls, bytes: trace.bytes,
      peak: trace.peak, reads, elapsedMs, encodeMs, encodings, stringEncodings };
    host.onUnload();
    await settle();
    return stats;
  }

  const results = [];
  for (let round = -warmups; round < samplesPerProcess; round++) {
    const offset = ((round + warmups) % encodingCases.length + encodingCases.length) % encodingCases.length;
    for (const item of [...encodingCases.slice(offset), ...encodingCases.slice(0, offset)]) {
      const stats = await runCase(item);
      if (round >= 0) results.push({ round, id: item.id, ...stats });
    }
  }
  return { arm, environment: { node: process.version, cpu: os.cpus()[0].model,
    platform: process.platform, architecture: process.arch }, results };
}

if (workerMode) {
  console.log(JSON.stringify(await worker(process.argv[3])));
} else {
  const hashes = await hashFiles(root, files);
  await reserveRun(run);
  const provenance = await buildArms(run.generated);
  const artifactDir = path.join(run.results, 'artifacts');
  await mkdir(artifactDir);
  for (const arm of arms) {
    await copyFile(path.join(run.generated, `${arm}.cjs`), path.join(artifactDir, `${arm}.cjs`));
  }
  const artifactFiles = arms.map(arm => path.relative(root, path.join(artifactDir, `${arm}.cjs`)));
  const bundleHashes = await hashFiles(root, artifactFiles);
  const results = [];
  for (let index = 0; index < processesPerArm; index++) {
    const order = index % 2 ? [...arms].reverse() : [...arms];
    for (const arm of order) {
      console.log(`Encoding comparison: process ${index + 1}/${processesPerArm}, ${arm}`);
      const child = spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--worker', arm, run.id], {
        cwd: root, env: { ...process.env, NODE_ENV: 'production' }, encoding: 'utf8', timeout: 900000 });
      if (child.status !== 0) throw new Error(child.stderr || child.error?.message || child.stdout);
      results.push(JSON.parse(child.stdout));
    }
  }
  await verifyHashes(root, hashes);
  await verifyHashes(root, bundleHashes);
  const environment = { ...results[0].environment, versions: versions() };
  const methodology = {
    chain: `${samplesPerProcess} samples per case per arm from ${processesPerArm} independent processes, ${warmups} warmups each, case order rotates`,
    timing: 'First write to final native callback including a common setImmediate barrier; fixture building, reset, node queries and final assertions are outside timing',
    arms: `eager = src/runtime.ts from ${provenance.commit} (fingerprint computed for every snapshot); deferred = current src/runtime.ts (fingerprint computed for the submitted frame)`,
    counting: 'JSON.stringify is wrapped for the measured region only; counts cover the binding value, not the harness patch wrapper',
    validation: 'Every sample asserts the full tracked read count, submitted frames, one in-flight request, final data and an independent replay of the actual patches',
    limitations: 'V8 heap and scheduler noise are not isolated; JSON only, no WeChat rendering, device memory or real input',
  };
  const reports = {};
  for (const arm of arms) {
    const rows = results.filter(item => item.arm === arm).flatMap(item => item.results);
    const summary = encodingCases.map(item => {
      const samples = rows.filter(row => row.id === item.id);
      assert.equal(samples.length, processesPerArm * samplesPerProcess, `${arm}/${item.id} samples`);
      const pick = key => samples.map(row => row[key]);
      return { id: item.id, writes: item.writes, hold: item.hold, samples: samples.length,
        elapsedMs: quantile(pick('elapsedMs'), .5), elapsedP10Ms: quantile(pick('elapsedMs'), .1),
        elapsedP90Ms: quantile(pick('elapsedMs'), .9), encodeMs: quantile(pick('encodeMs'), .5),
        encodings: unique(pick('encodings'), `${arm}/${item.id}/encodings`),
        stringEncodings: unique(pick('stringEncodings'), `${arm}/${item.id}/stringEncodings`),
        calls: unique(pick('calls'), `${arm}/${item.id}/calls`), bytes: unique(pick('bytes'), `${arm}/${item.id}/bytes`),
        peak: unique(pick('peak'), `${arm}/${item.id}/peak`), reads: unique(pick('reads'), `${arm}/${item.id}/reads`) };
    });
    reports[arm] = { arm, environment, versions: environment.versions, methodology, hashes,
      bundleHashes: { [artifactFiles[arms.indexOf(arm)]]:
        bundleHashes[artifactFiles[arms.indexOf(arm)]] }, summary, results: rows };
    if (arm === 'eager') {
      // The measured runtime source for this arm is the vendored fixture; every
      // other input stays byte-identical so the comparison gate stays honest.
      reports[arm].hashes = { ...hashes, 'src/runtime.ts': provenance.hashes['src/runtime.ts'] };
      reports[arm].provenance = provenance;
    }
  }
  validateComparison(reports.eager, reports.deferred);
  for (let index = 0; index < encodingCases.length; index++) {
    for (const key of ['calls', 'bytes', 'peak', 'reads']) {
      assert.equal(reports.eager.summary[index][key], reports.deferred.summary[index][key],
        `${encodingCases[index].id}: unchanged ${key}`);
    }
  }
  const table = encodingCases.map(item => {
    const eager = reports.eager.summary.find(row => row.id === item.id);
    const deferred = reports.deferred.summary.find(row => row.id === item.id);
    return `| ${item.id} | ${item.writes} | ${item.hold ? 'held' : 'steady'} | ` +
      `${deferred.elapsedMs.toFixed(2)} (${deferred.elapsedP10Ms.toFixed(2)}-${deferred.elapsedP90Ms.toFixed(2)}) | ` +
      `${eager.elapsedMs.toFixed(2)} (${eager.elapsedP10Ms.toFixed(2)}-${eager.elapsedP90Ms.toFixed(2)}) | ` +
      `${deferred.encodeMs.toFixed(2)} / ${eager.encodeMs.toFixed(2)} | ` +
      `${deferred.encodings + deferred.stringEncodings} / ${eager.encodings + eager.stringEncodings} | ` +
      `${deferred.calls} / ${eager.calls} |`;
  });
  const result = { runId: run.id, generatedAt: new Date().toISOString(), purpose:
      'Deferred JSON fingerprinting (601ac8b) measured against the eager runtime it replaced, same harness and fixtures',
    layer: 'Production Node bundles; JSON logic and mock setData callbacks, no WXML or device',
    environment, methodology, hashes, bundleHashes, reports: { eager: reports.eager, deferred: reports.deferred } };
  const report = `# 提交前编码 vs 提交时编码

运行 ${run.id}。同一 harness、同一夹具，唯一差异是被测运行时代码：\`eager\` 用 ${provenance.commit} 的 \`src/runtime.ts\`（每次快照都算 JSON 指纹），\`deferred\` 用当前源码（只为真正提交的那一帧编码）。每格 ${processesPerArm} 个独立进程 × ${samplesPerProcess} 次采样，各 ${warmups} 轮预热，无剔除；两个臂的其余输入哈希逐项相同，通过 \`validateComparison\`。

每格：writes / 模式 / deferred 总耗时中位数 (p10-p90) ms / eager 总耗时中位数 (p10-p90) ms / 编码耗时中位数 deferred / eager ms / 编码次数 deferred / eager / 提交次数 deferred / eager。

| 场景 | 写入 | 背压 | deferred 总耗时 | eager 总耗时 | 编码耗时 | 编码次数 | 提交数 |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: |
${table.join('\n')}

背压模式把原生 callback 扣住后再释放，所以中间值只有最后一帧会被提交；steady 模式每次写入都等到 callback 再写下一次，作为“没有背压时不该变慢”的对照。所有样本都断言：计时区域内追踪读取次数仍等于写入次数（订阅与严格校验未被减少）、在途请求不超过 1、最终数据与独立补丁重放都与夹具一致。

结论以本次运行的 \`summary\` 为准：\`encodings\` 显示 deferred 只编码被提交的帧，eager 为每次快照都编码；编码次数差在背压链上直接乘以单帧 JSON 成本，steady 对照用于判断这个改动是否在其他路径上引入额外成本。耗时含调度与 mock JSON，不含 WXML 渲染、设备内存或真机；V8 抖动未隔离，不据此推断模拟器或设备排名。原始样本与两个 bundle 见 [encoding.json](encoding.json)。

复跑：\`npm run benchmark:encoding\`，写入 \`results/encoding-runs/<run>/\`。\`eager\` 一侧来自 ${eagerFixture}，其哈希在 \`${provenanceFile}\` 中与提交绑定，改动即拒绝构建。
`;
  await writeFile(path.join(run.results, 'encoding.json'), JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
  await writeFile(path.join(run.results, 'README.md'), report, { flag: 'wx' });
  completeRun(run);
  console.log(`Saved ${path.relative(root, run.results)}/README.md`);
}

