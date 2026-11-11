import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync, gunzipSync } from 'node:zlib';
import { version as esbuildVersion } from 'esbuild';
import { buildSizeProfile, sizeProfiles, sizeBuildOptions, sizeInputFiles, smokeSizeProfile } from './shared/size.mjs';
import { completeRun, hashFiles, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const run = runPaths(root, 'size');
await reserveRun(run);
const bootstrap = await hashFiles(root, ['src/index.ts', 'src/runtime.ts', 'src/list.ts', 'src/list-binding.ts', 'src/json.ts',
  'src/bridge.ts', 'package.json', 'package-lock.json', 'benchmarks/run-size.mjs',
  'benchmarks/shared/size.mjs', 'benchmarks/tests/size.test.mjs', 'benchmarks/shared/evidence.mjs']);
const builds = await Promise.all(sizeProfiles.map(profile => buildSizeProfile(root, profile)));
const hashes = await hashFiles(root, await sizeInputFiles(root, builds));
await verifyHashes(root, bootstrap);
const summary = [];
const artifacts = [];
for (const built of builds) {
  // A second independent build detects source/dependency changes during the
  // initial build and proves that retained exports produce identical bytes.
  const repeat = await buildSizeProfile(root, built.profile);
  assert.deepEqual(built.code, repeat.code, `Non-reproducible build: ${built.profile.id}`);
  assert.deepEqual(built.metafile, repeat.metafile);
  const smoke = await smokeSizeProfile(built);
  const compressed = gzipSync(built.code, { level: 9 });
  assert.deepEqual(gunzipSync(compressed), Buffer.from(built.code));
  const file = `${built.profile.id}.cjs`;
  const entries = [
    [file, built.code], [`${file}.gz`, compressed],
    [`${built.profile.id}.entry.mjs`, built.entry + '\n'],
    [`${built.profile.id}.metafile.json`, JSON.stringify(built.metafile, null, 2) + '\n'],
  ];
  for (const [name, bytes] of entries) {
    const target = path.join(run.results, name);
    await writeFile(target, bytes, { flag: 'wx' });
    artifacts.push(path.relative(root, target));
  }
  summary.push({ id: built.profile.id, framework: built.profile.framework, bytes: built.code.length,
    gzipBytes: compressed.length, file, gzipFile: `${file}.gz`, exportedNames: smoke.exports,
    verified: smoke, repeatBuildIdentical: true });
}
const bundleHashes = await hashFiles(root, artifacts);
await verifyHashes(root, { ...hashes, ...bundleHashes });
const manifest = async name => JSON.parse(await readFile(path.join(root, 'node_modules', name, 'package.json')));
const result = { schemaVersion: 1, runId: run.id, generatedAt: new Date().toISOString(),
  layer: 'Minified production CommonJS API bundles; gzip level 9, not a WeChat package or startup measurement',
  environment: { node: process.version, zlib: process.versions.zlib, platform: process.platform, arch: process.arch,
    cpu: os.cpus()[0].model, esbuild: esbuildVersion },
  versions: { solidSignals: (await manifest('@solidjs/signals')).version, vueMini: (await manifest('@vue-mini/core')).version,
    vueReactivity: (await manifest('@vue/reactivity')).version },
  methodology: { build: sizeBuildOptions, retention: 'Explicit exported APIs retained; full profiles retain every runtime export',
    inclusion: 'Runtime and selected dependency code plus Promise queueMicrotask fallback; no benchmark workload, templates or types',
    comparisons: 'Basic profiles select analogous APIs. Solid lists add two APIs; full profiles have different feature sets.',
    checks: 'Identical second build, gzip roundtrip, Page updates and disposal in a VM without DOM/process/require/native queueMicrotask',
    scope: 'Current source entry; no TSX compiler yet. Export-retained bundles are not the size of a tree-shaken application.' },
  hashes, bundleHashes, summary };
const byId = Object.fromEntries(summary.map(row => [row.id, row]));
const listExtra = byId['solid-lists'].gzipBytes - byId['solid-basic'].gzipBytes;
const text = `# 当前 API 的生产包体积

生成于 ${result.generatedAt}，运行 ${run.id}。esbuild ${esbuildVersion}，Node ${process.version} / zlib ${process.versions.zlib}；Solid signals ${result.versions.solidSignals}、Vue Mini ${result.versions.vueMini}、Vue reactivity ${result.versions.vueReactivity}。

每个入口保留列出的导出，使用相同 neutral / ES2020 / production / CommonJS / minify 配置，包含 Promise 版 queueMicrotask 回退。表中只含运行时与实际被选中的依赖，不含工作负载、模板、类型或 TSX；不是小程序上传包、首次安装时间或冷启动排名。

| 入口 | 保留导出数 | minified B | gzip B（level 9） |
| --- | ---: | ---: | ---: |
${summary.map(row => `| [${row.id}](${row.file}) | ${row.exportedNames.length} | ${row.bytes} | ${row.gzipBytes} |`).join('\n')}

基础入口各保留 Page / Component、signal 或 ref、memo 或 computed、store 或 reactive、ready 与 cleanup。Solid 列表入口在其基础上保留 createList / bindList，gzip 增量为 ${listExtra} B；两个 full 入口保留各自所有运行时导出，功能集合不同，不能当作等功能排名。实际业务只使用部分能力时，tree shaking 的产物可能不同；每个入口源码及完整导出清单都保存在本目录。

每组都做第二次独立构建并断言字节和 metafile 相同；gzip 产物解压后与 bundle 一致。保留的 bundle 在无 DOM、process、require 和原生 queueMicrotask 的 VM 内验证页面更新、ready、cleanup 与卸载后停止提交；列表入口还验证 createList 稀疏补丁与 bindList 更新。VM 验证不代表微信 WXML 或设备启动验收。

本次测量前后校验源码、实际打包依赖、已安装包 manifest、锁文件和产物哈希；实际 cjs、gz、入口、metafile 与 [size.json](size.json) 一起保留。旧体积报告保持原样，本次不重标旧报告。复跑：\`npm run benchmark:size\`。
`;
await writeFile(path.join(run.results, 'size.json'), JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
await writeFile(path.join(run.results, 'README.md'), text, { flag: 'wx' });
completeRun(run);
console.log(`Saved ${path.relative(root, run.results)}\n${summary.map(row => `${row.id}: ${row.bytes} B / gzip ${row.gzipBytes} B`).join('\n')}`);
