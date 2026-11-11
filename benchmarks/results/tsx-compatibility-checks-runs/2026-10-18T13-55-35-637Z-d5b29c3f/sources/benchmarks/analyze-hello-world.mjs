import assert from 'node:assert/strict';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { build } from 'esbuild';
import { helloWorldSizes } from './build-upstream-standard.mjs';
import { completeRun, failRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = process.cwd(), baseline = path.relative(root, path.resolve(process.argv[2]));
const run = runPaths(root, 'hello-world-optimization'); await reserveRun(run);
const result = { state: 'running', baseline, arms: [],
  limits: 'Identical five-file Hello World and production esbuild settings. Rebuild the archived baseline from its sealed sources, then compare current artifacts. Attribution is not independently removable savings. VM/API regressions are separate; no WeChat startup, upload package or device claim.' };
const entry = arm => arm === 'native' ? "Page({data:{message:'Hello World'}});"
  : arm === 'vue' ? "import {definePage,ref} from '@vue-mini/core';definePage(()=>({message:ref('Hello World')}));"
    : "import {definePage} from './src/index.ts';definePage(()=>({data:{message:()=> 'Hello World'}}));";
const compile = (directory, arm) => build({ absWorkingDir: directory, bundle: true, minify: true,
  format: 'cjs', platform: 'neutral', target: 'es2020', conditions: ['default'],
  define: { 'process.env.NODE_ENV': '"production"' },
  banner: { js: 'var queueMicrotask=typeof queueMicrotask==="function"?queueMicrotask:fn=>Promise.resolve().then(fn);' },
  write: false, metafile: true, stdin: { contents: entry(arm), resolveDir: directory } });
try {
  const before = JSON.parse(await readFile(baseline)), baselineDirectory = path.dirname(baseline);
  assert.equal(before.state, 'complete');
  await verifyHashes(path.join(baselineDirectory, 'sources'), before.inputs);
  await verifyHashes(baselineDirectory, before.artifacts);
  await cp(baselineDirectory, path.join(run.results, 'baseline-evidence'), { recursive: true, errorOnExist: true, force: false });
  const sizes = await helloWorldSizes(path.join(run.results, 'hello-world'));
  const inputs = new Set([baseline, 'benchmarks/analyze-hello-world.mjs', 'benchmarks/build-upstream-standard.mjs',
    'benchmarks/shared/evidence.mjs', 'benchmarks/shared/wechat-evidence.mjs', 'benchmarks/upstream-standard/protocol.mjs',
    'package.json', 'package-lock.json', 'node_modules/esbuild/package.json']);
  for (const size of sizes) {
    const old = before.arms.find(arm => arm.arm === size.arm);
    const rebuilt = await compile(path.resolve(baselineDirectory, 'sources'), size.arm);
    assert.equal(rebuilt.outputFiles[0].text, await readFile(path.join(baselineDirectory, 'hello-world', size.arm, 'index.js'), 'utf8'));
    const built = await compile(root, size.arm), repeated = await compile(root, size.arm);
    assert.equal(built.outputFiles[0].text, repeated.outputFiles[0].text);
    assert.deepEqual(built.metafile, repeated.metafile);
    assert.equal(built.outputFiles[0].text, await readFile(path.join(run.results, 'hello-world', size.arm, 'index.js'), 'utf8'));
    const output = Object.values(built.metafile.outputs); assert.equal(output.length, 1); assert.deepEqual(output[0].imports, []);
    const modules = Object.entries(output[0].inputs).map(([file, item]) => ({ file, bytes: item.bytesInOutput })).sort((a, b) => b.bytes - a.bytes);
    if (size.arm === 'solid') {
      assert.equal(modules.find(item => item.file === 'src/list.ts')?.bytes ?? 0, 0);
      assert(modules.find(item => item.file === 'src/list-binding.ts')?.bytes > 0);
      assert(size.bytes < old.bytes);
    } else assert.equal(size.bytes, old.bytes);
    for (const file of Object.keys(built.metafile.inputs)) {
      if (file === '<stdin>') continue;
      inputs.add(file);
      if (file.startsWith('node_modules/')) {
        const parts = file.split('/'); inputs.add(parts.slice(0, parts[1].startsWith('@') ? 3 : 2).join('/') + '/package.json');
      }
    }
    result.arms.push({ ...size, beforeBytes: old.bytes, deltaBytes: size.bytes - old.bytes,
      reductionPercent: (1 - size.bytes / old.bytes) * 100, modules, baselineRebuiltIdentical: true, repeatIdentical: true });
    await writeFile(path.join(run.results, size.arm + '-metafile.json'), JSON.stringify(built.metafile, null, 2) + '\n');
  }
  result.inputs = await hashFiles(root, [...inputs]);
  for (const file of inputs) {
    const destination = path.join(run.results, 'sources', file); await mkdir(path.dirname(destination), { recursive: true });
    await cp(file, destination, { errorOnExist: true, force: false });
  }
  const markdown = '# Hello World 体积优化\n\n原封签源码独立重建与历史产物逐字节相同；当前产物两次构建一致。相同五文件、production配置、依赖版本及业务入口，历史结果不覆盖。\n\n'
    + '| 框架 | 原 B | 当前 B | 减少 B |\n| --- | ---: | ---: | ---: |\n'
    + result.arms.map(arm => `| ${arm.arm} | ${arm.beforeBytes} | ${arm.bytes} | ${-arm.deltaBytes} |`).join('\n')
    + '\n\n普通data页面通过内部列表绑定契约连接运行时，无需保留未使用的列表投影实现；createList/bindList仍使用原投影与生命周期。该结果是最小业务产物，不是全量API、TSX vendor、上传包或启动性能。信号引擎仍是主要体积来源。源码、原始metafile和五文件产物见analysis.json；公开语义由另行回归验证。\n';
  await writeFile(path.join(run.results, 'README.md'), markdown);
  result.artifacts = await hashFiles(run.results, ['README.md', ...result.arms.map(arm => arm.arm + '-metafile.json'),
    ...result.arms.flatMap(arm => Object.keys(arm.hashes).map(file => 'hello-world/' + arm.arm + '/' + file))]);
  await verifyHashes(root, result.inputs); await verifyHashes(path.join(run.results, 'sources'), result.inputs);
  await verifyHashes(path.join(run.results, 'baseline-evidence/sources'), before.inputs);
  await verifyHashes(path.join(run.results, 'baseline-evidence'), before.artifacts);
  result.state = 'complete'; completeRun(run);
} catch (error) { result.state = 'failed'; result.error = error.stack; failRun(run, error); process.exitCode = 1; }
await writeFile(path.join(run.results, 'analysis.json'), JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify({ directory: run.results, state: result.state,
  arms: result.arms.map(({ arm, beforeBytes, bytes, deltaBytes }) => ({ arm, beforeBytes, bytes, deltaBytes })), error: result.error }));
