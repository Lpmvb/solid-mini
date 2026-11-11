import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { hashFiles, verifyHashes } from './evidence.mjs';

async function filesIn(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map(entry => {
    const file = path.join(directory, entry.name);
    return entry.isDirectory() ? filesIn(file) : entry.isFile() ? [file] : [];
  }));
  return nested.flat().sort();
}

export async function wechatBuildInputs(root) {
  const directories = ['src', 'benchmarks/adapters', 'benchmarks/experimental', 'benchmarks/templates', 'benchmarks/shared'];
  const files = (await Promise.all(directories.map(dir => filesIn(path.join(root, dir))))).flat();
  return [...files.map(file => path.relative(root, file)), 'package.json', 'package-lock.json',
    'benchmarks/build.mjs', 'benchmarks/build-wechat-list.mjs', 'benchmarks/build-wechat-render.mjs',
    'benchmarks/wechat-driver.mjs', 'benchmarks/wechat-render-driver.mjs',
    'benchmarks/wechat-ready.mjs', 'benchmarks/wechat-long-call.mjs', 'benchmarks/reconnect-evidence.mjs'];
}

// The marker ties a live AppService to these exact artifacts. A reconnect must
// not claim a newly built bundle merely because its local path looks right.
export async function sealWeChatProject(root, project, inputs, appSource) {
  await verifyHashes(root, inputs);
  const buildId = randomUUID();
  await writeFile(path.join(project, 'miniprogram/app.js'), appSource
    ? appSource(buildId) : `App({__benchmarkBuild:${JSON.stringify(buildId)}});\n`);
  const files = (await filesIn(path.join(project, 'miniprogram'))).map(file => path.relative(project, file));
  const artifacts = await hashFiles(project, files);
  const manifest = { buildId, inputs, artifacts };
  await writeFile(path.join(project, 'benchmark-build.json'), JSON.stringify(manifest, null, 2) + '\n');
  return manifest;
}

export async function prepareWeChatProject(root, run, buildProject) {
  const project = process.env.WECHAT_SKIP_BUILD === '1'
    ? path.resolve(requiredProjectPath())
    : path.join(run.generated, 'project');
  assert(process.env.WECHAT_CONNECT !== '1' || process.env.WECHAT_SKIP_BUILD === '1',
    'Reconnect with WECHAT_SKIP_BUILD=1 and WECHAT_PROJECT_PATH pointing at the compiled project');
  if (process.env.WECHAT_SKIP_BUILD !== '1') await buildProject(project);
  const manifest = JSON.parse(await readFile(path.join(project, 'benchmark-build.json')));
  await verifyHashes(root, manifest.inputs);
  await verifyHashes(project, manifest.artifacts);
  // Reconnected projects remain untouched. Preserve their measured artifacts in
  // this run so later builds cannot erase the evidence.
  const snapshot = path.join(run.results, 'artifacts');
  await mkdir(snapshot);
  for (const file of Object.keys(manifest.artifacts)) {
    const target = path.join(snapshot, file);
    await mkdir(path.dirname(target), { recursive: true });
    await copyFile(path.join(project, file), target);
  }
  await verifyHashes(project, manifest.artifacts);
  await verifyHashes(snapshot, manifest.artifacts);
  const bundleHashes = Object.fromEntries(Object.entries(manifest.artifacts)
    .map(([file, hash]) => [path.relative(root, path.join(snapshot, file)), hash]));
  return { project, buildId: manifest.buildId, buildInputs: manifest.inputs,
    projectHashes: manifest.artifacts, bundleHashes };
}

function requiredProjectPath() {
  if (!process.env.WECHAT_PROJECT_PATH) {
    throw new TypeError('WECHAT_SKIP_BUILD=1 requires WECHAT_PROJECT_PATH; build the project once and pass its path');
  }
  return process.env.WECHAT_PROJECT_PATH;
}

export async function verifyWeChatBuild(mini, buildId, bounded) {
  assert.equal(await bounded(mini.evaluate(() => getApp().__benchmarkBuild), 'Verify live project build'),
    buildId, 'Connected AppService must be running the recorded project build');
}
